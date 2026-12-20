import { connectDB } from "@/lib/db/mongoDbConnection";

export async function GET(request) {
  const userId = request.headers.get("x-user-id");
  if (!userId) {
    return Response.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const db = await connectDB();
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

    const [fileGroups, recentFiles] = await Promise.all([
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
      files.find(uploaded, {
        projection: { agentId: 1, originalFilename: 1, ingestionStatus: 1, updatedAt: 1, createdAt: 1 },
      }).sort({ updatedAt: -1, _id: -1 }).limit(5).toArray(),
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
      recentDocuments: recentFiles.map((file) => ({
        id: file._id.toString(),
        name: file.originalFilename,
        agentName: agentsById.get(file.agentId).name,
        status: file.ingestionStatus,
        updatedAt: file.updatedAt || file.createdAt,
      })),
    });
  } catch (error) {
    console.error("GET /api/protected/dashboard error:", error);
    return Response.json({ message: "Unable to load the dashboard." }, { status: 500 });
  }
}
