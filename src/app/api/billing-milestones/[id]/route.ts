import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.billingMilestone.findUnique({
    where: { id },
    select: { estimateId: true },
  });
  const auth = await requireEstimateAccess(existing?.estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  const body = await req.json();
  const data: Record<string, unknown> = {};
  if (body.name        !== undefined) data.name        = body.name;
  if (body.description !== undefined) data.description = body.description;
  if (body.percentage  !== undefined) data.percentage  = body.percentage  ?? null;
  if (body.fixedAmount !== undefined) data.fixedAmount = body.fixedAmount ?? null;
  if (body.dueDate     !== undefined) data.dueDate     = body.dueDate     ?? null;
  if (body.order       !== undefined) data.order       = body.order;
  const updated = await prisma.billingMilestone.update({ where: { id }, data });
  await recordChange(existing!.estimateId, auth, `Updated billing milestone "${updated.name}"`);
  return NextResponse.json(updated);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.billingMilestone.findUnique({
    where: { id },
    select: { estimateId: true, name: true },
  });
  const auth = await requireEstimateAccess(existing?.estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  await prisma.billingMilestone.delete({ where: { id } });
  await recordChange(existing!.estimateId, auth, `Deleted billing milestone "${existing!.name}"`);
  return NextResponse.json({ ok: true });
}
