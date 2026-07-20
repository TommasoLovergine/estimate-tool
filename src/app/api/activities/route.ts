import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { estimateIdFromMilestone } from "@/lib/access";
import { recordChange } from "@/lib/activity";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, description, milestoneId } = body;
  const estimateId = await estimateIdFromMilestone(milestoneId);
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;

  const last = await prisma.activity.findFirst({
    where: { milestoneId },
    orderBy: { order: "desc" },
  });

  const activity = await prisma.activity.create({
    data: { name, description, milestoneId, order: (last?.order ?? -1) + 1 },
    include: { allocations: { include: { roleType: true } } },
  });
  await recordChange(estimateId!, auth, `Added activity "${name}"`);
  return NextResponse.json(activity, { status: 201 });
}
