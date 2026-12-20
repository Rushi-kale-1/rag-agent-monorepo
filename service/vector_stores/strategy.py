from abc import ABC, abstractmethod
from hashlib import sha256
from heapq import nlargest
from threading import Lock

import numpy as np

from .mongo_rank import hybrid_rank


class VectorStoreStrategy(ABC):
    provider: str

    @abstractmethod
    def upsert(self, nodes):
        """Persist embedded LlamaIndex nodes."""

    @abstractmethod
    def search(self, user_id, agent_id, generations, embedding, query, limit, mode):
        """Search only the authorized, published generations."""

    @abstractmethod
    def delete_generation(self, generation):
        """Remove all chunks written by an abandoned ingestion attempt."""

    @abstractmethod
    def delete_file(self, user_id, agent_id, file_id):
        """Remove all vectors for a deleted source file."""

    def health(self):
        pass

    def close(self):
        pass


def node_record(node):
    metadata = node.metadata
    return {
        "_id": node.node_id,
        "metadata": {key: metadata[key] for key in ("userId", "agentId", "fileId", "chunkIndex")},
        "generation": metadata["generation"],
        "model": metadata["model"],
        "dimensions": metadata["dimensions"],
        "chunkingStrategy": metadata["chunkingStrategy"],
        "text": node.text,
        "vector": node.embedding,
    }


class MongoVectorStoreStrategy(VectorStoreStrategy):
    provider = "mongo"

    def __init__(self, db, model):
        self.collection = db.agent_vectors
        self.model_id = model.model_id

    def upsert(self, nodes):
        for node in nodes:
            record = node_record(node)
            self.collection.replace_one({"_id": record["_id"]}, record, upsert=True)

    def search(self, user_id, agent_id, generations, embedding, query, limit, mode):
        candidates = self.collection.find({
            "metadata.userId": user_id,
            "metadata.agentId": agent_id,
            "generation": {"$in": generations},
            "model": self.model_id,
        })
        if mode == "hybrid":
            return hybrid_rank(candidates, embedding, query, limit)
        return nlargest(limit, candidates, key=lambda row: np.dot(embedding, row["vector"]))

    def delete_generation(self, generation):
        self.collection.delete_many({"generation": generation})

    def delete_file(self, user_id, agent_id, file_id):
        self.collection.delete_many({
            "metadata.userId": user_id, "metadata.agentId": agent_id, "metadata.fileId": file_id,
        })


class QdrantVectorStoreStrategy(VectorStoreStrategy):
    provider = "qdrant"
    dense_name = "dense"
    sparse_name = "bm25"

    def __init__(self, client, model, prefix="rag_agent", sparse_model=None):
        from qdrant_client import models

        self.client = client
        self.models = models
        self.prefix = prefix
        self.model_id = model.model_id
        self.dimensions = model.dimensions
        digest = sha256(f"{self.model_id}:{self.dimensions}".encode()).hexdigest()[:24]
        self.collection_name = f"{prefix}_{digest}"
        self._sparse_model = sparse_model
        self._sparse_lock = Lock()
        self._ensure_collection()

    def _ensure_collection(self):
        m = self.models
        if not self.client.collection_exists(self.collection_name):
            try:
                self.client.create_collection(
                    collection_name=self.collection_name,
                    vectors_config={self.dense_name: m.VectorParams(size=self.dimensions, distance=m.Distance.COSINE)},
                    sparse_vectors_config={self.sparse_name: m.SparseVectorParams(modifier=m.Modifier.IDF)},
                )
            except Exception:
                if not self.client.collection_exists(self.collection_name):
                    raise
        info = self.client.get_collection(self.collection_name).config.params
        dense = info.vectors.get(self.dense_name) if isinstance(info.vectors, dict) else None
        if dense is None or dense.size != self.dimensions or dense.distance != m.Distance.COSINE or self.sparse_name not in (info.sparse_vectors or {}):
            raise ValueError("Incompatible Qdrant collection configuration")
        for key in ("userId", "agentId", "fileId", "generation"):
            self.client.create_payload_index(self.collection_name, field_name=key, field_schema=m.PayloadSchemaType.KEYWORD, wait=True)

    def _sparse_vectors(self, texts, query=False):
        with self._sparse_lock:
            if self._sparse_model is None:
                from fastembed import SparseTextEmbedding

                self._sparse_model = SparseTextEmbedding(model_name="Qdrant/bm25")
            encoder = self._sparse_model.query_embed if query else self._sparse_model.embed
            return [
                self.models.SparseVector(indices=value.indices.tolist(), values=value.values.tolist())
                for value in encoder(texts)
            ]

    def upsert(self, nodes):
        sparse_vectors = self._sparse_vectors([node.text for node in nodes])
        points = [
            self.models.PointStruct(
                id=node.node_id,
                vector={self.dense_name: node.embedding, self.sparse_name: sparse},
                payload={**node.metadata, "text": node.text},
            )
            for node, sparse in zip(nodes, sparse_vectors, strict=True)
        ]
        self.client.upsert(self.collection_name, points=points, wait=True)

    def _filter(self, **values):
        m = self.models
        return m.Filter(must=[
            m.FieldCondition(key=key, match=m.MatchAny(any=value) if isinstance(value, list) else m.MatchValue(value=value))
            for key, value in values.items()
        ])

    def search(self, user_id, agent_id, generations, embedding, query, limit, mode):
        if not generations:
            return []
        m = self.models
        scope = self._filter(userId=user_id, agentId=agent_id, generation=generations)
        dense = embedding.tolist()
        arguments = {"query": dense, "using": self.dense_name}
        if mode == "hybrid":
            sparse = self._sparse_vectors([query], query=True)[0]
            if sparse.indices:
                candidate_limit = max(limit * 4, 20)
                arguments = {
                    "prefetch": [
                        m.Prefetch(query=dense, using=self.dense_name, filter=scope, limit=candidate_limit),
                        m.Prefetch(query=sparse, using=self.sparse_name, filter=scope, limit=candidate_limit),
                    ],
                    "query": m.FusionQuery(fusion=m.Fusion.RRF),
                }
        points = self.client.query_points(
            self.collection_name, **arguments, query_filter=scope, limit=limit, with_payload=True,
            with_vectors=[self.dense_name],
        ).points
        return [
            {
                "_id": str(point.id),
                "metadata": {key: point.payload[key] for key in ("userId", "agentId", "fileId", "chunkIndex")},
                **{key: point.payload[key] for key in ("generation", "model", "dimensions", "chunkingStrategy", "text")},
                "vector": point.vector[self.dense_name],
            }
            for point in points
        ]

    def health(self):
        self.client.get_collection(self.collection_name)

    def close(self):
        self.client.close()

    def delete_generation(self, generation):
        self._delete_matching(self._filter(generation=generation))

    def delete_file(self, user_id, agent_id, file_id):
        self._delete_matching(self._filter(userId=user_id, agentId=agent_id, fileId=file_id))

    def _delete_matching(self, scope):
        # A file may have been indexed with a different embedding model.
        for collection in self.client.get_collections().collections:
            if collection.name.startswith(self.prefix + "_"):
                suffix = collection.name.removeprefix(self.prefix + "_")
                if len(suffix) == 24 and all(char in "0123456789abcdef" for char in suffix):
                    self.client.delete(collection.name, points_selector=self.models.FilterSelector(filter=scope), wait=True)
