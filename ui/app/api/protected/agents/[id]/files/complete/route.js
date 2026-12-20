import logger from "@/lib/logger";
import { enqueueFile, removeIngestionMessage } from "@/lib/ingestion";
import { ObjectId } from "mongodb";

import { getOwnedAgent } from "@/lib/agents/agentAccess";
import { agentFileDas } from "@/lib/db/collectionDas/agentFileDas";
import { completeMultipartUpload } from "@/lib/storage/idriveE2";

export async function POST(request, { params }) {
  try {
    const { id } = await params;
    const access = await getOwnedAgent(request, id);

    if (access.error) {
      return Response.json(
        { success: false, message: access.error },
        { status: access.status }
      );
    }

    const { fileId, parts = [] } = await request.json();
    const file = await agentFileDas.getAgentFile({
      _id: new ObjectId(fileId),
      agentId: id,
      uploadStatus: "uploading",
    });

    if (!file) {
      return Response.json(
        { success: false, message: "Upload was not found or is already complete." },
        { status: 404 }
      );
    }

    if (file.multipartUploadId) {
      if (!Array.isArray(parts) || parts.length !== file.partCount) {
        return Response.json(
          { success: false, message: "Every multipart upload part must be completed." },
          { status: 400 }
        );
      }

      await completeMultipartUpload({
        key: file.objectKey,
        uploadId: file.multipartUploadId,
        parts: parts.map(({ partNumber, etag }) => ({
          PartNumber: partNumber,
          ETag: etag,
        })),
      });
    }

    const result = await agentFileDas.updateAgentFile(
      { _id: file._id, uploadStatus: "uploading" },
      {
        uploadStatus: "uploaded",
        ingestionStatus: "queued",
        multipartUploadId: null,
        updatedAt: new Date(),
      }
    );

    if (result.modifiedCount) {
      // The consumer also republishes stale queued records after an outage.
      try {
        const messageId = await enqueueFile(file._id);
        logger.info({ fileId: file._id.toString(), messageId }, "Document queued for ingestion");
        const assigned = await agentFileDas.updateAgentFile(
          { _id: file._id, uploadStatus: "uploaded", ingestionStatus: "queued" }, { messageId }
        );
        if (!assigned.matchedCount) {
          const current = await agentFileDas.getAgentFile({ _id: file._id });
          if (!current || current.uploadStatus === "deleting") await removeIngestionMessage(messageId);
        }
      } catch (error) {
        logger.error({ errorType: error?.name }, "Ingestion dispatch delayed");
      }
    }
    return Response.json({ success: true }, { status: 202 });
  } catch (error) {
    logger.error({ errorType: error?.name }, "POST /api/protected/agents/[id]/files/complete error:");

    return Response.json(
      { success: false, message: "Unable to complete the file upload." },
      { status: 500 }
    );
  }
}
