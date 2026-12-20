import unittest
from unittest.mock import MagicMock, Mock

import mongomock
import numpy as np

from service.embeddings.strategy import FastEmbedEmbeddingStrategy
from service.rag import chunks, index, retrieve
from service.vector_stores.strategy import MongoVectorStoreStrategy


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
        results = retrieve(db, model, "alice", agent, "research", vector_store=MongoVectorStoreStrategy(db, model))
        self.assertEqual(len(results), 1)
        self.assertEqual(results[0]["metadata"], {"userId": "alice", "agentId": agent})
        self.assertEqual(results[0]["generation"], "current")
        with self.assertRaises(PermissionError):
            retrieve(db, model, "bob", agent, "research")


    def test_hybrid_search_uses_agent_config_and_keyword_matches(self):
        db = mongomock.MongoClient().rag_agent
        agent = str(db.agents.insert_one({
            "createdBy": "alice",
            "ragConfig": {"searchMode": "hybrid", "topK": 1},
        }).inserted_id)
        db.agent_files.insert_one({"agentId": agent, "ingestionStatus": "completed", "generation": "current"})
        for text, vector, owner, generation in [
            ("Semantic match", [1.0], "alice", "current"),
            ("Error E123", [0.2], "alice", "current"),
            ("E123 E123", [1.0], "bob", "current"),
            ("E123 E123", [1.0], "alice", "partial"),
        ]:
            db.agent_vectors.insert_one({
                "metadata": {"userId": owner, "agentId": agent},
                "generation": generation, "model": "test", "text": text, "vector": vector,
            })
        model = Mock(model_id="test")
        model.query_embed.return_value = np.array([1.0])
        self.assertEqual([row["text"] for row in retrieve(db, model, "alice", agent, "E123", vector_store=MongoVectorStoreStrategy(db, model))], ["Error E123"])
        self.assertEqual([row["text"] for row in retrieve(db, model, "alice", agent, "E123", search_mode="vector", vector_store=MongoVectorStoreStrategy(db, model))], ["Semantic match"])
        db.agents.update_one({"createdBy": "alice"}, {"$set": {"ragConfig.topK": 2}})
        self.assertEqual(len(retrieve(db, model, "alice", agent, "E123", vector_store=MongoVectorStoreStrategy(db, model))), 2)


class ChunkingTests(unittest.TestCase):
    def test_natural_boundaries_and_long_sections(self):
        first = "a" * 450 + "."
        second = "b" * 450 + "."
        self.assertEqual(list(chunks(first + " " + second, "sentence")), [first, second])
        self.assertEqual(list(chunks(first + "\n" + second, "paragraph")), [first, second])
        self.assertTrue(all(len(part) <= 800 for part in chunks("x" * 1900, "paragraph")))
        self.assertNotEqual(list(chunks(first + " " + second)), [first, second])
        for strategy in ("fixed", "sentence", "paragraph"):
            with self.assertRaises(ValueError):
                list(chunks(" \n", strategy))

    def test_ingestion_uses_upload_strategy(self):
        db = mongomock.MongoClient().rag_agent
        agent = str(db.agents.insert_one({"createdBy": "alice", "ragConfig": {"chunkingStrategy": "fixed"}}).inserted_id)
        file = {"agentId": agent, "originalFilename": "test.txt", "uploadStatus": "uploaded", "claim": "job", "chunkingStrategy": "sentence"}
        file["_id"] = db.agent_files.insert_one(file).inserted_id
        model = Mock(model_id="test", dimensions=1)
        model.embed.side_effect = lambda batch: np.ones((len(batch), 1))
        first, second = "a" * 450 + ".", "b" * 450 + "."
        self.assertEqual(index(db, model, file, (first + " " + second).encode(), "job", vector_store=MongoVectorStoreStrategy(db, model)), 2)
        self.assertEqual([row["text"] for row in db.agent_vectors.find().sort("metadata.chunkIndex")], [first, second])


class EmbeddingStrategyTests(unittest.TestCase):
    def test_factory_and_gemini_retrieval_format(self):
        from unittest.mock import patch

        from service.embeddings.factory import EmbeddingFactory
        from service.embeddings.strategy import GeminiEmbeddingStrategy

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

        from service.embeddings.factory import EmbeddingFactory
        from service.embeddings.strategy import OllamaEmbeddingStrategy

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

        from service.embeddings.factory import EmbeddingFactory
        from service.embeddings.strategy import FastEmbedEmbeddingStrategy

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


class QdrantPipelineTests(unittest.TestCase):
    def test_ingestion_search_hybrid_and_cleanup(self):
        from types import SimpleNamespace
        from uuid import uuid4

        from qdrant_client import QdrantClient

        from service.parsers.factory import TextParsingFactory
        from service.vector_stores.strategy import QdrantVectorStoreStrategy

        class SparseModel:
            def embed(self, texts):
                for text in texts:
                    indices = np.array([1 if "E123" in text else 2])
                    yield SimpleNamespace(indices=indices, values=np.array([1.0]))

            query_embed = embed

        model = Mock(model_id="test", dimensions=2)
        model.embed.side_effect = lambda batch: [
            np.array([0.2, 1.0]) if "E123" in text else np.array([1.0, 0.0])
            for text in batch
        ]
        model.query_embed.return_value = np.array([1.0, 0.0])
        db = mongomock.MongoClient().rag_agent
        agent = str(db.agents.insert_one({
            "createdBy": "alice", "ragConfig": {"searchMode": "hybrid", "topK": 1},
        }).inserted_id)
        client = QdrantClient(":memory:")
        store = QdrantVectorStoreStrategy(client, model, sparse_model=SparseModel())
        parser = TextParsingFactory.create("docling")

        def add_file(text, publish=True):
            generation = uuid4().hex
            file = {"agentId": agent, "originalFilename": "test.txt", "uploadStatus": "uploaded", "claim": generation}
            file["_id"] = db.agent_files.insert_one(file).inserted_id
            self.assertEqual(index(db, model, file, text.encode(), generation, parser, store), 1)
            if publish:
                db.agent_files.update_one({"_id": file["_id"]}, {"$set": {
                    "generation": generation, "ingestionStatus": "completed", "vectorStore": "qdrant",
                }})
            return file

        add_file("Semantic text")
        keyword_file = add_file("Error E123")
        partial = add_file("E123 unpublished", publish=False)
        self.assertEqual(retrieve(db, model, "alice", agent, "E123", vector_store=store)[0]["text"], "Error E123")
        self.assertEqual(retrieve(db, model, "alice", agent, "E123", search_mode="vector", vector_store=store)[0]["text"], "Semantic text")
        with self.assertRaises(PermissionError):
            retrieve(db, model, "bob", agent, "E123", vector_store=store)
        legacy_generation = uuid4().hex
        db.agent_files.insert_one({"agentId": agent, "generation": legacy_generation, "ingestionStatus": "completed"})
        db.agent_vectors.insert_one({
            "metadata": {"userId": "alice", "agentId": agent},
            "generation": legacy_generation,
            "model": model.model_id,
            "text": "Legacy manual",
            "vector": [0.5, 0.5],
        })
        db.agents.update_one({"createdBy": "alice"}, {"$set": {"ragConfig.topK": 3}})
        combined = retrieve(db, model, "alice", agent, "E123", vector_store=store)
        self.assertEqual({row["text"] for row in combined}, {"Semantic text", "Error E123", "Legacy manual"})
        store.delete_generation(partial["claim"])
        store.delete_file("alice", agent, str(keyword_file["_id"]))
        self.assertEqual(client.count(store.collection_name).count, 1)
        client.close()


class DeletionTests(unittest.TestCase):
    def test_deletion_consumer_handles_and_acknowledges_stream_message(self):
        from unittest.mock import patch
        from service.main import consume_deletions, DELETION_STREAM, DELETION_GROUP

        queue, files, storage, vector_store, model, stop = (MagicMock() for _ in range(6))
        stop.is_set.side_effect = [False, False, True, True]
        files.find.return_value.sort.return_value.limit.return_value = []
        queue.xautoclaim.return_value = ("0-0", [], [])
        queue.xreadgroup.return_value = [(DELETION_STREAM, [("1-0", {"fileId": "file-id"})])]
        pipe = queue.pipeline.return_value.__enter__.return_value
        with patch("service.main.delete_documents") as delete:
            consume_deletions(queue, files, storage, vector_store, model, stop)
        delete.assert_called_once_with(queue, files, storage, vector_store, model, "file-id")
        pipe.xack.assert_called_once_with(DELETION_STREAM, DELETION_GROUP, "1-0")
        pipe.xdel.assert_called_once_with(DELETION_STREAM, "1-0")

    def test_removes_queued_and_pending_messages_and_all_document_data(self):
        from datetime import UTC, datetime
        from unittest.mock import patch

        from service.main import delete_documents, STREAM, GROUP

        db = mongomock.MongoClient().rag_agent
        files = db.agent_files
        file_id = files.insert_one({
            "agentId": "agent", "uploadStatus": "deleting", "ingestionStatus": "deleting",
            "deletionUserId": "alice", "deletionRequestedAt": datetime.now(UTC),
            "updatedAt": datetime.now(UTC), "objectKey": "documents/file.pdf",
            "messageId": "1-0",
        }).inserted_id
        db.agent_vectors.insert_many([
            {"metadata": {"userId": "alice", "agentId": "agent", "fileId": str(file_id)}},
            {"metadata": {"userId": "alice", "agentId": "agent", "fileId": "other"}},
        ])
        queue = MagicMock()
        pipe = queue.pipeline.return_value.__enter__.return_value
        queue.xrange.side_effect = [
            [("1-0", {"fileId": str(file_id)}), ("2-0", {"fileId": "other"}), ("3-0", {"fileId": str(file_id)})],
            [], [],
        ]
        storage, vector_store = Mock(), Mock()
        with patch.dict("os.environ", {"IDRIVE_BUCKET_NAME": "test-bucket"}):
            delete_documents(queue, files, storage, vector_store)
        storage.delete_object.assert_called_once_with(Bucket="test-bucket", Key="documents/file.pdf")
        vector_store.delete_file.assert_called_once_with("alice", "agent", str(file_id))
        pipe.xack.assert_any_call(STREAM, GROUP, "1-0")
        pipe.xack.assert_any_call(STREAM, GROUP, "3-0")
        pipe.xdel.assert_any_call(STREAM, "1-0")
        pipe.xdel.assert_any_call(STREAM, "3-0")
        self.assertNotIn((STREAM, "2-0"), [call.args for call in pipe.xdel.call_args_list])
        self.assertIsNone(files.find_one({"_id": file_id}))
        self.assertEqual(db.agent_vectors.count_documents({}), 1)

    def test_deletion_retries_and_keeps_metadata_until_vectors_are_removed(self):
        from datetime import UTC, datetime
        from unittest.mock import patch

        from service.main import delete_documents

        db = mongomock.MongoClient().rag_agent
        files = db.agent_files
        file_id = files.insert_one({
            "agentId": "agent", "uploadStatus": "deleting", "ingestionStatus": "deleting",
            "deletionUserId": "alice", "deletionRequestedAt": datetime.now(UTC),
            "updatedAt": datetime.now(UTC), "objectKey": "documents/file.pdf",
        }).inserted_id
        queue, storage, vector_store = Mock(), Mock(), Mock()
        queue.xrange.return_value = []
        vector_store.delete_file.side_effect = [RuntimeError("offline"), None]
        with patch.dict("os.environ", {"IDRIVE_BUCKET_NAME": "test-bucket"}), patch("service.main.log"):
            delete_documents(queue, files, storage, vector_store)
            self.assertEqual(files.find_one({"_id": file_id})["uploadStatus"], "deleting")
            files.update_one({"_id": file_id}, {"$unset": {"nextDeletionAttemptAt": ""}})
            delete_documents(queue, files, storage, vector_store)
        self.assertIsNone(files.find_one({"_id": file_id}))
        self.assertEqual(storage.delete_object.call_count, 2)
