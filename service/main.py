import asyncio
import hashlib
import logging
import os
from contextlib import asynccontextmanager, closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event, Thread
from uuid import uuid4

import boto3
from botocore.config import Config
from bson import ObjectId
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from pymongo import MongoClient
from redis import Redis, ResponseError

from .embeddings.factory import EmbeddingFactory
from .rag import index

STREAM = "rag:ingestion"
GROUP = "documents"
log = logging.getLogger("uvicorn.error")


def download(storage, file):
    result = storage.get_object(
        Bucket=os.environ["IDRIVE_BUCKET_NAME"], Key=file["objectKey"]
    )
    with closing(result["Body"]) as body:
        if result["ContentLength"] != file["sizeBytes"]:
            raise ValueError("Unexpected document size")
        return body.read()


def process(files, storage, model, file_id):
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
        {"$set": {"ingestionStatus": "processing", "claim": claim, "updatedAt": now}},
    )
    if not file:
        return
    try:
        data = download(storage, file)
        count = index(files.database, model, file, data, claim)
        outcome = {
            "sha256": hashlib.sha256(data).hexdigest(),
            "ingestionStatus": "completed",
            "generation": claim,
            "chunkCount": count,
        }
    except Exception:
        log.exception("Ingestion failed for %s", file_id)
        outcome = {"ingestionStatus": "failed"}
    result = files.update_one(
        {"_id": file["_id"], "claim": claim},
        {
            "$set": {**outcome, "updatedAt": datetime.now(UTC)},
            "$unset": {"claim": ""},
        },
    )
    if not result.matched_count or outcome["ingestionStatus"] == "failed":
        files.database.agent_vectors.delete_many({"generation": claim})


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
                files.database.agent_vectors.delete_many({"generation": file["claim"]})
            message_id = queue.xadd(STREAM, {"fileId": str(file["_id"])})
            files.update_one(
                {"_id": file["_id"], "ingestionStatus": "queued"},
                {"$set": {"messageId": message_id}},
            )


def consume(queue, files, storage, model, stop, leader):
    name = uuid4().hex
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
                    process(files, storage, model, fields.get("fileId"))
                    with queue.pipeline() as pipe:
                        pipe.xack(STREAM, GROUP, message_id)
                        pipe.xdel(STREAM, message_id)
                        pipe.execute()
        except Exception:
            log.exception("Ingestion consumer restarting")
            stop.wait(5)


@asynccontextmanager
async def lifespan(app):
    load_dotenv(Path(__file__).resolve().with_name(".env"))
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
    stop = Event()
    with (
        MongoClient(os.environ["MONGODB_URI"], serverSelectionTimeoutMS=5000) as mongo,
        Redis.from_url(
            os.getenv("REDIS_URL", "redis://127.0.0.1:6379"),
            decode_responses=True,
            socket_timeout=5,
        ) as queue,
    ):
        app.state.mongo = mongo
        app.state.queue = queue
        workers = [
            Thread(
                target=consume,
                args=(
                    queue,
                    mongo.rag_agent.agent_files,
                    storage,
                    model,
                    stop,
                    index == 0,
                ),
            )
            for index in range(3)
        ]
        for worker in workers:
            worker.start()
        try:
            yield
        finally:
            stop.set()
            for worker in workers:
                await asyncio.to_thread(worker.join)
            storage.close()


app = FastAPI(lifespan=lifespan)


@app.get("/health")
def health():
    try:
        app.state.queue.ping()
        app.state.mongo.admin.command("ping")
    except Exception as error:
        raise HTTPException(503, "Queue or database unavailable") from error
    return {"status": "ok"}
