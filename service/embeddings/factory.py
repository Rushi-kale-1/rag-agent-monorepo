import os

from .strategy import (
    EmbeddingStrategy,
    FastEmbedEmbeddingStrategy,
    GeminiEmbeddingStrategy,
    OllamaEmbeddingStrategy,
)


class EmbeddingFactory:
    @staticmethod
    def create() -> EmbeddingStrategy:
        provider = os.getenv("EMBEDDING_PROVIDER", "fastembed").lower()
        model = os.getenv("EMBEDDING_MODEL")
        dimensions = os.getenv("EMBEDDING_DIMENSIONS")
        api_key = os.getenv("EMBEDDING_API_KEY")
        base_url = os.getenv("EMBEDDING_BASE_URL")

        if provider in ("fastembed", "local"):
            return FastEmbedEmbeddingStrategy(
                model or FastEmbedEmbeddingStrategy.model_id,
                int(dimensions) if dimensions else None,
            )
        if provider == "gemini":
            return GeminiEmbeddingStrategy(
                api_key,
                model or "gemini-embedding-2",
                int(dimensions or "1536"),
            )
        if provider == "ollama":
            return OllamaEmbeddingStrategy(
                base_url or "http://127.0.0.1:11434",
                model or "embeddinggemma",
                int(dimensions or "768"),
            )
        raise ValueError(f"Unsupported embedding provider: {provider}")
