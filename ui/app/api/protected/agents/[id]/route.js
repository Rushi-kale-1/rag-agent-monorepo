import { modelId, modelsCollection } from "@/lib/models/config";
import { validateRagConfig } from "@/lib/agents/ragConfig";
import { getOwnedAgent, serializeAgent } from "@/lib/agents/agentAccess";
import { agentDas } from "@/lib/db/collectionDas/agentDas";

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const access = await getOwnedAgent(request, id);
    if (access.error) return Response.json({ success: false, message: access.error }, { status: access.status });
    const agent = access.agent;
    const configurationId = agent.modelConfigId && modelId(agent.modelConfigId);
    const configuration = configurationId && await (await modelsCollection()).findOne({ _id: configurationId, createdBy: access.userId });
    return Response.json({ success: true, agent: serializeAgent({ ...agent, model: configuration?.name ?? agent.model }) });
  } catch (error) {
    console.error("GET /api/protected/agents/[id] error:", error);
    return Response.json({ success: false, message: "Unable to load agent." }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const { id } = await params;
    const access = await getOwnedAgent(request, id);

    if (access.error) {
      return Response.json(
        { success: false, message: access.error },
        { status: access.status }
      );
    }

    const { instructions, ragConfig, modelConfigId } = await request.json();

    if (instructions !== undefined && (typeof instructions !== "string" || instructions.length > 12000)) {
      return Response.json(
        {
          success: false,
          message: "Instructions must be text with at most 12,000 characters.",
        },
        { status: 400 }
      );
    }

    const update = { updatedAt: new Date() };
    if (instructions !== undefined) update.instructions = instructions.trim();
    if (ragConfig !== undefined) {
      const error = validateRagConfig(ragConfig);
      if (error) return Response.json({ success: false, message: error }, { status: 400 });
      update.ragConfig = { chunkingStrategy: ragConfig.chunkingStrategy, searchMode: ragConfig.searchMode, topK: ragConfig.topK };
    }
    if (modelConfigId !== undefined) {
      const id = typeof modelConfigId === "string" && modelId(modelConfigId);
      const configuration = id && await (await modelsCollection()).findOne({ _id: id, createdBy: access.userId });
      if (!configuration) return Response.json({ success: false, message: "Select a valid model configuration." }, { status: 400 });
      update.modelConfigId = id.toString();
      update.model = configuration.name;
      if (access.agent.status === "draft") update.status = "active";
    }
    if (instructions === undefined && ragConfig === undefined && modelConfigId === undefined) {
      return Response.json({ success: false, message: "Provide agent settings to update." }, { status: 400 });
    }

    await agentDas.updateAgent({ _id: access.agent._id }, update);

    return Response.json({
      success: true,
      agent: serializeAgent({ ...access.agent, ...update }),
    });
  } catch (error) {
    console.error("PATCH /api/protected/agents/[id] error:", error);

    return Response.json(
      { success: false, message: "Unable to save agent settings." },
      { status: 500 }
    );
  }
}
