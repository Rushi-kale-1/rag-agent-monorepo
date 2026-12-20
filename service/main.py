import asyncio
import hashlib
import os
import time
from contextlib import asynccontextmanager, closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event, Thread
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from bson import ObjectId
from dotenv import dotenv_values, load_dotenv
from fastapi import FastAPI, HTTPException
from pymongo import MongoClient
from redis import Redis, ResponseError

from .chat.api import router as chat_router
from .models.api import router as models_router
from .embeddings.factory import EmbeddingFactory
from .rag import index
from .parsers.factory import TextParsingFactory
from .vector_stores.factory import VectorStoreFactory
from .logger import ServiceLogger, get_logger

STREAM = "rag:ingestion"
GROUP = "documents"
DELETION_STREAM = "rag:deletions"
DELETION_GROUP = "document-deletions"
log = get_logger()


def download(storage, file):
    result = storage.get_object(
        Bucket=os.environ["IDRIVE_BUCKET_NAME"], Key=file["objectKey"]
    )
    with closing(result["Body"]) as body:
        if result["ContentLength"] != file["sizeBytes"]:
            raise ValueError("Unexpected document size")
        return body.read()


def refresh_claim(files, file_id, claim, stop):
    while not stop.wait(30):
        try:
            result = files.update_one(
                {"_id": file_id, "claim": claim, "uploadStatus": "uploaded"},
                {"$set": {"updatedAt": datetime.now(UTC)}},
            )
            if not result.matched_count:
                return
        except Exception:
            log.exception("Unable to renew ingestion claim")


def schedule_generation_cleanup(files, generation):
    files.database.vector_cleanup.update_one(
        {"_id": f"generation:{generation}"},
        {"$setOnInsert": {"generation": generation, "createdAt": datetime.now(UTC)}},
        upsert=True,
    )


def process(files, storage, model, file_id, parser, vector_store):
    if not ObjectId.is_valid(file_id):
        log.warning("Discarding invalid file ID")
        return
    now = datetime.now(UTC)
    claim = uuid4().hex
    file = files.find_one_and_update(
        {
            "_id": ObjectId(file_id),
            "uploadStatus": "uploaded",
            "$or": [
                {"ingestionStatus": "queued"},
                {
                    "ingestionStatus": "processing",
                    "updatedAt": {"$lt": now - timedelta(minutes=10)},
                },
            ],
        },
        {"$set": {"ingestionStatus": "processing", "claim": claim, "updatedAt": now, "vectorStore": vector_store.provider}},
    )
    if not file:
        log.info("Ingestion skipped file_id=%s reason=not_claimable", file_id)
        return
    log.info("Ingestion claimed file_id=%s", file_id)
    if file.get("claim"):
        schedule_generation_cleanup(files, file["claim"])
    heartbeat_stop = Event()
    heartbeat = Thread(target=refresh_claim, args=(files, file["_id"], claim, heartbeat_stop))
    heartbeat.start()
    try:
        data = download(storage, file)
        log.info("Document downloaded file_id=%s bytes=%s", file_id, len(data))
        count = index(files.database, model, file, data, claim, parser, vector_store)
        outcome = {
            "sha256": hashlib.sha256(data).hexdigest(),
            "ingestionStatus": "completed",
            "generation": claim,
            "chunkCount": count,
            "vectorStore": vector_store.provider,
        }
    except Exception:
        log.exception("Ingestion failed for %s", file_id)
        outcome = {"ingestionStatus": "failed"}
    finally:
        heartbeat_stop.set()
        heartbeat.join()
    result = files.update_one(
        {"_id": file["_id"], "claim": claim, "uploadStatus": "uploaded"},
        {
            "$set": {**outcome, "updatedAt": datetime.now(UTC)},
            "$unset": {"claim": ""},
        },
    )
    if not result.matched_count or outcome["ingestionStatus"] == "failed":
        schedule_generation_cleanup(files, claim)
        files.update_one(
            {"_id": file["_id"], "claim": claim, "uploadStatus": "deleting"},
            {"$unset": {"claim": ""}},
        )
    elif outcome["ingestionStatus"] == "completed":
        log.info("Ingestion completed file_id=%s chunks=%s", file_id, count)


def recover(queue, files):
    # MongoDB retains work if publication fails or a worker dies mid-download.
    now = datetime.now(UTC)
    stale = {
        "uploadStatus": "uploaded",
        "$or": [
            {
                "ingestionStatus": "queued",
                "updatedAt": {"$lt": now - timedelta(minutes=1)},
            },
            {
                "ingestionStatus": "processing",
                "updatedAt": {"$lt": now - timedelta(minutes=10)},
            },
        ],
    }
    for file in (
        files.find(stale, {"updatedAt": 1, "claim": 1, "messageId": 1})
        .sort("updatedAt", 1)
        .limit(100)
    ):
        message_id = file.get("messageId")
        if (
            not file.get("claim")
            and message_id
            and queue.xrange(STREAM, message_id, message_id)
        ):
            files.update_one(file, {"$set": {"updatedAt": now}})
            continue
        result = files.update_one(
            file,
            {
                "$set": {"ingestionStatus": "queued", "updatedAt": now},
                "$unset": {"claim": ""},
            },
        )
        if result.modified_count:
            if file.get("claim"):
                schedule_generation_cleanup(files, file["claim"])
            message_id = queue.xadd(STREAM, {"fileId": str(file["_id"])})
            log.info("Ingestion recovery republished file_id=%s", file["_id"])
            assigned = files.update_one(
                {"_id": file["_id"], "uploadStatus": "uploaded", "ingestionStatus": "queued"},
                {"$set": {"messageId": message_id}},
            )
            if not assigned.matched_count:
                current = files.find_one({"_id": file["_id"]})
                if not current or current.get("uploadStatus") == "deleting":
                    remove_queue_message(queue, message_id)


def remove_queue_message(queue, message_id):
    with queue.pipeline() as pipe:
        pipe.xack(STREAM, GROUP, message_id)
        pipe.xdel(STREAM, message_id)
        pipe.execute()


def remove_file_messages(queue, file_id):
    start = "-"
    while True:
        messages = queue.xrange(STREAM, min=start, count=100)
        if not messages:
            break
        for message_id, fields in messages:
            if fields.get("fileId") == file_id:
                remove_queue_message(queue, message_id)
        start = f"({messages[-1][0]}"


def delete_documents(queue, files, storage, vector_store, model=None, file_id=None):
    now = datetime.now(UTC)
    eligible = {
        "uploadStatus": "deleting",
        "$or": [
            {"nextDeletionAttemptAt": {"$exists": False}},
            {"nextDeletionAttemptAt": {"$lte": now}},
        ],
    }
    if file_id is not None:
        if not ObjectId.is_valid(file_id):
            return
        eligible["_id"] = ObjectId(file_id)
    for file in files.find(eligible).sort("deletionRequestedAt", 1).limit(100):
        try:
            file_id = str(file["_id"])
            log.info("Deletion started file_id=%s", file_id)
            if file.get("messageId"):
                remove_queue_message(queue, file["messageId"])
            remove_file_messages(queue, file_id)

            # Wait for a live ingestion worker to finish or surrender its lease.
            claim = file.get("claim")
            if claim:
                if file["updatedAt"].replace(tzinfo=UTC) > now - timedelta(minutes=10):
                    log.info("Deletion deferred file_id=%s reason=active_ingestion", file_id)
                    files.update_one({"_id": file["_id"]}, {"$set": {"nextDeletionAttemptAt": now + timedelta(seconds=15)}})
                    continue
                result = files.update_one(
                    {"_id": file["_id"], "uploadStatus": "deleting", "claim": claim},
                    {"$unset": {"claim": ""}},
                )
                if not result.matched_count:
                    continue

            not_before = file.get("deletionNotBefore")
            if not_before and not_before.replace(tzinfo=UTC) > now:
                log.info("Deletion deferred file_id=%s reason=active_upload", file_id)
                files.update_one({"_id": file["_id"]}, {"$set": {"nextDeletionAttemptAt": not_before}})
                continue

            owner = file["deletionUserId"]
            bucket = os.environ["IDRIVE_BUCKET_NAME"]
            if file.get("multipartUploadId"):
                try:
                    storage.abort_multipart_upload(Bucket=bucket, Key=file["objectKey"], UploadId=file["multipartUploadId"])
                except ClientError as error:
                    if error.response.get("Error", {}).get("Code") != "NoSuchUpload":
                        raise
            storage.delete_object(Bucket=bucket, Key=file["objectKey"])
            if file.get("vectorStore") == "qdrant" and vector_store.provider == "mongo":
                qdrant_store = VectorStoreFactory.create(files.database, model, "qdrant")
                try:
                    qdrant_store.delete_file(owner, file["agentId"], file_id)
                finally:
                    qdrant_store.close()
            else:
                vector_store.delete_file(owner, file["agentId"], file_id)
            files.database.agent_vectors.delete_many({
                "metadata.userId": owner, "metadata.agentId": file["agentId"], "metadata.fileId": file_id,
            })
            # Catch messages published by a concurrent upload completion before deleting metadata.
            remove_file_messages(queue, file_id)
            files.delete_one({"_id": file["_id"], "uploadStatus": "deleting"})
            log.info("Deletion completed file_id=%s", file_id)
        except Exception:
            log.exception("Document deletion will be retried file_id=%s", file_id)
            files.update_one({"_id": file["_id"]}, {"$set": {"nextDeletionAttemptAt": now + timedelta(seconds=30)}})


def cleanup_vectors(files, vector_store):
    jobs = files.database.vector_cleanup
    for job in jobs.find().sort("createdAt", 1).limit(100):
        try:
            if "generation" in job:
                vector_store.delete_generation(job["generation"])
                files.database.agent_vectors.delete_many({"generation": job["generation"]})
            else:
                # The UI creates this job before removing the file record.
                if files.find_one({"_id": ObjectId(job["fileId"])}):
                    continue
                vector_store.delete_file(job["userId"], job["agentId"], job["fileId"])
                files.database.agent_vectors.delete_many({
                    "metadata.userId": job["userId"],
                    "metadata.agentId": job["agentId"],
                    "metadata.fileId": job["fileId"],
                })
            jobs.delete_one({"_id": job["_id"]})
            log.info("Vector cleanup completed")
        except Exception:
            log.exception("Vector cleanup will be retried")


def consume_deletions(queue, files, storage, vector_store, model, stop):
    name = uuid4().hex
    log.info("Deletion worker started consumer=%s", name)
    while not stop.is_set():
        try:
            try:
                queue.xgroup_create(DELETION_STREAM, DELETION_GROUP, id="0", mkstream=True)
            except ResponseError as error:
                if "BUSYGROUP" not in str(error):
                    raise
            next_recovery = datetime.min.replace(tzinfo=UTC)
            cursor = "0-0"
            while not stop.is_set():
                now = datetime.now(UTC)
                messages = []
                if now >= next_recovery:
                    # Re-publish eligible records after dispatch failures, restarts, or retries.
                    for file in files.find({
                        "uploadStatus": "deleting",
                        "$and": [
                            {"$or": [{"nextDeletionAttemptAt": {"$exists": False}}, {"nextDeletionAttemptAt": {"$lte": now}}]},
                            {"$or": [{"nextDeletionDispatchAt": {"$exists": False}}, {"nextDeletionDispatchAt": {"$lte": now}}]},
                        ],
                    }).sort("deletionRequestedAt", 1).limit(100):
                        queue.xadd(DELETION_STREAM, {"fileId": str(file["_id"])})
                        log.info("Deletion recovery republished file_id=%s", file["_id"])
                        files.update_one({"_id": file["_id"], "uploadStatus": "deleting"},
                                         {"$set": {"nextDeletionDispatchAt": now + timedelta(minutes=2)}})
                    cursor, messages, *_ = queue.xautoclaim(
                        DELETION_STREAM, DELETION_GROUP, name, min_idle_time=660000,
                        start_id=cursor, count=1,
                    )
                    if not messages and cursor == "0-0":
                        next_recovery = now + timedelta(seconds=30)
                if not messages:
                    entries = queue.xreadgroup(DELETION_GROUP, name, {DELETION_STREAM: ">"}, count=1, block=1000)
                    messages = entries[0][1] if entries else []
                for message_id, fields in messages:
                    received_id = fields.get("fileId", "")
                    log.info("Deletion worker received message_id=%s file_id=%s", message_id,
                             received_id if ObjectId.is_valid(received_id) else "invalid")
                    delete_documents(queue, files, storage, vector_store, model, fields.get("fileId", ""))
                    with queue.pipeline() as pipe:
                        pipe.xack(DELETION_STREAM, DELETION_GROUP, message_id)
                        pipe.xdel(DELETION_STREAM, message_id)
                        pipe.execute()
        except Exception:
            log.exception("Deletion consumer restarting")
        stop.wait(5)


def maintain_vectors(files, vector_store, stop):
    log.info("Vector cleanup worker started")
    while not stop.is_set():
        try:
            cleanup_vectors(files, vector_store)
        except Exception:
            log.exception("Vector maintenance will be retried")
        stop.wait(5)


def consume(queue, files, storage, model, stop, leader, parser, vector_store):
    name = uuid4().hex
    log.info("Ingestion worker started consumer=%s recovery=%s", name, leader)
    while not stop.is_set():
        try:
            try:
                queue.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
            except ResponseError as error:
                if "BUSYGROUP" not in str(error):
                    raise
            next_check = datetime.min.replace(tzinfo=UTC)
            cursor = "0-0"
            while not stop.is_set():
                now = datetime.now(UTC)
                messages = []
                if leader and now >= next_check:
                    recover(queue, files)
                    cursor, messages, *_ = queue.xautoclaim(
                        STREAM,
                        GROUP,
                        name,
                        min_idle_time=660000,
                        start_id=cursor,
                        count=1,
                    )
                    if not messages and cursor == "0-0":
                        next_check = now + timedelta(seconds=30)
                if not messages:
                    entries = queue.xreadgroup(
                        GROUP, name, {STREAM: ">"}, count=1, block=1000
                    )
                    messages = entries[0][1] if entries else []
                for message_id, fields in messages:
                    received_id = fields.get("fileId", "")
                    log.info("Ingestion worker received message_id=%s file_id=%s", message_id,
                             received_id if ObjectId.is_valid(received_id) else "invalid")
                    process(files, storage, model, fields.get("fileId"), parser, vector_store)
                    with queue.pipeline() as pipe:
                        pipe.xack(STREAM, GROUP, message_id)
                        pipe.xdel(STREAM, message_id)
                        pipe.execute()
        except Exception:
            log.exception("Ingestion consumer restarting")
            stop.wait(5)


@asynccontextmanager
async def _lifespan(app):
    load_dotenv(Path(__file__).resolve().with_name(".env"))
    # Local development shares the existing management UI session and model key.
    ui_settings = dotenv_values(Path(__file__).resolve().parents[1] / "ui" / ".env")
    for name in ("JWT_SECRET", "MODEL_ENCRYPTION_KEY"):
        if ui_settings.get(name) and not os.getenv(name):
            os.environ[name] = ui_settings[name]
    storage = boto3.client(
        "s3",
        endpoint_url=os.environ["IDRIVE_ENDPOINT"],
        region_name=os.environ["IDRIVE_REGION_CODE"],
        aws_access_key_id=os.environ["IDRIVE_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["IDRIVE_SECRET_ACCESS_KEY"],
        config=Config(
            s3={"addressing_style": "path"}, read_timeout=30, connect_timeout=5
        ),
    )
    if not os.getenv("IDRIVE_BUCKET_NAME"):
        raise RuntimeError("Missing IDRIVE_BUCKET_NAME")
    model = await asyncio.to_thread(EmbeddingFactory.create)
    parser = TextParsingFactory.create()
    stop = Event()
    with (
        MongoClient(os.environ["MONGODB_URI"], serverSelectionTimeoutMS=5000) as mongo,
        Redis.from_url(
            os.getenv("REDIS_URL", "redis://127.0.0.1:6379"),
            decode_responses=True,
            socket_timeout=5,
        ) as queue,
    ):
        vector_store = await asyncio.to_thread(VectorStoreFactory.create, mongo.rag_agent, model)
        log.info("Service dependencies initialized vector_store=%s", vector_store.provider)
        app.state.vector_store = vector_store
        app.state.embedding = model
        app.state.mongo = mongo
        app.state.queue = queue
        workers = [
            Thread(
                name=f"ingestion-{index + 1}",
                target=consume,
                args=(
                    queue,
                    mongo.rag_agent.agent_files,
                    storage,
                    model,
                    stop,
                    index == 0,
                    parser,
                    vector_store,
                ),
            )
            for index in range(3)
        ]
        workers.append(Thread(
            name="deletion-worker",
            target=consume_deletions,
            args=(queue, mongo.rag_agent.agent_files, storage, vector_store, model, stop),
        ))
        workers.append(Thread(
            name="vector-cleanup-worker",
            target=maintain_vectors,
            args=(mongo.rag_agent.agent_files, vector_store, stop),
        ))
        for worker in workers:
            worker.start()
        try:
            yield
        finally:
            log.info("Stopping service workers")
            stop.set()
            for worker in workers:
                await asyncio.to_thread(worker.join)
                log.info("Worker stopped name=%s", worker.name)
            storage.close()
            vector_store.close()


@asynccontextmanager
async def lifespan(app):
    manager = ServiceLogger()
    manager.start()
    log.info("Service starting")
    try:
        async with _lifespan(app):
            log.info("Service ready")
            yield
    except Exception:
        log.exception("Service failed")
        raise
    finally:
        log.info("Service stopped; removing session log")
        manager.stop()


app = FastAPI(lifespan=lifespan)
app.include_router(chat_router)
app.include_router(models_router)


@app.middleware("http")
async def log_request(request, call_next):
    started = time.monotonic()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        route = request.scope.get("route")
        log.info("HTTP method=%s route=%s status=%s duration_ms=%d", request.method,
                 getattr(route, "path", "unmatched"), status, (time.monotonic() - started) * 1000)


@app.get("/health")
def health():
    try:
        app.state.queue.ping()
        app.state.mongo.admin.command("ping")
        app.state.vector_store.health()
    except Exception as error:
        raise HTTPException(503, "Queue, database, or vector store unavailable") from error
    return {"status": "ok"}
