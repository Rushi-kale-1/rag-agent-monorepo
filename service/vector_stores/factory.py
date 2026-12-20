import os
from urllib.parse import urlparse

from .strategy import MongoVectorStoreStrategy, QdrantVectorStoreStrategy


class VectorStoreFactory:
    @staticmethod
    def create(db, model, provider=None):
        provider = (provider or os.getenv("VECTOR_DB_PROVIDER", "qdrant")).lower()
        if provider == "mongo":
            return MongoVectorStoreStrategy(db, model)
        if provider == "qdrant":
            from qdrant_client import QdrantClient

            url = os.getenv("VECTOR_DB_URL")
            if not url:
                raise ValueError("VECTOR_DB_URL is required for Qdrant")
            api_key = os.getenv("VECTOR_DB_API_KEY") or None
            endpoint = urlparse(url)
            if endpoint.hostname and endpoint.hostname.endswith(".cloud.qdrant.io"):
                if endpoint.scheme != "https" or not api_key:
                    raise ValueError("Qdrant Cloud requires an HTTPS endpoint and VECTOR_DB_API_KEY")
            client = QdrantClient(url=url, api_key=api_key, timeout=30)
            try:
                return QdrantVectorStoreStrategy(
                    client, model, os.getenv("VECTOR_DB_COLLECTION_PREFIX", "rag_agent")
                )
            except Exception:
                client.close()
                raise
        raise ValueError(f"Unsupported vector database: {provider}")
