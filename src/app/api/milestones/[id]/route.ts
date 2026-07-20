import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.milestone.findUnique({
    where: { id },
    select: { estimateId: true },
  });
  const auth = await requireEstimateAccess(existing?.estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  const { name } = await req.json();
  const milestone = await prisma.milestone.update({ where: { id }, data: { name } });
  await recordChange(existing!.estimateId, auth, `Renamed milestone to "${name}"`);
  return NextResponse.json(milestone);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.milestone.findUnique({
    where: { id },
    select: { estimateId: true, name: true },
  });
  const auth = await requireEstimateAccess(existing?.estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  await prisma.milestone.delete({ where: { id } });
  await recordChange(existing!.estimateId, auth, `Deleted milestone "${existing!.name}"`);
  return NextResponse.json({ ok: true });
}
