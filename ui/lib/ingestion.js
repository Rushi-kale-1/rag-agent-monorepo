import logger from "@/lib/logger";
import Redis from "ioredis";

let redis;
const STREAM = "rag:ingestion";
const GROUP = "documents";
const DELETION_STREAM = "rag:deletions";

function getRedis() {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: 1,
      commandTimeout: 3000,
      connectTimeout: 3000,
      retryStrategy: () => null,
    });
    redis.on("error", (error) => logger.error({ errorType: error?.name }, "Redis connection"));
    redis.on("end", () => { redis = undefined; });
  }
  return redis;
}

export async function enqueueFile(fileId) {
  return getRedis().xadd(STREAM, "*", "fileId", fileId.toString());
}

export async function enqueueDeletion(fileId) {
  return getRedis().xadd(DELETION_STREAM, "*", "fileId", fileId.toString());
}

export async function removeIngestionMessage(messageId) {
  const connection = getRedis();
  await connection.xdel(STREAM, messageId);
  try {
    await connection.xack(STREAM, GROUP, messageId);
  } catch (error) {
    if (!error.message.includes("NOGROUP")) throw error;
  }
}
