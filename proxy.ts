import { NextRequest, NextResponse } from "next/server";

function safeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export function proxy(request: NextRequest) {
  const username = process.env.APP_BASIC_AUTH_USER;
  const password = process.env.APP_BASIC_AUTH_PASSWORD;
  if (!username || !password) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("Application access is not configured.", { status: 503 });
    }
    return NextResponse.next();
  }

  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return new NextResponse("Cross-origin requests are not allowed.", { status: 403 });
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Basic ")) {
    return new NextResponse("Authentication required.", {
      status: 401,
      headers: { "WWW-Authenticate": 'Basic realm="Nexus AI", charset="UTF-8"' },
    });
  }

  let credentials: string;
  try {
    credentials = atob(authorization.slice(6));
  } catch {
    return new NextResponse("Invalid credentials.", { status: 401 });
  }
  const separator = credentials.indexOf(":");
  const suppliedUsername = separator >= 0 ? credentials.slice(0, separator) : "";
  const suppliedPassword = separator >= 0 ? credentials.slice(separator + 1) : "";
  if (!safeEqual(suppliedUsername, username) || !safeEqual(suppliedPassword, password)) {
    return new NextResponse("Invalid credentials.", { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
