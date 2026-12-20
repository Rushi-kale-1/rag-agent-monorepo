import logger from "@/lib/logger";
import { encryptApiKey, modelId, modelsCollection, publicModel, validateModel } from "@/lib/models/config";
import { agentDas } from "@/lib/db/collectionDas/agentDas";

export async function PATCH(request, { params }) {
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const id = modelId((await params).id);
    if (!id) return Response.json({ message: "Model not found." }, { status: 404 });
    const collection = await modelsCollection();
    const existing = await collection.findOne({ _id: id, createdBy: userId });
    if (!existing) return Response.json({ message: "Model not found." }, { status: 404 });
    const data = await request.json();
    const error = validateModel(data);
    if (error) return Response.json({ message: error }, { status: 400 });
    const update = { name: data.name.trim(), provider: data.provider, model: data.model.trim(), baseUrl: (data.baseUrl || "").trim(), updatedAt: new Date() };
    if (data.apiKey) { try { update.encryptedApiKey = encryptApiKey(data.apiKey); } catch (error) { return Response.json({ message: error.message }, { status: 503 }); } }
    if (data.clearApiKey) update.encryptedApiKey = null;
    await collection.updateOne({ _id: id, createdBy: userId }, { $set: update });
    return Response.json({ model: publicModel({ ...existing, ...update }) });
  } catch (error) { logger.error({ errorType: error?.name }, "Update model:"); return Response.json({ message: "Unable to save model." }, { status: 500 }); }
}

export async function DELETE(request, { params }) {
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const id = modelId((await params).id);
    if (!id) return Response.json({ message: "Model not found." }, { status: 404 });
    const collection = await modelsCollection();
    const existing = await collection.findOne({ _id: id, createdBy: userId });
    if (!existing) return Response.json({ message: "Model not found." }, { status: 404 });
    if (await agentDas.agentExists({ createdBy: userId, modelConfigId: id.toString() })) return Response.json({ message: "This model is used by an agent and cannot be deleted." }, { status: 409 });
    await collection.deleteOne({ _id: id, createdBy: userId });
    return Response.json({ success: true });
  } catch (error) { logger.error({ errorType: error?.name }, "Delete model:"); return Response.json({ message: "Unable to delete model." }, { status: 500 }); }
}
