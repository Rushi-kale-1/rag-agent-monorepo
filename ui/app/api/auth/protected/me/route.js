import logger from "@/lib/logger";
import { userDas } from "@/lib/db/collectionDas/userDas";

export async function GET(request) {
  try {
    const userId = request.headers.get("x-user-id");

    if (!userId) {
      return Response.json(
        {
          success: false,
          message: "Unauthorized",
        },
        { status: 401 }
      );
    }

    const user = await userDas.getUserById(userId);

    if (!user) {
      return Response.json(
        {
          success: false,
          message: "User not found",
        },
        { status: 404 }
      );
    }

    return Response.json({
      success: true,
      user: {
        id: user._id,
        fullName: user.fullName,
        email: user.email,
      },
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "GET /api/protected/me error:");

    return Response.json(
      {
        success: false,
        message: "Something went wrong",
      },
      { status: 500 }
    );
  }
}