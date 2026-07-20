import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

// Accepts [{ id, order }] to bulk-update milestone ordering
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  const items: { id: string; order: number }[] = await req.json();

  await prisma.$transaction(
    items.map((item) =>
      prisma.milestone.update({
        where: { id: item.id, estimateId },
        data: { order: item.order },
      })
    )
  );

  await recordChange(estimateId, auth, "Reordered milestones");
  return NextResponse.json({ ok: true });
}
