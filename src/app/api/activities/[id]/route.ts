import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { estimateIdFromActivity } from "@/lib/access";
import { recordChange } from "@/lib/activity";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const estimateId = await estimateIdFromActivity(id);
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  const body = await req.json();

  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.description !== undefined) data.description = body.description;
  if (body.isOptional !== undefined) data.isOptional = body.isOptional;
  if ("ganttOffset" in body) data.ganttOffset = body.ganttOffset ?? null;
  if ("ganttDuration" in body) data.ganttDuration = body.ganttDuration ?? null;

  const activity = await prisma.activity.update({
    where: { id },
    data,
    include: { allocations: { include: { roleType: true } } },
  });
  await recordChange(estimateId!, auth, `Updated activity "${activity.name}"`);
  return NextResponse.json(activity);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.activity.findUnique({
    where: { id },
    select: { name: true, milestone: { select: { estimateId: true } } },
  });
  const estimateId = existing?.milestone.estimateId ?? null;
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  await prisma.activity.delete({ where: { id } });
  await recordChange(estimateId!, auth, `Deleted activity "${existing!.name}"`);
  return NextResponse.json({ ok: true });
}
