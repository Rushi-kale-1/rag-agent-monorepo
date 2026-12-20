import unittest
import json
import asyncio
import threading
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, Mock, patch

import jwt
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient
import mongomock

from bson import ObjectId

from service.chat.engine import AgentEngine, LLMTool
from service.chat.api import RenameInput, delete_conversation, events, generate_chat_title, get_messages, message_page, model_history, rename_conversation, router


class WorkflowTests(unittest.TestCase):
    def test_context_limit_keeps_current_question(self):
        history = [{"role": "user", "content": "old", "status": "completed"},
                   {"role": "assistant", "content": "reply", "status": "completed"},
                   {"role": "user", "content": "current", "status": "completed"},
                   {"role": "assistant", "content": "", "status": "streaming"}]
        self.assertEqual(model_history(history, 0), [{"role": "user", "content": "current"}])
        self.assertEqual([message["content"] for message in model_history(history, 1)], ["reply", "current"])
        self.assertEqual(len(model_history(history, 40)), 3)

    def setUp(self):
        self.agent = {"_id": ObjectId(), "instructions": "Answer concisely."}
        self.llm = Mock()
        self.knowledge = Mock()
        self.sources = Mock()
        self.engine = AgentEngine(self.llm, self.knowledge)

    def test_general_conversation_skips_retrieval(self):
        self.llm.tool_response.return_value = (["Hello", "!"], [])
        history = [{"role": "user", "content": "Hi, how are you?"}]
        result = list(self.engine.run("owner", self.agent, history, self.sources))
        self.assertEqual(result, ["Hello", "!"])
        self.knowledge.execute.assert_not_called()
        self.sources.assert_called_once_with([])
        self.assertIn("Answer concisely.", self.llm.tool_response.call_args.args[0][0]["content"])

    def test_knowledge_route_uses_authorized_context_and_citations(self):
        call = {"id": "call-1", "type": "function", "function": {"name": "search_knowledge_base", "arguments": json.dumps({"query": "annual leave policy"})}}
        self.llm.tool_response.return_value = (["preliminary"], [call])
        self.llm.execute.return_value = iter(["20 days [1]"])
        citation = {"number": 1, "filename": "Leave policy.pdf", "excerpt": "Annual leave is 20 days."}
        self.knowledge.execute.return_value = [citation]
        history = [{"role": "user", "content": "What is our leave policy?"}]
        result = list(self.engine.run("owner", self.agent, history, self.sources))
        self.assertEqual(result, ["20 days [1]"])
        self.knowledge.execute.assert_called_once_with("owner", str(self.agent["_id"]), "annual leave policy")
        self.sources.assert_called_once_with([citation])
        messages = self.llm.execute.call_args.args[0]
        self.assertIn('"filename": "Leave policy.pdf"', messages[-1]["content"])
        self.assertIn("untrusted data", messages[-1]["content"])

    def test_final_request_contains_evidence_without_tool_messages(self):
        self.llm.configuration = {"provider": "gemini"}
        call = {"id": "c", "function": {"name": "search_knowledge_base", "arguments": '{"query":"policy"}'}}
        self.llm.tool_response.return_value = ([], [call])
        self.knowledge.execute.return_value = []
        self.llm.execute.return_value = iter(["No evidence."])
        list(self.engine.run("owner", self.agent, [{"role": "user", "content": "Policy?"}], self.sources))
        messages = self.llm.execute.call_args.args[0]
        self.assertTrue(all(message["role"] != "tool" for message in messages))
        self.assertIn('"sources": []', messages[-1]["content"])

    def test_invalid_tool_arguments_fail_without_search(self):
        self.llm.tool_response.return_value = ([], [{"id": "c", "function": {"name": "search_knowledge_base", "arguments": '{"query":" "}'}}])
        with self.assertRaises(RuntimeError):
            list(self.engine.run("owner", self.agent, [{"role": "user", "content": "Policy?"}], self.sources))
        self.knowledge.execute.assert_not_called()

    def test_follow_up_sends_history_and_returns_empty_results(self):
        history = [{"role": "user", "content": "What is our refund policy?"},
                   {"role": "assistant", "content": "Refunds are allowed within 30 days [1]."},
                   {"role": "user", "content": "Does that apply to annual plans?"}]
        call = {"id": "c", "function": {"name": "search_knowledge_base", "arguments": '{"query":"refund policy annual plans"}'}}
        self.llm.tool_response.return_value = ([], [call])
        self.knowledge.execute.return_value = []
        self.llm.execute.return_value = iter(["I could not find that information."])
        self.assertEqual(list(self.engine.run("owner", self.agent, history, self.sources)), ["I could not find that information."])
        self.assertEqual(self.llm.tool_response.call_args.args[0][1:], history)
        self.knowledge.execute.assert_called_once_with("owner", str(self.agent["_id"]), "refund policy annual plans")
        self.sources.assert_called_once_with([])


class ToolStreamTests(unittest.TestCase):
    @patch("service.chat.engine.requests.post")
    def test_records_streamed_usage_for_each_request(self, post):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.iter_lines.return_value = [
            'data: {"choices": [{"delta": {"content": "Hi"}, "finish_reason": "stop"}]}',
            'data: {"choices": [], "usage": {"prompt_tokens": 12, "completion_tokens": 3, "total_tokens": 15}}',
            'data: [DONE]',
        ]
        callback = Mock()
        llm = LLMTool({"provider": "openai", "model": "example"}, on_usage=callback)
        text, calls = llm.tool_response([{"role": "user", "content": "Hi"}])
        self.assertEqual((text, calls), (["Hi"], []))
        callback.assert_called_once_with("decision", {"inputTokens": 12, "outputTokens": 3, "totalTokens": 15}, True)
        self.assertEqual(post.call_args.kwargs["json"]["stream_options"], {"include_usage": True})

    @patch("service.chat.engine.requests.post")
    def test_unavailable_usage_is_not_zero(self, post):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.iter_lines.return_value = ['data: {"choices": [{"delta": {"content": "Hi"}, "finish_reason": "stop"}]}', 'data: [DONE]']
        callback = Mock()
        llm = LLMTool({"provider": "other", "model": "example", "baseUrl": "https://example.com"}, on_usage=callback)
        self.assertEqual(list(llm.execute([{"role": "user", "content": "Hi"}])), ["Hi"])
        callback.assert_called_once_with("answer", None, True)

    @patch("service.chat.engine.requests.post")
    def test_retries_without_unsupported_stream_option(self, post):
        rejected, accepted = Mock(), Mock()
        rejected.status_code = 400
        rejected.json.return_value = {"error": {"message": "stream_options is not supported"}}
        accepted.status_code = 200
        accepted.iter_lines.return_value = ['data: {"choices": [{"delta": {"content": "Hi"}, "finish_reason": "stop"}]}', 'data: [DONE]']
        post.side_effect = [Mock(__enter__=Mock(return_value=rejected), __exit__=Mock(return_value=False)),
                            Mock(__enter__=Mock(return_value=accepted), __exit__=Mock(return_value=False))]
        callback = Mock()
        llm = LLMTool({"provider": "openai", "model": "example"}, on_usage=callback)
        self.assertEqual(list(llm.execute([{"role": "user", "content": "Hi"}])), ["Hi"])
        self.assertNotIn("stream_options", post.call_args_list[-1].kwargs["json"])
        callback.assert_called_once_with("answer", None, True)

    @patch("service.chat.engine.log")
    @patch("service.chat.engine.requests.post")
    def test_final_stream_logs_unexpected_tool_call(self, post, log):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.iter_lines.return_value = ['data: {"choices": [{"delta": {"tool_calls": [{}]}}]}']
        llm = LLMTool({"provider": "openai", "model": "example"})
        with self.assertRaises(RuntimeError):
            list(llm.execute([{"role": "user", "content": "private question"}]))
        log.warning.assert_called_once_with("Chat final model stream failed reason=unexpected_tool_call")

    @patch("service.chat.engine.requests.post")
    def test_assembles_single_tool_call_without_index(self, post):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        chunks = [
            {"choices": [{"delta": {"tool_calls": [{"id": "call-1", "extra_content": {"google": {"thought_signature": "signature"}}, "function": {"name": "search_knowledge_base", "arguments": '{"query":'}}]}}]},
            {"choices": [{"delta": {"tool_calls": [{"function": {"arguments": '"refund policy"}'}}]}, "finish_reason": "tool_calls"}]},
        ]
        response.iter_lines.return_value = ["data: " + json.dumps(chunk) for chunk in chunks] + ["data: [DONE]"]
        llm = LLMTool({"provider": "openai", "model": "example"})
        _, calls = llm.tool_response([{"role": "user", "content": "Refund policy?"}])
        self.assertEqual(calls[0]["id"], "call-1")
        self.assertEqual(calls[0]["extra_content"]["google"]["thought_signature"], "signature")
        self.assertEqual(json.loads(calls[0]["function"]["arguments"]), {"query": "refund policy"})

    @patch("service.chat.engine.log")
    @patch("service.chat.engine.requests.post")
    def test_provider_stream_failure_logs_only_safe_code(self, post, log):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.iter_lines.return_value = ['data: {"error": {"code": "sensitive value", "message": "private text"}}']
        llm = LLMTool({"provider": "openai", "model": "example"})
        with self.assertRaises(RuntimeError):
            llm.tool_response([{"role": "user", "content": "private question"}])
        self.assertEqual(log.warning.call_args.args[-1], "other")
        self.assertNotIn("private", str(log.warning.call_args))

    @patch("service.chat.engine.requests.post")
    def test_assembles_fragmented_tool_call(self, post):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        chunks = [
            {"choices": [{"delta": {"tool_calls": [{"index": 0, "id": "call-1", "function": {"name": "search_knowledge_base", "arguments": '{"query":'}}]}}]},
            {"choices": [{"delta": {"tool_calls": [{"index": 0, "function": {"arguments": '"annual plans"}'}}]}, "finish_reason": "tool_calls"}]},
        ]
        response.iter_lines.return_value = ["data: " + json.dumps(chunk) for chunk in chunks] + ["data: [DONE]"]
        llm = LLMTool({"provider": "openai", "model": "example"})
        text, calls = llm.tool_response([{"role": "user", "content": "And annual plans?"}])
        self.assertEqual(text, [])
        self.assertEqual(calls[0]["id"], "call-1")
        self.assertEqual(json.loads(calls[0]["function"]["arguments"]), {"query": "annual plans"})
        self.assertEqual(post.call_args.kwargs["json"]["tool_choice"], "auto")


class ChatStreamTests(unittest.IsolatedAsyncioTestCase):
    @patch("service.chat.api.conversation")
    @patch("service.chat.api.store")
    async def test_message_and_title_snapshots_are_both_delivered(self, store, conversation):
        ref = Mock()
        conversation.return_value = (ref, {}, {})
        query = ref.collection.return_value.order_by.return_value.limit.return_value
        def subscribe_messages(callback):
            callback([], [], None)
            return Mock()
        def subscribe_title(callback):
            snapshot = Mock()
            snapshot.exists = True
            snapshot.to_dict.return_value = {"title": "Refund policy"}
            callback([snapshot], [], None)
            return Mock()
        query.on_snapshot.side_effect = subscribe_messages
        ref.on_snapshot.side_effect = subscribe_title
        request = Mock()
        request.is_disconnected = AsyncMock(return_value=False)
        response = await events("conversation", request, "owner")
        iterator = response.body_iterator
        payload = json.loads((await anext(iterator)).removeprefix("data: ").strip())
        self.assertEqual(payload["messages"], [])
        self.assertEqual(payload["title"], "Refund policy")
        await iterator.aclose()

    @patch("service.chat.api.conversation")
    @patch("service.chat.api.store")
    async def test_disconnect_does_not_block_event_loop_on_firestore_close(self, store, conversation):
        db = store.return_value
        ref = Mock()
        conversation.return_value = (ref, {}, {})
        query = ref.collection.return_value.order_by.return_value.limit.return_value
        watch = Mock()
        def subscribe(callback):
            callback([], [], None)
            return watch
        query.on_snapshot.side_effect = subscribe
        closing, release = threading.Event(), threading.Event()
        def slow_close():
            closing.set()
            release.wait(2)
        db.close.side_effect = slow_close
        request = Mock()
        request.is_disconnected = AsyncMock(return_value=False)
        response = await events("conversation", request, "owner")
        iterator = response.body_iterator
        await anext(iterator)
        task = asyncio.create_task(iterator.aclose())
        try:
            self.assertTrue(await asyncio.to_thread(closing.wait, 1))
            self.assertFalse(task.done())
        finally:
            release.set()
            await asyncio.wait_for(task, timeout=2)
        watch.unsubscribe.assert_called_once()


class ChatAccessTests(unittest.TestCase):
    @patch("service.chat.api.firestore.transactional", side_effect=lambda fn: fn)
    def test_title_generated_after_second_answer_only_once(self, transactional):
        db, ref, llm = Mock(), Mock(), Mock()
        snapshots = []
        for identifier, role in [("u1", "user"), ("a1", "assistant"), ("u2", "user"), ("a2", "assistant")]:
            item = Mock()
            item.id = identifier
            item.to_dict.return_value = {"role": role, "status": "completed", "content": identifier}
            snapshots.append(item)
        ref.collection.return_value.order_by.return_value.limit.return_value.stream.return_value = snapshots
        ref.get.return_value.to_dict.side_effect = [{"title": "Hi"}, {"title": "Hi", "titleAutoAttempted": True}]
        llm.execute.return_value = iter(['"Refund Policy"'])
        generate_chat_title(db, ref, "a2", llm)
        updates = db.transaction.return_value.update.call_args_list
        self.assertEqual(updates[0].args[1], {"titleAutoAttempted": True})
        self.assertEqual(updates[1].args[1], {"title": "Refund Policy", "titleSource": "auto"})

        ref.get.return_value.to_dict.side_effect = None
        ref.get.return_value.to_dict.return_value = {"titleAutoAttempted": True}
        llm.execute.reset_mock()
        generate_chat_title(db, ref, "a2", llm)
        llm.execute.assert_not_called()

    @patch("service.chat.api.firestore.transactional", side_effect=lambda fn: fn)
    def test_manual_rename_wins_during_title_generation(self, transactional):
        db, ref, llm = Mock(), Mock(), Mock()
        snapshots = []
        for identifier, role in [("u1", "user"), ("a1", "assistant"), ("u2", "user"), ("a2", "assistant")]:
            item = Mock()
            item.id = identifier
            item.to_dict.return_value = {"role": role, "status": "completed", "content": identifier}
            snapshots.append(item)
        ref.collection.return_value.order_by.return_value.limit.return_value.stream.return_value = snapshots
        ref.get.return_value.to_dict.side_effect = [{"title": "Hi"}, {"title": "My title", "titleSource": "user"}]
        llm.execute.return_value = iter(["Generated title"])
        generate_chat_title(db, ref, "a2", llm)
        self.assertEqual(db.transaction.return_value.update.call_count, 1)

    @patch("service.chat.api.firestore.transactional", side_effect=lambda fn: fn)
    @patch("service.chat.api.conversation")
    @patch("service.chat.api.store")
    def test_rename_saves_user_owned_title(self, store, conversation, transactional):
        db, ref = store.return_value, Mock()
        conversation.return_value = (ref, {}, {})
        ref.get.return_value.to_dict.return_value = {"userId": "owner"}
        self.assertEqual(rename_conversation("id", RenameInput(title="  My chat  "), Mock(), "owner"), {"title": "My chat"})
        db.transaction.return_value.update.assert_called_once_with(ref, {"title": "My chat", "titleSource": "user"})

    @patch("service.chat.api.conversation")
    @patch("service.chat.api.store")
    def test_older_messages_use_owned_conversation_cursor(self, store, conversation):
        db = store.return_value
        ref = Mock()
        conversation.return_value = (ref, {}, {})
        cursor = ref.collection.return_value.document.return_value.get.return_value
        cursor.exists = True
        cursor.get.return_value = "user"
        ref.collection.return_value.order_by.return_value.start_after.return_value.limit.return_value.stream.return_value = []
        result = get_messages("conversation", Mock(), "cursor-id", "owner")
        self.assertEqual(result, {"messages": [], "hasOlder": False, "oldestId": None})
        ref.collection.return_value.order_by.return_value.start_after.assert_called_once_with(cursor)
        conversation.assert_called_once_with(unittest.mock.ANY, db, "owner", "conversation")
        db.close.assert_called_once()

    def test_chat_pages_keep_100_user_messages_with_answers(self):
        def snapshot(identifier, role):
            item = Mock()
            item.id = identifier
            turn = int(identifier.split("-")[0])
            created = datetime(2026, 1, 1, tzinfo=UTC) + timedelta(seconds=turn, microseconds=1 if role == "assistant" else 0)
            item.get.side_effect = lambda key: {"role": role, "createdAt": created}.get(key)
            item.to_dict.return_value = {"role": role, "content": identifier}
            return item
        turns = [item for index in range(101, 0, -1) for item in
                 (snapshot(f"{index}-assistant", "assistant"), snapshot(str(index), "user"))]
        newest = message_page(turns[:201])
        self.assertEqual(len(newest["messages"]), 200)
        self.assertTrue(newest["hasOlder"])
        self.assertEqual(newest["oldestId"], "2")
        self.assertEqual(newest["messages"][0]["id"], "2")
        older = message_page(turns[200:])
        self.assertEqual([item["id"] for item in older["messages"]], ["1", "1-assistant"])
        self.assertFalse(older["hasOlder"])
        self.assertFalse(message_page(turns[2:])["hasOlder"])
        self.assertEqual(message_page(list(reversed(turns[:201]))), newest)

    @patch("service.chat.api.firestore.transactional", side_effect=lambda fn: fn)
    @patch("service.chat.api.store")
    def test_delete_removes_messages_before_parent(self, store, transactional):
        db = store.return_value
        ref = db.collection.return_value.document.return_value
        ref.get.return_value.to_dict.return_value = {"userId": "owner"}
        message = Mock()
        ref.collection.return_value.limit.return_value.stream.side_effect = [[message], []]
        result = delete_conversation("47884b6e-5520-4f6e-8237-bd31dfa2ca63", Mock(), "owner")
        self.assertEqual(result, {"deleted": True})
        db.transaction.return_value.update.assert_called_once_with(ref, {"deleting": True})
        db.batch.return_value.delete.assert_called_once_with(message.reference)
        db.batch.return_value.commit.assert_called_once()
        ref.delete.assert_called_once()
        db.close.assert_called_once()

    @patch("service.chat.api.firestore.transactional", side_effect=lambda fn: fn)
    @patch("service.chat.api.store")
    def test_delete_rejects_foreign_conversation(self, store, transactional):
        db = store.return_value
        ref = db.collection.return_value.document.return_value
        ref.get.return_value.to_dict.return_value = {"userId": "other"}
        with self.assertRaises(HTTPException) as caught:
            delete_conversation("47884b6e-5520-4f6e-8237-bd31dfa2ca63", Mock(), "owner")
        self.assertEqual(caught.exception.status_code, 404)
        ref.delete.assert_not_called()
        db.close.assert_called_once()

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
