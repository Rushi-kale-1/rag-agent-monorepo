import { randomBytes, createCipheriv } from "node:crypto";
import { ObjectId } from "mongodb";
import { connectDB } from "@/lib/db/mongoDbConnection";

export async function modelsCollection() {
  return (await connectDB()).collection("modelConfigurations");
}

export function modelId(id) {
  return ObjectId.isValid(id) && String(new ObjectId(id)) === id ? new ObjectId(id) : null;
}

export function publicModel(model) {
  return { _id: model._id.toString(), name: model.name, provider: model.provider, model: model.model, baseUrl: model.baseUrl || "", hasApiKey: Boolean(model.encryptedApiKey), createdAt: model.createdAt };
}

export function validateModel(data) {
  if (!["openrouter", "groq", "gemini", "openai", "ollama", "other"].includes(data.provider)) return "Select a valid provider.";
  if (typeof data.name !== "string" || !data.name.trim() || data.name.length > 100) return "Enter a configuration name (up to 100 characters).";
  if (typeof data.model !== "string" || !data.model.trim() || data.model.length > 200) return "Enter a model name (up to 200 characters).";
  if (typeof (data.baseUrl ?? "") !== "string" || (data.baseUrl || "").length > 500) return "Enter a valid API URL.";
  if (data.baseUrl) { try { const url = new URL(data.baseUrl); if (!["http:", "https:"].includes(url.protocol)) throw new Error(); } catch { return "Enter a valid HTTP or HTTPS API URL."; } }
  if (typeof (data.apiKey ?? "") !== "string" || (data.apiKey || "").length > 4096) return "Enter a valid API key.";
  return "";
}

export function encryptApiKey(value) {
  const encoded = process.env.MODEL_ENCRYPTION_KEY;
  if (!encoded || !/^[0-9a-fA-F]{64}$/.test(encoded)) throw new Error("MODEL_ENCRYPTION_KEY must be set to 64 hexadecimal characters before saving API keys.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(encoded, "hex"), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return { iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), ciphertext: ciphertext.toString("base64") };
}
