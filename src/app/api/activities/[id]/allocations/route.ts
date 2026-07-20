import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { estimateIdFromActivity } from "@/lib/access";
import { recordChange } from "@/lib/activity";

// Upsert: create if no allocation exists for this role, update if it does, delete if days <= 0
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: activityId } = await params;
  const estimateId = await estimateIdFromActivity(activityId);
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  const { roleTypeId, days } = await req.json();

  const existing = await prisma.resourceAllocation.findFirst({
    where: { activityId, roleTypeId },
  });

  if (days <= 0) {
    if (existing) {
      await prisma.resourceAllocation.delete({ where: { id: existing.id } });
      await recordChange(estimateId!, auth, "Removed an effort allocation");
    }
    return NextResponse.json({ deleted: true });
  }

  if (existing) {
    const updated = await prisma.resourceAllocation.update({
      where: { id: existing.id },
      data: { days },
      include: { roleType: true },
    });
    await recordChange(estimateId!, auth, `Set ${days}d for ${updated.roleType.name}`);
    return NextResponse.json(updated);
  }

  const created = await prisma.resourceAllocation.create({
    data: { activityId, roleTypeId, days },
    include: { roleType: true },
  });
  await recordChange(estimateId!, auth, `Set ${days}d for ${created.roleType.name}`);
  return NextResponse.json(created, { status: 201 });
}
