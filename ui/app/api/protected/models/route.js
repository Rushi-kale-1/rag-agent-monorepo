import logger from "@/lib/logger";
import { encryptApiKey, modelsCollection, publicModel, validateModel } from "@/lib/models/config";

export async function GET(request) {
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const models = await (await modelsCollection()).find({ createdBy: userId }).sort({ createdAt: -1 }).toArray();
    return Response.json({ models: models.map(publicModel) });
  } catch (error) { logger.error({ errorType: error?.name }, "List models:"); return Response.json({ message: "Unable to load models." }, { status: 500 }); }
}

export async function POST(request) {
  const userId = request.headers.get("x-user-id");
  if (!userId) return Response.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const data = await request.json();
    const error = validateModel(data);
    if (error) return Response.json({ message: error }, { status: 400 });
    let encryptedApiKey = null;
    if (data.apiKey) {
      try { encryptedApiKey = encryptApiKey(data.apiKey); } catch (error) { return Response.json({ message: error.message }, { status: 503 }); }
    }
    const model = { name: data.name.trim(), provider: data.provider, model: data.model.trim(), baseUrl: (data.baseUrl || "").trim(), encryptedApiKey, createdBy: userId, createdAt: new Date() };
    const result = await (await modelsCollection()).insertOne(model);
    return Response.json({ model: publicModel({ ...model, _id: result.insertedId }) }, { status: 201 });
  } catch (error) { logger.error({ errorType: error?.name }, "Create model:"); return Response.json({ message: "Unable to save model." }, { status: 500 }); }
}
