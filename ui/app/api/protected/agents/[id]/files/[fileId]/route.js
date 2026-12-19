import { connectDB } from "@/lib/db/mongoDbConnection";
import { ObjectId } from "mongodb";

import { getOwnedAgent } from "@/lib/agents/agentAccess";
import { agentFileDas } from "@/lib/db/collectionDas/agentFileDas";
import { deleteStoredObject } from "@/lib/storage/idriveE2";

export async function DELETE(request, { params }) {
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
    });

    if (!file) {
      return Response.json(
        { success: false, message: "File not found." },
        { status: 404 }
      );
    }

    await deleteStoredObject(file.objectKey);
    await agentFileDas.deleteAgentFile({ _id: file._id });

    const db = await connectDB();
    await db.collection("agent_vectors").deleteMany({
      "metadata.fileId": file._id.toString(),
      "metadata.agentId": id,
      "metadata.userId": access.userId,
    });
    return Response.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/protected/agents/[id]/files/[fileId] error:", error);

    return Response.json(
      { success: false, message: "Unable to delete the file." },
      { status: 500 }
    );
  }
}
