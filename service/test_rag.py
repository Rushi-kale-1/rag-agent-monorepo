import unittest
from unittest.mock import Mock

import mongomock
import numpy as np

from .embeddings.strategy import FastEmbedEmbeddingStrategy
from .rag import retrieve


class RetrievalTests(unittest.TestCase):
    def test_owner_agent_and_active_generation_are_required(self):
        db = mongomock.MongoClient().rag_agent
        agent = str(db.agents.insert_one({"createdBy": "alice"}).inserted_id)
        db.agent_files.insert_one(
            {"agentId": agent, "ingestionStatus": "completed", "generation": "current"}
        )
        for user, scope, generation in [
            ("alice", agent, "current"),
            ("bob", agent, "current"),
            ("alice", "another", "current"),
            ("alice", agent, "partial"),
        ]:
            db.agent_vectors.insert_one(
                {
                    "metadata": {"userId": user, "agentId": scope},
                    "model": FastEmbedEmbeddingStrategy.model_id,
                    "vector": [1.0],
                    "generation": generation,
                }
            )
        model = Mock()
        model.model_id = FastEmbedEmbeddingStrategy.model_id
        model.query_embed.return_value = np.array([1.0])
        results = retrieve(db, model, "alice", agent, "research")
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["metadata"], {"userId": "alice", "agentId": agent})
        self.assertEqual(results[0]["generation"], "current")
        with self.assertRaises(PermissionError):
            retrieve(db, model, "bob", agent, "research")


class EmbeddingStrategyTests(unittest.TestCase):
    def test_factory_and_gemini_retrieval_format(self):
        from unittest.mock import patch

        from .embeddings.factory import EmbeddingFactory
        from .embeddings.strategy import GeminiEmbeddingStrategy

        settings = {
            "EMBEDDING_PROVIDER": "gemini",
            "EMBEDDING_API_KEY": "test-key",
            "EMBEDDING_MODEL": "gemini-embedding-2",
            "EMBEDDING_DIMENSIONS": "1536",
        }
        with patch.dict("os.environ", settings):
            model = EmbeddingFactory.create()
        self.assertIsInstance(model, GeminiEmbeddingStrategy)
        self.assertEqual(model.model_id, "gemini-embedding-2:1536")

        with patch("service.embeddings.strategy.requests.post") as post:
            post.return_value.json.return_value = {
                "embeddings": [{"values": [1.0] * 1536}]
            }
            vector = model.embed(["FastAPI"])[0]
            payload = post.call_args.kwargs["json"]["requests"][0]
            self.assertEqual(payload["outputDimensionality"], 1536)
            self.assertEqual(
                payload["content"]["parts"][0]["text"], "title: none | text: FastAPI"
            )
            self.assertEqual(vector.shape, (1536,))
            self.assertAlmostEqual(float(np.linalg.norm(vector)), 1, places=5)
            model.query_embed("FastAPI?")
            payload = post.call_args.kwargs["json"]["requests"][0]
            self.assertEqual(
                payload["content"]["parts"][0]["text"],
                "task: search result | query: FastAPI?",
            )

    def test_ollama_factory_batch_query_and_dimension_validation(self):
        from unittest.mock import patch

        from .embeddings.factory import EmbeddingFactory
        from .embeddings.strategy import OllamaEmbeddingStrategy

        settings = {
            "EMBEDDING_PROVIDER": "ollama",
            "EMBEDDING_BASE_URL": "http://localhost:11434/",
            "EMBEDDING_MODEL": "embeddinggemma",
            "EMBEDDING_DIMENSIONS": "768",
        }
        with patch.dict("os.environ", settings):
            model = EmbeddingFactory.create()
        self.assertIsInstance(model, OllamaEmbeddingStrategy)
        self.assertEqual(model.model_id, "ollama:embeddinggemma:768")

        with patch("service.embeddings.strategy.requests.post") as post:
            post.return_value.json.return_value = {
                "embeddings": [[1.0] * 768, [2.0] * 768]
            }
            vectors = model.embed(["FastAPI", "Redis"])
            self.assertEqual(post.call_args.args[0], "http://localhost:11434/api/embed")
            self.assertEqual(
                post.call_args.kwargs["json"]["input"], ["FastAPI", "Redis"]
            )
            self.assertEqual(len(vectors), 2)
            self.assertAlmostEqual(float(np.linalg.norm(vectors[0])), 1, places=5)

            post.return_value.json.return_value = {"embeddings": [[1.0] * 768]}
            self.assertEqual(model.query_embed("FastAPI?").shape, (768,))
            post.return_value.json.return_value = {"embeddings": [[1.0] * 384]}
            with self.assertRaises(ValueError):
                model.query_embed("FastAPI?")

    def test_fastembed_factory_uses_native_dimension(self):
        from unittest.mock import patch

        from .embeddings.factory import EmbeddingFactory
        from .embeddings.strategy import FastEmbedEmbeddingStrategy

        settings = {
            "EMBEDDING_PROVIDER": "fastembed",
            "EMBEDDING_MODEL": "sentence-transformers/all-MiniLM-L6-v2",
            "EMBEDDING_DIMENSIONS": "384",
        }
        with (
            patch.dict("os.environ", settings, clear=True),
            patch("service.embeddings.strategy.TextEmbedding") as engine,
        ):
            engine.list_supported_models.return_value = [
                {"model": settings["EMBEDDING_MODEL"], "dim": 384}
            ]
            model = EmbeddingFactory.create()
            self.assertIsInstance(model, FastEmbedEmbeddingStrategy)
            self.assertEqual(model.dimensions, 384)
            engine.assert_called_once_with(settings["EMBEDDING_MODEL"], threads=2)

            settings["EMBEDDING_DIMENSIONS"] = "1536"
            with (
                patch.dict("os.environ", settings, clear=True),
                self.assertRaises(ValueError),
            ):
                EmbeddingFactory.create()
