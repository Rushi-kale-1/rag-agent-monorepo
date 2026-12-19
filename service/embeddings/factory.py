import os

from .strategy import (
    EmbeddingStrategy,
    GeminiEmbeddingStrategy,
    LocalEmbeddingStrategy,
    OllamaEmbeddingStrategy,
)


class EmbeddingFactory:
    @staticmethod
    def create() -> EmbeddingStrategy:
        provider = os.getenv("EMBEDDING_PROVIDER", "local").lower()
        if provider == "local":
            return LocalEmbeddingStrategy()
        if provider == "gemini":
            return GeminiEmbeddingStrategy(
                os.getenv("GEMINI_API_KEY"),
                os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-2"),
                int(os.getenv("GEMINI_EMBEDDING_DIMENSIONS", "1536")),
            )
        if provider == "ollama":
            return OllamaEmbeddingStrategy(
                os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434"),
                os.getenv("OLLAMA_EMBEDDING_MODEL", "embeddinggemma"),
                int(os.getenv("OLLAMA_EMBEDDING_DIMENSIONS", "768")),
            )
        raise ValueError(f"Unsupported embedding provider: {provider}")
