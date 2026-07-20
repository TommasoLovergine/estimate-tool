import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { estimateIdFromAllocation } from "@/lib/access";
import { recordChange } from "@/lib/activity";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const estimateId = await estimateIdFromAllocation(id);
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  const { days, roleTypeId } = await req.json();
  const allocation = await prisma.resourceAllocation.update({
    where: { id },
    data: { days, roleTypeId },
    include: { roleType: true },
  });
  await recordChange(estimateId!, auth, `Set ${days}d for ${allocation.roleType.name}`);
  return NextResponse.json(allocation);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const estimateId = await estimateIdFromAllocation(id);
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  await prisma.resourceAllocation.delete({ where: { id } });
  await recordChange(estimateId!, auth, "Removed an effort allocation");
  return NextResponse.json({ ok: true });
}
