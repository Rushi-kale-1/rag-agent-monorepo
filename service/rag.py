import re
from datetime import UTC, datetime
from heapq import nlargest
from uuid import NAMESPACE_URL, uuid5

import numpy as np
from bson import ObjectId
from llama_index.core import Document
from llama_index.core.ingestion import IngestionPipeline
from llama_index.core.schema import NodeRelationship, TextNode, TransformComponent

from .embeddings.strategy import EmbeddingStrategy
from .parsers.factory import TextParsingFactory
from .vector_stores.factory import VectorStoreFactory
from .vector_stores.mongo_rank import hybrid_rank
from .vector_stores.strategy import MongoVectorStoreStrategy
from .logger import get_logger

log = get_logger()


def fixed_chunks(text):
    text = " ".join(text.split())
    if not text:
        raise ValueError("No extractable text")
    start = 0
    while start < len(text):
        end = min(start + 800, len(text))
        if end < len(text):
            boundary = text.rfind(" ", start + 400, end)
            if boundary > start:
                end = boundary
        yield text[start:end]
        if end == len(text):
            break
        start = end - 100


def chunks(text, strategy="fixed"):
    if strategy == "fixed":
        yield from fixed_chunks(text)
        return
    if strategy == "sentence":
        sections = re.split(r"(?<=[.!?])\s+", " ".join(text.split()))
    elif strategy == "paragraph":
        sections = re.split(r"\n[ \t]*\n+", text.replace("\r\n", "\n"))
        if len(sections) == 1:
            sections = text.splitlines()
    else:
        raise ValueError("Unknown chunking strategy")

    current = ""
    for section in sections:
        section = " ".join(section.split())
        if not section:
            continue
        if current and len(current) + len(section) + 1 > 800:
            yield current
            current = ""
        if len(section) > 800:
            yield from fixed_chunks(section)
        else:
            current = f"{current} {section}".strip()
    if current:
        yield current
    elif not text.strip():
        raise ValueError("No extractable text")


class AgentChunkTransformation(TransformComponent):
    strategy: str = "fixed"

    def __call__(self, nodes, **kwargs):
        return [
            TextNode(
                id_=str(uuid5(NAMESPACE_URL, f"{document.id_}:{i}")),
                text=part,
                metadata={**document.metadata, "chunkIndex": i},
                relationships={NodeRelationship.SOURCE: document.as_related_node_info()},
            )
            for document in nodes
            for i, part in enumerate(chunks(document.text, self.strategy))
        ]


def index(db, model: EmbeddingStrategy, file, data, generation, parser=None, vector_store=None):
    agent_id = file["agentId"]
    agent = db.agents.find_one({"_id": ObjectId(agent_id)})
    if not agent or not isinstance(agent.get("createdBy"), str) or not agent["createdBy"]:
        raise ValueError("Missing agent owner")

    parser = parser or TextParsingFactory.create()
    vector_store = vector_store or VectorStoreFactory.create(db, model)
    strategy = file.get("chunkingStrategy", "fixed")
    document = Document(
        id_=generation,
        text=parser.parse(data, file["originalFilename"]),
        metadata={
            "userId": agent["createdBy"],
            "agentId": agent_id,
            "fileId": str(file["_id"]),
            "generation": generation,
            "model": model.model_id,
            "dimensions": model.dimensions,
            "chunkingStrategy": strategy,
            "filename": file["originalFilename"],
        },
    )
    log.info("Document parsed file_id=%s strategy=%s", file["_id"], strategy if strategy in ("fixed", "sentence", "paragraph") else "invalid")
    pipeline = IngestionPipeline(transformations=[AgentChunkTransformation(strategy=strategy)], disable_cache=True)
    nodes = pipeline.run(documents=[document])
    if not nodes:
        raise ValueError("No extractable text")
    log.info("Document chunked file_id=%s chunks=%s", file["_id"], len(nodes))

    for offset in range(0, len(nodes), 32):
        lease = db.agent_files.update_one(
            {"_id": file["_id"], "claim": generation, "uploadStatus": "uploaded"},
            {"$set": {"updatedAt": datetime.now(UTC)}},
        )
        if not lease.matched_count:
            raise RuntimeError("File deleted or job reassigned")
        batch = nodes[offset:offset + 32]
        vectors = model.embed([node.text for node in batch])
        for node, vector in zip(batch, vectors, strict=True):
            if vector.shape != (model.dimensions,):
                raise ValueError("Embedding dimension does not match vector store")
            node.embedding = vector.tolist()
        if not db.agent_files.find_one({"_id": file["_id"], "claim": generation, "uploadStatus": "uploaded"}):
            raise RuntimeError("File deleted or job reassigned")
        vector_store.upsert(batch)
    log.info("Document vectors stored file_id=%s chunks=%s", file["_id"], len(nodes))
    return len(nodes)


def retrieve(
    db,
    model: EmbeddingStrategy,
    authenticated_user_id: str,
    agent_id: str,
    query: str,
    limit=None,
    search_mode=None,
    vector_store=None,
):
    """Internal caller supplies the verified identity from the session."""
    if not isinstance(authenticated_user_id, str) or not authenticated_user_id:
        raise PermissionError("Missing identity")
    if not isinstance(agent_id, str) or not ObjectId.is_valid(agent_id):
        raise PermissionError("Invalid agent")
    agent = db.agents.find_one(
        {"_id": ObjectId(agent_id), "createdBy": authenticated_user_id}
    )
    if not agent:
        raise PermissionError("Agent unavailable")
    config = agent.get("ragConfig", {})
    if limit is None:
        limit = config.get("topK", 5)
    if search_mode is None:
        search_mode = config.get("searchMode", "vector")
    if type(limit) is not int or not 1 <= limit <= 100:
        raise ValueError("Top K must be between 1 and 100")
    if search_mode not in ("vector", "hybrid"):
        raise ValueError("Unknown search mode")
    vector_store = vector_store or VectorStoreFactory.create(db, model)
    completed = {"agentId": agent_id, "ingestionStatus": "completed", "generation": {"$type": "string"}}
    if vector_store.provider == "mongo":
        generations = db.agent_files.distinct("generation", completed)
        if not generations:
            return []
        return vector_store.search(authenticated_user_id, agent_id, generations, model.query_embed(query), query, limit, search_mode)

    # Documents indexed before Qdrant remain searchable until they are re-indexed.
    current = db.agent_files.distinct("generation", {**completed, "vectorStore": "qdrant"})
    legacy = db.agent_files.distinct("generation", {**completed, "vectorStore": {"$ne": "qdrant"}})
    if not current and not legacy:
        return []
    embedding = model.query_embed(query)
    if not legacy:
        return vector_store.search(authenticated_user_id, agent_id, current, embedding, query, limit, search_mode)
    legacy_store = MongoVectorStoreStrategy(db, model)
    if not current:
        return legacy_store.search(authenticated_user_id, agent_id, legacy, embedding, query, limit, search_mode)

    # Rank a combined candidate pool during the transition between databases.
    candidate_limit = max(limit * 4, 20) if search_mode == "hybrid" else limit
    candidates = vector_store.search(authenticated_user_id, agent_id, current, embedding, query, candidate_limit, search_mode)
    candidates += legacy_store.search(authenticated_user_id, agent_id, legacy, embedding, query, candidate_limit, search_mode)
    if search_mode == "hybrid":
        return hybrid_rank(candidates, embedding, query, limit)
    return nlargest(limit, candidates, key=lambda row: np.dot(embedding, row["vector"]))
