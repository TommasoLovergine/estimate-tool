import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "view");
  if (auth instanceof NextResponse) return auth;

  // Snapshots are heavy — return metadata only
  const revisions = await prisma.estimateRevision.findMany({
    where: { estimateId },
    select: {
      id: true,
      changes: true,
      createdAt: true,
      updatedAt: true,
      user: { select: { id: true, name: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  return NextResponse.json(revisions);
}
