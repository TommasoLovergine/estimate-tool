import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, estimateId } = body;
  const auth = await requireEstimateAccess(estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;

  const last = await prisma.milestone.findFirst({
    where: { estimateId },
    orderBy: { order: "desc" },
  });

  const milestone = await prisma.milestone.create({
    data: { name, estimateId, order: (last?.order ?? -1) + 1 },
    include: {
      activities: { include: { allocations: { include: { roleType: true } } } },
    },
  });
  await recordChange(estimateId, auth, `Added milestone "${name}"`);
  return NextResponse.json(milestone, { status: 201 });
}
