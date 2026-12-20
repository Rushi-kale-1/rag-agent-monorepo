import unittest
from datetime import UTC, datetime, timedelta
from unittest.mock import Mock, patch

import jwt
from fastapi import FastAPI
from fastapi.testclient import TestClient
import mongomock

from bson import ObjectId

from .chat.engine import AgentEngine
from .chat.api import router


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.agent = {"_id": ObjectId(), "instructions": "Answer concisely."}
        self.llm = Mock()
        self.knowledge = Mock()
        self.sources = Mock()
        self.engine = AgentEngine(self.llm, self.knowledge)

    def test_general_conversation_skips_retrieval(self):
        self.llm.execute.side_effect = [iter(["GENERAL"]), iter(["Hello", "!"])]
        history = [{"role": "user", "content": "Hi, how are you?"}]
        result = list(self.engine.run("owner", self.agent, history, self.sources))
        self.assertEqual(result, ["Hello", "!"])
        self.knowledge.execute.assert_not_called()
        self.sources.assert_called_once_with([])
        self.assertEqual(self.llm.execute.call_args.args[0][0]["content"], "Answer concisely.")

    def test_knowledge_route_uses_authorized_context_and_citations(self):
        self.llm.execute.side_effect = [iter(["KNOWLEDGE"]), iter(["20 days [1]"])]
        citation = {"number": 1, "filename": "Leave policy.pdf", "excerpt": "Annual leave is 20 days."}
        self.knowledge.execute.return_value = [citation]
        history = [{"role": "user", "content": "What is our leave policy?"}]
        result = list(self.engine.run("owner", self.agent, history, self.sources))
        self.assertEqual(result, ["20 days [1]"])
        self.knowledge.execute.assert_called_once_with("owner", str(self.agent["_id"]), history[0]["content"])
        self.sources.assert_called_once_with([citation])
        prompt = self.llm.execute.call_args.args[0][0]["content"]
        self.assertIn("Answer concisely.", prompt)
        self.assertIn("[1] Leave policy.pdf\nAnnual leave is 20 days.", prompt)


class ChatAccessTests(unittest.TestCase):
    def test_chat_rejects_missing_token_and_foreign_agent(self):
        app = FastAPI()
        app.include_router(router)
        app.state.mongo = mongomock.MongoClient()
        db = app.state.mongo.rag_agent
        user_id = db.users.insert_one({"name": "Owner"}).inserted_id
        foreign_agent = db.agents.insert_one({"createdBy": str(ObjectId())}).inserted_id
        client = TestClient(app)
        body = {"id": "47884b6e-5520-4f6e-8237-bd31dfa2ca63", "agentId": str(foreign_agent)}
        secret = "test-only-signing-key-at-least-32-bytes"
        with patch.dict("os.environ", {"JWT_SECRET": secret}):
            self.assertEqual(client.post("/chat/conversations", json=body).status_code, 401)
            token = jwt.encode({"userId": str(user_id), "exp": datetime.now(UTC) + timedelta(minutes=1)}, secret, algorithm="HS256")
            result = client.post("/chat/conversations", json=body, headers={"Authorization": f"Bearer {token}"})
        self.assertEqual(result.status_code, 404)


if __name__ == "__main__":
    unittest.main()
