import logger from "@/lib/logger";
import { ObjectId } from "mongodb";

import { getOwnedAgent } from "@/lib/agents/agentAccess";
import { agentFileDas } from "@/lib/db/collectionDas/agentFileDas";
import {
  createMultipartPartUrls,
  createMultipartUpload,
  createSingleUploadUrl,
} from "@/lib/storage/idriveE2";

const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024;
const MULTIPART_THRESHOLD_BYTES = 8 * 1024 * 1024;
const MULTIPART_PART_SIZE_BYTES = 8 * 1024 * 1024;
const allowedExtensions = new Set(["pdf", "docx", "txt", "md"]);

function getExtension(filename) {
  return filename.split(".").pop()?.toLowerCase();
}

function safeFilename(filename) {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_");
}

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

    const { filename, contentType, sizeBytes } = await request.json();
    const extension = typeof filename === "string" ? getExtension(filename) : "";

    if (!filename || !allowedExtensions.has(extension)) {
      return Response.json(
        { success: false, message: "Only PDF, DOCX, TXT, and Markdown files are allowed." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_SIZE_BYTES) {
      return Response.json(
        { success: false, message: "Files must be between 1 byte and 100 MB." },
        { status: 400 }
      );
    }

    const fileId = new ObjectId();
    const objectKey = `agents/${id}/${fileId.toString()}/${safeFilename(filename)}`;
    const isMultipart = sizeBytes > MULTIPART_THRESHOLD_BYTES;
    const baseFile = {
      _id: fileId,
      agentId: id,
      chunkingStrategy: access.agent.ragConfig?.chunkingStrategy ?? "fixed",
      originalFilename: filename,
      objectKey,
      contentType: contentType || "application/octet-stream",
      sizeBytes,
      uploadStatus: "uploading",
      storageProvider: "idrive_e2",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await agentFileDas.createAgentFile(baseFile);
    logger.info({ fileId: fileId.toString(), sizeBytes, multipart: isMultipart }, "Document upload initiated");

    if (!isMultipart) {
      const uploadUrl = await createSingleUploadUrl({
        key: objectKey,
        contentType: baseFile.contentType,
      });

      return Response.json({
        success: true,
        upload: { fileId: fileId.toString(), type: "single", uploadUrl },
      });
    }

    const partCount = Math.ceil(sizeBytes / MULTIPART_PART_SIZE_BYTES);
    const multipartUploadId = await createMultipartUpload({
      key: objectKey,
      contentType: baseFile.contentType,
    });
    const parts = await createMultipartPartUrls({
      key: objectKey,
      uploadId: multipartUploadId,
      partCount,
    });

    await agentFileDas.updateAgentFile(
      { _id: fileId },
      { multipartUploadId, partCount, updatedAt: new Date() }
    );

    return Response.json({
      success: true,
      upload: {
        fileId: fileId.toString(),
        type: "multipart",
        partSizeBytes: MULTIPART_PART_SIZE_BYTES,
        parts,
      },
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "POST /api/protected/agents/[id]/files/initiate error:");

    return Response.json(
      { success: false, message: "Unable to prepare the file upload." },
      { status: 500 }
    );
  }
}
