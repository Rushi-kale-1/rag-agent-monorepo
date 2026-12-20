"""Authenticated Firestore chat API and resumable SSE snapshot stream."""
import asyncio
import json
import os
import time
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
from bson import ObjectId
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse
from google.cloud import firestore
from pydantic import BaseModel, Field

from .engine import AgentEngine, KnowledgeBaseTool, LLMTool
from ..logger import get_logger
from ..prompt import CHAT_TITLE_INSTRUCTIONS

router = APIRouter(prefix="/chat")
log = get_logger()
LEASE = timedelta(minutes=5)
CHAT_PAGE_USERS = 100


def now():
    return datetime.now(UTC)


def identity(request: Request):
    try:
        token = request.headers.get("Authorization", "").removeprefix("Bearer ")
        user_id = jwt.decode(token, os.environ["JWT_SECRET"], algorithms=["HS256"], options={"require": ["exp"]})["userId"]
        if not ObjectId.is_valid(user_id) or not request.app.state.mongo.rag_agent.users.find_one({"_id": ObjectId(user_id)}):
            raise ValueError("Unknown user")
        return user_id
    except (jwt.PyJWTError, KeyError, ValueError, TypeError):
        raise HTTPException(401, "Invalid session")


def store(request):
    try:
        return firestore.Client(project=os.getenv("GOOGLE_CLOUD_PROJECT") or None)
    except Exception as error:
        log.exception("Firestore initialization failed")
        raise HTTPException(503, "Firestore is not configured or unavailable") from error


def agent_for(request, user_id, agent_id):
    if not ObjectId.is_valid(agent_id):
        raise HTTPException(404, "Agent not found")
    agent = request.app.state.mongo.rag_agent.agents.find_one({"_id": ObjectId(agent_id), "createdBy": user_id})
    if not agent:
        raise HTTPException(404, "Agent not found")
    return agent


def model_for(request, user_id, agent):
    model_id = agent.get("modelConfigId")
    model = ObjectId.is_valid(model_id) and request.app.state.mongo.rag_agent.modelConfigurations.find_one({"_id": ObjectId(model_id), "createdBy": user_id})
    if not model:
        raise HTTPException(409, "Configure a model for this agent first")
    return model


def conversation(request, db, user_id, conversation_id):
    ref = db.collection("conversations").document(str(conversation_id))
    data = ref.get().to_dict()
    if not data or data["userId"] != user_id or data.get("deleting"):
        raise HTTPException(404, "Conversation not found")
    agent = agent_for(request, user_id, data["agentId"])
    return ref, data, agent


def document(snapshot):
    return {"id": snapshot.id, **snapshot.to_dict()}


def message_page(documents):
    """Take up to 100 complete turns, regardless of snapshot callback order."""
    documents = sorted(documents, key=lambda item: (item.get("createdAt"), item.id), reverse=True)
    selected = []
    users = 0
    for snapshot in documents:
        selected.append(snapshot)
        if snapshot.get("role") == "user":
            users += 1
            if users == CHAT_PAGE_USERS:
                break
    return {"messages": [document(item) for item in reversed(selected)],
            "hasOlder": len(documents) > len(selected),
            "oldestId": next((item.id for item in reversed(selected) if item.get("role") == "user"), None)}


def model_history(messages, context_messages):
    if type(context_messages) is not int or not 0 <= context_messages <= 40:
        context_messages = 40
    completed = [{"role": item["role"], "content": item["content"]} for item in messages
                 if item.get("status") == "completed" and item.get("role") in ("user", "assistant")]
    if not completed or completed[-1]["role"] != "user":
        raise RuntimeError("Current user message unavailable")
    return completed[-(context_messages + 1):]


class ConversationInput(BaseModel):
    agentId: str
    id: UUID


class MessageInput(BaseModel):
    id: UUID
    content: str = Field(min_length=1, max_length=12000)


class RenameInput(BaseModel):
    title: str = Field(min_length=1, max_length=80)


@router.get("/conversations")
def conversations(request: Request, user_id=Depends(identity)):
    db = store(request)
    try:
        allowed = {str(agent["_id"]) for agent in request.app.state.mongo.rag_agent.agents.find({"createdBy": user_id}, {"_id": 1})}
        records = db.collection("conversations").where(filter=firestore.FieldFilter("userId", "==", user_id)).stream()
        return sorted((document(record) for record in records if record.get("agentId") in allowed), key=lambda item: item["updatedAt"], reverse=True)
    finally:
        db.close()


@router.post("/conversations", status_code=201)
def create_conversation(body: ConversationInput, request: Request, user_id=Depends(identity)):
    agent = agent_for(request, user_id, body.agentId)
    model_for(request, user_id, agent)
    db = store(request)
    try:
        ref = db.collection("conversations").document(str(body.id))
        @firestore.transactional
        def create(tx):
            existing = ref.get(transaction=tx).to_dict()
            if existing:
                if existing.get("deleting"):
                    raise HTTPException(409, "Conversation deletion in progress")
                if existing["userId"] != user_id or existing["agentId"] != body.agentId:
                    raise HTTPException(409, "Conversation ID already in use")
                return existing
            data = {"userId": user_id, "agentId": body.agentId, "title": "New conversation", "createdAt": now(), "updatedAt": now(), "activeMessageId": None}
            tx.create(ref, data)
            return data
        return {"id": ref.id, **create(db.transaction())}
    finally:
        db.close()


def claim(db, ref, message_id, content=None, retry=False):
    messages = ref.collection("messages")
    user_ref, answer_ref = messages.document(message_id), messages.document(message_id + "-assistant")
    attempt = uuid4().hex
    @firestore.transactional
    def reserve(tx):
        current = ref.get(transaction=tx).to_dict()
        if not current or current.get("deleting"):
            raise HTTPException(404, "Conversation not found")
        user = user_ref.get(transaction=tx).to_dict()
        answer = answer_ref.get(transaction=tx).to_dict()
        active = current.get("activeMessageId")
        timestamp = now()
        if retry:
            if not user or not answer or active != answer_ref.id or answer["status"] == "completed":
                raise HTTPException(409, "Only the latest unfinished message can be retried")
            if answer["status"] == "streaming" and answer["updatedAt"] > timestamp - LEASE:
                raise HTTPException(409, "Response is still generating")
        elif user:
            if content != user["content"]:
                raise HTTPException(409, "Message ID already used")
            return None
        elif active:
            raise HTTPException(409, "Finish or retry the previous response first")
        else:
            tx.create(user_ref, {"role": "user", "content": content, "status": "completed", "createdAt": timestamp, "updatedAt": timestamp, "sources": []})
        tx.set(answer_ref, {"role": "assistant", "content": "", "status": "streaming", "sources": [], "attempt": attempt,
                            "createdAt": answer["createdAt"] if answer else timestamp + timedelta(microseconds=1), "updatedAt": timestamp})
        change = {"activeMessageId": answer_ref.id, "updatedAt": timestamp}
        if current["title"] == "New conversation" and current.get("titleSource") != "user" and not retry:
            change["title"] = content[:80]
        tx.update(ref, change)
        return attempt
    return answer_ref.id, reserve(db.transaction())


def generate_chat_title(db, ref, answer_id, llm):
    """Attempt a title once, after the second assistant response completes."""
    snapshots = list(ref.collection("messages").order_by("createdAt").limit(4).stream())
    if len(snapshots) != 4 or snapshots[-1].id != answer_id:
        return
    messages = [item.to_dict() for item in snapshots]
    if [item.get("role") for item in messages] != ["user", "assistant", "user", "assistant"] or any(item.get("status") != "completed" for item in messages):
        return

    @firestore.transactional
    def reserve(tx):
        current = ref.get(transaction=tx).to_dict()
        if not current or current.get("deleting") or current.get("titleSource") == "user" or current.get("titleAutoAttempted"):
            return False
        tx.update(ref, {"titleAutoAttempted": True})
        return True
    if not reserve(db.transaction()):
        return
    transcript = "\n".join(f'{item["role"]}: {item["content"][:800]}' for item in messages)
    prompt = [{"role": "system", "content": CHAT_TITLE_INSTRUCTIONS},
              {"role": "user", "content": transcript}]
    title = " ".join("".join(llm.execute(prompt, stream=False, timeout=(10, 20))).split()).strip('"\'`')[:80].strip()
    if not title:
        return

    @firestore.transactional
    def save(tx):
        current = ref.get(transaction=tx).to_dict()
        if current and not current.get("deleting") and current.get("titleSource") != "user":
            tx.update(ref, {"title": title, "titleSource": "auto"})
    save(db.transaction())


def generate(request, user_id, conversation_id, answer_id, attempt):
    log.info("Chat generation started conversation_id=%s message_id=%s", conversation_id, answer_id)
    db = store(request)
    ref = db.collection("conversations").document(conversation_id)
    answer = ref.collection("messages").document(answer_id)
    content, sources = "", []
    def persist(status="streaming"):
        @firestore.transactional
        def update(tx):
            parent = ref.get(transaction=tx).to_dict()
            current = answer.get(transaction=tx).to_dict()
            if not parent or parent.get("deleting") or not current or current["attempt"] != attempt:
                return False
            tx.update(answer, {"content": content, "sources": sources, "status": status, "updatedAt": now()})
            if status == "completed":
                tx.update(ref, {"activeMessageId": None, "updatedAt": now()})
            return True
        saved = update(db.transaction())
        if saved:
            log.info("Chat Firestore response saved conversation_id=%s message_id=%s status=%s chars=%s sources=%s",
                     conversation_id, answer_id, status, len(content), len(sources))
        else:
            log.info("Chat generation superseded conversation_id=%s message_id=%s", conversation_id, answer_id)
        return saved
    try:
        _, _, agent = conversation(request, db, user_id, conversation_id)
        model = model_for(request, user_id, agent)
        query = ref.collection("messages").order_by("createdAt", direction=firestore.Query.DESCENDING).limit(42)
        history = model_history([snapshot.to_dict() for snapshot in reversed(list(query.stream()))], agent.get("contextMessages", 40))
        def record_usage(stage, usage, completed):
            request.app.state.mongo.rag_agent.model_usage.update_one(
                {"_id": f"{attempt}:{stage}"},
                {"$setOnInsert": {"userId": user_id, "agentId": str(agent["_id"]),
                                  "conversationId": conversation_id, "messageId": answer_id,
                                  "provider": model.get("provider"), "model": model.get("model"),
                                  "stage": stage, "timestamp": now(), "completed": completed,
                                  "usageAvailable": usage is not None, **(usage or {})}},
                upsert=True,
            )
        engine = AgentEngine(LLMTool(model, on_usage=record_usage), KnowledgeBaseTool(request.app.state.mongo.rag_agent, request.app.state.embedding, request.app.state.vector_store), trace_id=answer_id)
        def on_sources(items):
            sources.extend(items)
            if not persist():
                raise RuntimeError("Response superseded")
        last_write = time.monotonic()
        for delta in engine.run(user_id, agent, history, on_sources):
            content += delta
            if len(content.encode()) > 500_000:
                raise RuntimeError("Response exceeds storage limit")
            if time.monotonic() - last_write >= 0.3:
                if not persist():
                    return
                last_write = time.monotonic()
        if not persist("completed"):
            return
        log.info("Chat generation completed conversation_id=%s message_id=%s sources=%s", conversation_id, answer_id, len(sources))
        try:
            title_llm = LLMTool(model, on_usage=lambda _stage, usage, completed: record_usage("title", usage, completed))
            generate_chat_title(db, ref, answer_id, title_llm)
        except Exception:
            log.exception("Chat title generation failed conversation_id=%s", conversation_id)
    except Exception:
        log.exception("Chat generation failed conversation_id=%s message_id=%s", conversation_id, answer_id)
        persist("failed")
    finally:
        db.close()


@router.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: UUID, body: RenameInput, request: Request, user_id=Depends(identity)):
    title = body.title.strip()
    if not title:
        raise HTTPException(422, "Title cannot be blank")
    db = store(request)
    try:
        ref, _, _ = conversation(request, db, user_id, conversation_id)
        @firestore.transactional
        def rename(tx):
            current = ref.get(transaction=tx).to_dict()
            if not current or current.get("deleting") or current.get("userId") != user_id:
                raise HTTPException(404, "Conversation not found")
            tx.update(ref, {"title": title, "titleSource": "user"})
        rename(db.transaction())
        return {"title": title}
    finally:
        db.close()


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: UUID, request: Request, user_id=Depends(identity)):
    db = store(request)
    try:
        ref = db.collection("conversations").document(str(conversation_id))
        @firestore.transactional
        def mark_deleting(tx):
            data = ref.get(transaction=tx).to_dict()
            if not data or data.get("userId") != user_id:
                raise HTTPException(404, "Conversation not found")
            tx.update(ref, {"deleting": True})
        mark_deleting(db.transaction())
        # Firestore does not delete subcollections with their parent.
        while True:
            messages = list(ref.collection("messages").limit(400).stream())
            if not messages:
                break
            batch = db.batch()
            for message in messages:
                batch.delete(message.reference)
            batch.commit()
        ref.delete()
        log.info("Chat conversation deleted conversation_id=%s", ref.id)
        return {"deleted": True}
    finally:
        db.close()


@router.post("/conversations/{conversation_id}/messages", status_code=202)
def send(conversation_id: UUID, body: MessageInput, request: Request, tasks: BackgroundTasks, user_id=Depends(identity)):
    if not body.content.strip():
        raise HTTPException(422, "Message cannot be blank")
    db = store(request)
    try:
        ref, _, agent = conversation(request, db, user_id, conversation_id)
        model_for(request, user_id, agent)
        answer_id, attempt = claim(db, ref, str(body.id), body.content.strip())
        log.info("Chat turn reserved conversation_id=%s message_id=%s generation_started=%s", ref.id, answer_id, bool(attempt))
        if attempt:
            tasks.add_task(generate, request, user_id, ref.id, answer_id, attempt)
        return {"id": answer_id}
    finally:
        db.close()


@router.get("/conversations/{conversation_id}/messages")
def get_messages(conversation_id: UUID, request: Request, before: UUID, user_id=Depends(identity)):
    db = store(request)
    try:
        ref, _, _ = conversation(request, db, user_id, conversation_id)
        cursor = ref.collection("messages").document(str(before)).get()
        if not cursor.exists or cursor.get("role") != "user":
            raise HTTPException(404, "Message cursor not found")
        query = ref.collection("messages").order_by("createdAt", direction=firestore.Query.DESCENDING)
        return message_page(list(query.start_after(cursor).limit(CHAT_PAGE_USERS * 2 + 1).stream()))
    finally:
        db.close()


@router.post("/conversations/{conversation_id}/messages/{message_id}/retry", status_code=202)
def retry(conversation_id: UUID, message_id: UUID, request: Request, tasks: BackgroundTasks, user_id=Depends(identity)):
    db = store(request)
    try:
        ref, _, agent = conversation(request, db, user_id, conversation_id)
        model_for(request, user_id, agent)
        answer_id, attempt = claim(db, ref, str(message_id), retry=True)
        log.info("Chat turn retried conversation_id=%s message_id=%s", ref.id, answer_id)
        tasks.add_task(generate, request, user_id, ref.id, answer_id, attempt)
        return {"id": answer_id}
    finally:
        db.close()


@router.get("/conversations/{conversation_id}/events")
async def events(conversation_id: UUID, request: Request, user_id=Depends(identity)):
    db = store(request)
    try:
        ref, _, _ = await asyncio.to_thread(conversation, request, db, user_id, conversation_id)
    except Exception:
        await asyncio.to_thread(db.close)
        raise
    loop = asyncio.get_running_loop()
    updates = asyncio.Queue(maxsize=1)
    def enqueue(data):
        if updates.full():
            previous = updates.get_nowait()
            previous.update(data)
            data = previous
        updates.put_nowait(data)
    def snapshot(documents, changes, read_time):
        loop.call_soon_threadsafe(enqueue, message_page(documents))
    def conversation_snapshot(documents, changes, read_time):
        if documents and documents[0].exists:
            title = documents[0].to_dict().get("title")
            if isinstance(title, str):
                loop.call_soon_threadsafe(enqueue, {"title": title})
    async def stream():
        watch = None
        title_watch = None
        try:
            watch = ref.collection("messages").order_by("createdAt", direction=firestore.Query.DESCENDING).limit(CHAT_PAGE_USERS * 2 + 1).on_snapshot(snapshot)
            title_watch = ref.on_snapshot(conversation_snapshot)
            log.info("Chat snapshot stream connected conversation_id=%s", ref.id)
            deadline = time.monotonic() + 60
            while time.monotonic() < deadline and not await request.is_disconnected():
                try:
                    data = await asyncio.wait_for(updates.get(), timeout=10)
                    if "messages" in data:
                        log.info("Chat snapshot sent conversation_id=%s messages=%s", ref.id, len(data["messages"]))
                    yield "data: " + json.dumps(jsonable_encoder(data)) + "\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
                await asyncio.to_thread(conversation, request, db, user_id, conversation_id)
        finally:
            def close_watch():
                try:
                    try:
                        if watch:
                            watch.unsubscribe()
                    finally:
                        if title_watch:
                            title_watch.unsubscribe()
                    log.info("Chat snapshot stream disconnected conversation_id=%s", ref.id)
                finally:
                    db.close()
            # Firestore shutdown can block on its watch thread. Keep it off the
            # event loop, and let it finish even if the browser disconnects.
            await asyncio.shield(asyncio.to_thread(close_watch))
    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no"})
