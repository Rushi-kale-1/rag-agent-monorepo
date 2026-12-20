import logger from "@/lib/logger";
import { DEFAULT_RAG_CONFIG, validateRagConfig } from "@/lib/agents/ragConfig";
import { modelId, modelsCollection } from "@/lib/models/config";
import { agentDas } from "@/lib/db/collectionDas/agentDas";

function serializeAgent(agent) {
  return {
    ...agent,
    _id: agent._id.toString(),
  };
}

export async function GET(request) {
  try {
    if (!request.headers.get("x-user-id")) {
      return Response.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const userId = request.headers.get("x-user-id");
    const agents = await agentDas.getAgents({ createdBy: userId });
    const models = await (await modelsCollection()).find({ createdBy: userId }).toArray();
    const names = new Map(models.map((model) => [model._id.toString(), model.name]));

    return Response.json({
      success: true,
      agents: agents.map((agent) => serializeAgent({ ...agent, model: names.get(agent.modelConfigId) || agent.model })),
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "GET /api/protected/agents error:");

    return Response.json(
      { success: false, message: "Unable to load agents." },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const userId = request.headers.get("x-user-id");

    if (!userId) {
      return Response.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { name, description, modelConfigId, ragConfig = DEFAULT_RAG_CONFIG } = await request.json();
    const ragError = validateRagConfig(ragConfig);
    if (ragError) return Response.json({ success: false, message: ragError }, { status: 400 });

    if (typeof name !== "string" || !name.trim() || typeof description !== "string" || !description.trim()) {
      return Response.json(
        { success: false, message: "Name and description are required." },
        { status: 400 }
      );
    }

    let configuration = null;
    if (modelConfigId != null && modelConfigId !== "") {
      const id = typeof modelConfigId === "string" && modelId(modelConfigId);
      configuration = id && await (await modelsCollection()).findOne({ _id: id, createdBy: userId });
      if (!configuration) return Response.json({ success: false, message: "Select a valid model configuration." }, { status: 400 });
    }

    const agent = {
      name: name.trim(),
      description: description.trim(),
      model: configuration?.name ?? null,
      modelConfigId: configuration?._id.toString() ?? null,
      ragConfig: { chunkingStrategy: ragConfig.chunkingStrategy, searchMode: ragConfig.searchMode, topK: ragConfig.topK },
      status: configuration ? "active" : "draft",
      createdAt: new Date(),
      createdBy: userId,
    };

    const result = await agentDas.createAgent(agent);

    return Response.json(
      {
        success: true,
        agent: serializeAgent({ ...agent, _id: result.insertedId }),
      },
      { status: 201 }
    );
  } catch (error) {
    logger.error({ errorType: error?.name }, "POST /api/protected/agents error:");

    return Response.json(
      { success: false, message: "Unable to create agent." },
      { status: 500 }
    );
  }
}
