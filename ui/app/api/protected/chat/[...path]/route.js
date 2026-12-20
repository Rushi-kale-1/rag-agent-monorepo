import logger from "@/lib/logger";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function forward(request, { params }) {
  const { path } = await params;
  const token = request.cookies.get("token")?.value;
  if (!token) return Response.json({ detail: "Unauthorized" }, { status: 401 });
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const valid = path[0] === "conversations" && (
    path.length === 1 ||
    (uuid.test(path[1]) && path.length === 2) ||
    (uuid.test(path[1]) && path.length === 3 && ["messages", "events"].includes(path[2])) ||
    (uuid.test(path[1]) && path.length === 5 && path[2] === "messages" && uuid.test(path[3]) && path[4] === "retry")
  );
  if (!valid) return Response.json({ detail: "Not found" }, { status: 404 });
  const url = `${(process.env.CHAT_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "")}/chat/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  try {
    const response = await fetch(url, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: ["POST", "PATCH"].includes(request.method) ? await request.text() : undefined,
      cache: "no-store",
      signal: request.signal,
    });
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type":
          response.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "Chat service unavailable");
    return Response.json(
      { detail: "Chat service unavailable" },
      { status: 503 },
    );
  }
}

export { forward as GET, forward as POST, forward as PATCH, forward as DELETE };
