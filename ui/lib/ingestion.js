import Redis from "ioredis";

let redis;

export async function enqueueFile(fileId) {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: 1,
      commandTimeout: 3000,
      connectTimeout: 3000,
      retryStrategy: () => null,
    });
    redis.on("error", (error) => console.error("Redis connection", error.message));
    redis.on("end", () => { redis = undefined; });
  }
  return redis.xadd("rag:ingestion", "*", "fileId", fileId.toString());
}
