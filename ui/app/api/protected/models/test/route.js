import logger from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  const token = request.cookies.get("token")?.value;
  if (!token) return Response.json({ message: "Unauthorized" }, { status: 401 });
  try {
    const response = await fetch(`${(process.env.CHAT_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "")}/models/test`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: await request.text(),
      cache: "no-store",
      signal: request.signal,
    });
    const result = await response.json();
    return Response.json({ message: result.message || (typeof result.detail === "string" ? result.detail : "Check the model settings and try again.") }, { status: response.status });
  } catch (error) {
    logger.error({ errorType: error?.name }, "Model test service unavailable");
    return Response.json({ message: "Model service unavailable. Check that the service is running." }, { status: 503 });
  }
}
