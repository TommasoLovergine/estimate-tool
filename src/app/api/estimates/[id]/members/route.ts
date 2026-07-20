import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { notify } from "@/lib/activity";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "view");
  if (auth instanceof NextResponse) return auth;

  const members = await prisma.estimateMember.findMany({
    where: { estimateId },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(members);
}

// Add a member by email: { email, role: "editor" | "viewer" }
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "manage");
  if (auth instanceof NextResponse) return auth;

  const { email, role } = await req.json();
  if (!email) return NextResponse.json({ error: "Email is required" }, { status: 400 });

  const target = await prisma.user.findUnique({
    where: { email: String(email).trim().toLowerCase() },
    select: { id: true, isActive: true },
  });
  if (!target || !target.isActive) {
    return NextResponse.json({ error: "No active user found with this email" }, { status: 404 });
  }

  const estimate = await prisma.estimate.findUnique({
    where: { id: estimateId },
    select: { ownerId: true, name: true },
  });
  if (estimate?.ownerId === target.id) {
    return NextResponse.json({ error: "This user already owns the estimate" }, { status: 400 });
  }

  const memberRole = role === "viewer" ? "viewer" : "editor";
  const member = await prisma.estimateMember.upsert({
    where: { estimateId_userId: { estimateId, userId: target.id } },
    update: { role: memberRole },
    create: { estimateId, userId: target.id, role: memberRole },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  await notify({
    userId: target.id,
    type: "share",
    message: `${auth.name} shared "${estimate?.name}" with you (${memberRole})`,
    estimateId,
    actorId: auth.id,
  });
  return NextResponse.json(member, { status: 201 });
}
