import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { requireEstimateAccess, unauthorized, forbidden } from "@/lib/api-auth";
import { canAccessEstimate } from "@/lib/access";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  const { id: estimateId, memberId } = await params;
  const auth = await requireEstimateAccess(estimateId, "manage");
  if (auth instanceof NextResponse) return auth;

  const { role } = await req.json();
  const member = await prisma.estimateMember.update({
    where: { id: memberId, estimateId },
    data: { role: role === "viewer" ? "viewer" : "editor" },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  return NextResponse.json(member);
}

// Owner/admin can remove anyone; a member can remove themselves (leave)
export async function DELETE(
  _: NextRequest,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  const { id: estimateId, memberId } = await params;
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const member = await prisma.estimateMember.findUnique({
    where: { id: memberId, estimateId },
    select: { userId: true },
  });
  if (!member) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const isSelf = member.userId === user.id;
  if (!isSelf && !(await canAccessEstimate(user, estimateId, "manage"))) return forbidden();

  await prisma.estimateMember.delete({ where: { id: memberId } });
  return NextResponse.json({ ok: true });
}
