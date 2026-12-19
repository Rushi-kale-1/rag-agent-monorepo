from abc import ABC, abstractmethod

import numpy as np
import requests
from fastembed import TextEmbedding


class EmbeddingStrategy(ABC):
    model_id: str
    dimensions: int

    @abstractmethod
    def embed(self, texts: list[str]) -> list[np.ndarray]:
        """Embed a batch of document chunks."""

    @abstractmethod
    def query_embed(self, text: str) -> np.ndarray:
        """Embed a retrieval query in the same vector space."""


class FastEmbedEmbeddingStrategy(EmbeddingStrategy):
    model_id = "sentence-transformers/all-MiniLM-L6-v2"
    dimensions = 384

    def __init__(self, model=model_id, dimensions=None):
        supported = next(
            (
                entry
                for entry in TextEmbedding.list_supported_models()
                if entry["model"].lower() == model.lower()
            ),
            None,
        )
        if supported is None:
            raise ValueError(f"Unsupported FastEmbed model: {model}")
        self.model_id = supported["model"]
        self.dimensions = supported["dim"]
        if dimensions is not None and dimensions != self.dimensions:
            raise ValueError(f"{self.model_id} requires {self.dimensions} dimensions")
        self.model = TextEmbedding(self.model_id, threads=2)

    def embed(self, texts):
        return list(self.model.embed(texts))

    def query_embed(self, text):
        return next(self.model.query_embed(text))


class GeminiEmbeddingStrategy(EmbeddingStrategy):
    def __init__(self, api_key, model, dimensions):
        if not api_key:
            raise ValueError("EMBEDDING_API_KEY is required for Gemini")
        if model not in ("gemini-embedding-2", "gemini-embedding-001"):
            raise ValueError("Unsupported Gemini embedding model")
        if not 128 <= dimensions <= 3072:
            raise ValueError("Gemini dimensions must be between 128 and 3072")
        self.api_key = api_key
        self.model = model
        self.dimensions = dimensions
        self.model_id = f"{model}:{dimensions}"

    def _embed(self, texts, query=False):
        requests_payload = []
        for text in texts:
            payload = {
                "model": f"models/{self.model}",
                "outputDimensionality": self.dimensions,
            }
            if self.model == "gemini-embedding-2":
                text = (
                    f"task: search result | query: {text}"
                    if query
                    else f"title: none | text: {text}"
                )
            else:
                payload["taskType"] = (
                    "RETRIEVAL_QUERY" if query else "RETRIEVAL_DOCUMENT"
                )
            payload["content"] = {"parts": [{"text": text}]}
            requests_payload.append(payload)

        response = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:batchEmbedContents",
            headers={"x-goog-api-key": self.api_key},
            json={"requests": requests_payload},
            timeout=60,
        )
        response.raise_for_status()
        embeddings = response.json()["embeddings"]
        if len(embeddings) != len(texts):
            raise ValueError("Unexpected Gemini embedding count")
        vectors = []
        for embedding in embeddings:
            vector = np.asarray(embedding["values"], dtype=np.float32)
            norm = np.linalg.norm(vector)
            if vector.shape != (self.dimensions,) or not np.isfinite(norm) or norm == 0:
                raise ValueError("Invalid Gemini embedding")
            vectors.append(vector / norm)
        return vectors

    def embed(self, texts):
        return self._embed(texts)

    def query_embed(self, text):
        return self._embed([text], query=True)[0]


class OllamaEmbeddingStrategy(EmbeddingStrategy):
    def __init__(self, base_url, model, dimensions):
        if not model or dimensions < 1:
            raise ValueError("Ollama requires a model and positive dimensions")
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.dimensions = dimensions
        self.model_id = f"ollama:{model}:{dimensions}"

    def embed(self, texts):
        response = requests.post(
            f"{self.base_url}/api/embed",
            json={
                "model": self.model,
                "input": texts,
                "dimensions": self.dimensions,
                "truncate": False,
            },
            timeout=120,
        )
        response.raise_for_status()
        embeddings = response.json()["embeddings"]
        if len(embeddings) != len(texts):
            raise ValueError("Unexpected Ollama embedding count")

        vectors = []
        for embedding in embeddings:
            vector = np.asarray(embedding, dtype=np.float32)
            norm = np.linalg.norm(vector)
            if vector.shape != (self.dimensions,) or not np.isfinite(norm) or norm == 0:
                raise ValueError("Invalid Ollama embedding")
            vectors.append(vector / norm)
        return vectors

    def query_embed(self, text):
        return self.embed([text])[0]
