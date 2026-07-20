import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "view");
  if (auth instanceof NextResponse) return auth;
  const items = await prisma.billingMilestone.findMany({
    where: { estimateId },
    orderBy: { order: "asc" },
  });
  return NextResponse.json(items);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  const body = await req.json();
  const count = await prisma.billingMilestone.count({ where: { estimateId } });
  const item = await prisma.billingMilestone.create({
    data: {
      estimateId,
      name:        body.name        ?? "Milestone",
      description: body.description ?? null,
      percentage:  body.percentage  ?? null,
      fixedAmount: body.fixedAmount ?? null,
      dueDate:     body.dueDate     ?? null,
      order:       count,
    },
  });
  await recordChange(estimateId, auth, `Added billing milestone "${item.name}"`);
  return NextResponse.json(item, { status: 201 });
}
