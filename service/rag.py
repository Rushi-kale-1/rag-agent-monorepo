from datetime import UTC, datetime
from heapq import nlargest
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from bson import ObjectId
from docx import Document
from pypdf import PdfReader

from .embeddings.strategy import EmbeddingStrategy


def extract(data, filename):
    suffix = Path(filename).suffix.lower()
    if suffix == ".pdf":
        return "\n".join(
            page.extract_text() or "" for page in PdfReader(BytesIO(data)).pages
        )
    if suffix == ".docx":
        with ZipFile(BytesIO(data)) as archive:
            if sum(item.file_size for item in archive.infolist()) > 256 * 1024**2:
                raise ValueError("Expanded document too large")
        document = Document(BytesIO(data))
        lines = [p.text for p in document.paragraphs]
        for table in document.tables:
            lines.extend(
                " ".join(cell.text for cell in row.cells) for row in table.rows
            )
        return "\n".join(lines)
    if suffix in (".txt", ".md"):
        return data.decode("utf-8-sig")
    raise ValueError("Unsupported file type")


def chunks(text):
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


def index(db, model: EmbeddingStrategy, file, data, generation):
    agent_id = file["agentId"]
    agent = db.agents.find_one({"_id": ObjectId(agent_id)})
    if (
        not agent
        or not isinstance(agent.get("createdBy"), str)
        or not agent["createdBy"]
    ):
        raise ValueError("Missing agent owner")
    metadata = {
        "userId": agent["createdBy"],
        "agentId": agent_id,
        "fileId": str(file["_id"]),
    }
    parts = list(chunks(extract(data, file["originalFilename"])))
    for offset in range(0, len(parts), 32):
        lease = db.agent_files.update_one(
            {"_id": file["_id"], "claim": generation},
            {"$set": {"updatedAt": datetime.now(UTC)}},
        )
        if not lease.matched_count:
            raise RuntimeError("File deleted or job reassigned")
        batch = parts[offset : offset + 32]
        vectors = model.embed(batch)
        db.agent_vectors.insert_many(
            [
                {
                    "metadata": {**metadata, "chunkIndex": offset + i},
                    "generation": generation,
                    "model": model.model_id,
                    "dimensions": model.dimensions,
                    "text": part,
                    "vector": vector.tolist(),
                }
                for i, (part, vector) in enumerate(zip(batch, vectors, strict=True))
            ]
        )
    return len(parts)


def retrieve(
    db,
    model: EmbeddingStrategy,
    authenticated_user_id: str,
    agent_id: str,
    query: str,
    limit=5,
):
    """Internal caller supplies the verified identity from the session."""
    if not isinstance(authenticated_user_id, str) or not authenticated_user_id:
        raise PermissionError("Missing identity")
    if not isinstance(agent_id, str) or not ObjectId.is_valid(agent_id):
        raise PermissionError("Invalid agent")
    if not db.agents.find_one(
        {"_id": ObjectId(agent_id), "createdBy": authenticated_user_id}
    ):
        raise PermissionError("Agent unavailable")
    active = db.agent_files.distinct(
        "generation", {"agentId": agent_id, "ingestionStatus": "completed"}
    )
    candidates = db.agent_vectors.find(
        {
            "metadata.userId": authenticated_user_id,
            "metadata.agentId": agent_id,
            "generation": {"$in": active},
            "model": model.model_id,
        }
    )
    embedding = model.query_embed(query)
    return nlargest(limit, candidates, key=lambda row: np.dot(embedding, row["vector"]))
