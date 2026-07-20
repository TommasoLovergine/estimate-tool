import { NextResponse } from "next/server";
import { getCurrentUser, type SessionUser } from "@/lib/auth";
import { canAccessEstimate, type AccessLevel } from "@/lib/access";

export function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export function forbidden() {
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

// Returns the user when access is granted, otherwise a ready-to-return error response
export async function requireEstimateAccess(
  estimateId: string | null,
  level: AccessLevel
): Promise<SessionUser | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (!estimateId || !(await canAccessEstimate(user, estimateId, level))) return forbidden();
  return user;
}
