import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";

export function proxy(request) {
  const token = request.cookies.get("token")?.value;

  const pathname = request.nextUrl.pathname;

  const isApiRequest = pathname.startsWith("/api/");

  // No token
  if (!token) {
    if (isApiRequest) {
      return NextResponse.json(
        {
          success: false,
          message: "Unauthorized",
        },
        {
          status: 401,
        }
      );
    }

    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(pathname)}`, request.url)
    );
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    const requestHeaders = new Headers(
      request.headers
    );

    requestHeaders.set(
      "x-user-id",
      decoded.userId
    );

    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  } catch (error) {
    console.error("Proxy JWT error:", error);

    if (isApiRequest) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid or expired token",
        },
        {
          status: 401,
        }
      );
    }

    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(pathname)}`, request.url)
    );
  }
}

export const config = {
  matcher: [
    "/api/protected/:path*",
    "/api/auth/protected/:path*",
    "/agents/:path*",
    "/dashboard/:path*",
    "/settings/:path*",
    "/chat/:path*",
  ],
};
