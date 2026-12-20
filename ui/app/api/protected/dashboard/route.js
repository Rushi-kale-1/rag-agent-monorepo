import logger from "@/lib/logger";
import { connectDB } from "@/lib/db/mongoDbConnection";
import { fillUsageBuckets, usageWindow } from "@/lib/usageBuckets.mjs";

export async function GET(request) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await connectDB();
    const query = request.nextUrl.searchParams;
    const requestedPage = Number(query.get("usagePage") || 0);
    const usagePage = Number.isInteger(requestedPage) && requestedPage >= 0 && requestedPage <= 10000 ? requestedPage : 0;
    const interval = ["hour", "day", "week", "month"].includes(query.get("interval")) ? query.get("interval") : "day";
    const chartFormats = { hour: "%Y-%m-%d %H:00", day: "%Y-%m-%d", week: "%G-W%V", month: "%Y-%m" };
    const { start: chartStart, buckets } = usageWindow(interval);
    const [agents, models] = await Promise.all([
      db.collection("agents").find(
        { createdBy: userId },
        { projection: { name: 1, modelConfigId: 1 } }
      ).toArray(),
      db.collection("modelConfigurations").find(
        { createdBy: userId },
        { projection: { name: 1, provider: 1, model: 1 } }
      ).sort({ name: 1 }).toArray(),
    ]);

    const agentIds = agents.map((agent) => agent._id.toString());
    const files = db.collection("agent_files");
    const uploaded = { agentId: { $in: agentIds }, uploadStatus: "uploaded" };

    const [fileGroups, usageGroups, recentUsage, usageCount, usageChart] = await Promise.all([
      files.aggregate([
        { $match: uploaded },
        {
          $group: {
            _id: { agentId: "$agentId", status: "$ingestionStatus" },
            count: { $sum: 1 },
            chunks: { $sum: { $cond: [{ $eq: ["$ingestionStatus", "completed"] }, "$chunkCount", 0] } },
          },
        },
      ]).toArray(),
      db.collection("model_usage").aggregate([
        { $match: { userId } },
        { $group: {
          _id: { provider: "$provider", model: "$model" },
          requests: { $sum: 1 },
          reported: { $sum: { $cond: ["$usageAvailable", 1, 0] } },
          inputTokens: { $sum: "$inputTokens" },
          outputTokens: { $sum: "$outputTokens" },
          totalTokens: { $sum: "$totalTokens" },
        } },
        { $sort: { totalTokens: -1, "_id.provider": 1, "_id.model": 1 } },
      ]).toArray(),
      db.collection("model_usage").find({ userId }, {
        projection: { timestamp: 1, provider: 1, model: 1, stage: 1, completed: 1, usageAvailable: 1, inputTokens: 1, outputTokens: 1, totalTokens: 1 },
      }).sort({ timestamp: -1, _id: -1 }).skip(usagePage * 10).limit(10).toArray(),
      db.collection("model_usage").countDocuments({ userId }),
      db.collection("model_usage").aggregate([
        { $match: { userId, timestamp: { $gte: chartStart } } },
        { $group: {
          _id: { $dateToString: { format: chartFormats[interval], date: "$timestamp", timezone: "UTC" } },
          inputTokens: { $sum: "$inputTokens" }, outputTokens: { $sum: "$outputTokens" },
          reported: { $sum: { $cond: ["$usageAvailable", 1, 0] } }, requests: { $sum: 1 },
        } },
        { $sort: { _id: 1 } },
      ]).toArray(),
    ]);

    const agentsById = new Map(agents.map((agent) => [
      agent._id.toString(),
      { name: agent.name, uploaded: 0, indexed: 0 },
    ]));
    const modelAgentCounts = new Map();
    for (const agent of agents) {
      const id = agent.modelConfigId;
      modelAgentCounts.set(id, (modelAgentCounts.get(id) || 0) + 1);
    }

    const documents = { uploaded: 0, indexed: 0, processing: 0, queued: 0, failed: 0, pending: 0, chunks: 0 };
    for (const group of fileGroups) {
      const agent = agentsById.get(group._id.agentId);
      const status = group._id.status;
      const bucket = status === "completed" ? "indexed" :
        ["processing", "queued", "failed"].includes(status) ? status : "pending";

      documents.uploaded += group.count;
      documents[bucket] += group.count;
      documents.chunks += group.chunks;
      agent.uploaded += group.count;
      if (bucket === "indexed") agent.indexed += group.count;
    }

    return Response.json({
      agentCount: agents.length,
      agentsWithIndexedDocuments: [...agentsById.values()].filter((agent) => agent.indexed > 0).length,
      documents,
      agentCoverage: [...agentsById.entries()]
        .map(([id, agent]) => ({ id, ...agent }))
        .sort((a, b) => b.uploaded - a.uploaded || (a.name || "").localeCompare(b.name || ""))
        .slice(0, 5),
      models: models.map((model) => ({
        id: model._id.toString(),
        name: model.name,
        provider: model.provider,
        model: model.model,
        agentCount: modelAgentCounts.get(model._id.toString()) || 0,
      })),
      tokenUsage: {
        models: usageGroups.map((group) => ({ provider: group._id.provider, model: group._id.model,
          requests: group.requests, reported: group.reported, inputTokens: group.inputTokens,
          outputTokens: group.outputTokens, totalTokens: group.totalTokens })),
        recent: recentUsage.map((item) => ({ ...item, id: item._id, _id: undefined })),
        totalRequests: usageCount,
        chart: fillUsageBuckets(buckets, usageChart),
      },
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "GET /api/protected/dashboard error:");
    return Response.json({ message: "Unable to load the dashboard." }, { status: 500 });
  }
}
