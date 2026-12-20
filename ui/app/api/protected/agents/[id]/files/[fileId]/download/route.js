import logger from "@/lib/logger";
import { ObjectId } from "mongodb";

import { getOwnedAgent } from "@/lib/agents/agentAccess";
import { agentFileDas } from "@/lib/db/collectionDas/agentFileDas";
import { createDownloadUrl } from "@/lib/storage/idriveE2";

export async function GET(request, { params }) {
  try {
    const { id, fileId } = await params;
    const access = await getOwnedAgent(request, id);

    if (access.error) {
      return Response.json(
        { success: false, message: access.error },
        { status: access.status }
      );
    }

    const file = await agentFileDas.getAgentFile({
      _id: new ObjectId(fileId),
      agentId: id,
      uploadStatus: { $in: ["uploaded", "chunking", "indexed"] },
    });

    if (!file) {
      return Response.json(
        { success: false, message: "Downloaded file was not found." },
        { status: 404 }
      );
    }

    return Response.json({
      success: true,
      downloadUrl: await createDownloadUrl(file.objectKey),
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "GET /api/protected/agents/[id]/files/[fileId]/download error:");

    return Response.json(
      { success: false, message: "Unable to prepare the file download." },
      { status: 500 }
    );
  }
}
