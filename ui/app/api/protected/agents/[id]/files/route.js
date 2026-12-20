import logger from "@/lib/logger";
import { getOwnedAgent } from "@/lib/agents/agentAccess";
import { agentFileDas } from "@/lib/db/collectionDas/agentFileDas";

function serializeFile(file) {
  return {
    ...file,
    _id: file._id.toString(),
  };
}

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const access = await getOwnedAgent(request, id);

    if (access.error) {
      return Response.json(
        { success: false, message: access.error },
        { status: access.status }
      );
    }

    const files = await agentFileDas.getAgentFiles({ agentId: id });
    files.sort((first, second) => second.createdAt - first.createdAt);

    return Response.json({
      success: true,
      files: files.map(serializeFile),
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "GET /api/protected/agents/[id]/files error:");

    return Response.json(
      { success: false, message: "Unable to load agent files." },
      { status: 500 }
    );
  }
}
