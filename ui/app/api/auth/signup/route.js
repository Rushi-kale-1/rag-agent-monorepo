import logger from "@/lib/logger";
import bcrypt from "bcryptjs";
import { userDas } from "@/lib/db/collectionDas/userDas.js";

export async function POST(request) {
  try {
    const body = await request.json();

    const { fullName, email, password } = body;

    if (!fullName || !email || !password) {
      return Response.json(
        {
          success: false,
          message: "All fields are required",
        },
        { status: 400 }
      );
    }

    const exists = await userDas.userExists(email);

    if (exists) {
      return Response.json(
        {
          success: false,
          message: "User already exists",
        },
        { status: 409 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    await userDas.createUser({
      fullName,
      email,
      password: hashedPassword,
    });

    return Response.json({
      success: true,
      message: "Account created successfully",
    });
  } catch (error) {
    logger.error({ errorType: error?.name }, "Request failed");

    return Response.json(
      {
        success: false,
        message: "Something went wrong",
      },
      { status: 500 }
    );
  }
}