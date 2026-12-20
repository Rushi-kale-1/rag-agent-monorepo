import logger from "@/lib/logger";
import { ObjectId } from "mongodb";

import { getOwnedAgent } from "@/lib/agents/agentAccess";
import { agentFileDas } from "@/lib/db/collectionDas/agentFileDas";
import { enqueueDeletion } from "@/lib/ingestion";

export async function DELETE(request, { params }) {
  try {
    const { id, fileId } = await params;
    const access = await getOwnedAgent(request, id);

    if (access.error) {
      return Response.json({ success: false, message: access.error }, { status: access.status });
    }
    if (!ObjectId.isValid(fileId)) {
      return Response.json({ success: false, message: "File not found." }, { status: 404 });
    }

    const scope = { _id: new ObjectId(fileId), agentId: id };
    const file = await agentFileDas.getAgentFile(scope);
    if (!file) {
      return Response.json({ success: false, message: "File not found." }, { status: 404 });
    }

    if (file.uploadStatus !== "deleting") {
      const now = new Date();
      const update = {
        uploadStatus: "deleting",
        ingestionStatus: "deleting",
        deletionRequestedAt: now,
        deletionUserId: access.userId,
        updatedAt: now,
      };
      // A previously issued upload URL can write until its 15-minute expiry.
      if (file.uploadStatus === "uploading") {
        update.deletionNotBefore = new Date(now.getTime() + 15 * 60 * 1000);
      }
      const result = await agentFileDas.updateAgentFile(
        { ...scope, uploadStatus: file.uploadStatus }, update
      );
      if (!result.matchedCount) {
        const current = await agentFileDas.getAgentFile(scope);
        if (current && current.uploadStatus !== "deleting") {
          return Response.json({ success: false, message: "File status changed. Please retry deletion." }, { status: 409 });
        }
      }
    }

    // MongoDB retains the request if Redis is unavailable; the service republishes it.
    try {
      await enqueueDeletion(file._id);
      logger.info({ fileId: file._id.toString() }, "Document queued for deletion");
    } catch (error) {
      logger.error({ errorType: error?.name }, "Deletion dispatch delayed");
    }
    return Response.json({ success: true, status: "deleting" }, { status: 202 });
  } catch (error) {
    logger.error({ errorType: error?.name }, "DELETE /api/protected/agents/[id]/files/[fileId] error:");
    return Response.json({ success: false, message: "Unable to delete the file." }, { status: 500 });
  }
}
