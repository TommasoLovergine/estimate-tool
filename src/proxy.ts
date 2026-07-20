import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, decryptSession } from "@/lib/session";

// Optimistic cookie-only check; route handlers and pages do the secure DB-backed check
export default async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const isPublic = path === "/login" || path.startsWith("/api/auth/");

  const session = await decryptSession(req.cookies.get(SESSION_COOKIE)?.value);

  if (!session) {
    if (isPublic) return NextResponse.next();
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  if (path === "/login") {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
