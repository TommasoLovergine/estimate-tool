import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireEstimateAccess(id, "view");
  if (auth instanceof NextResponse) return auth;
  const estimate = await prisma.estimate.findUnique({
    where: { id },
    include: {
      milestones: {
        include: {
          activities: {
            include: { allocations: { include: { roleType: true } } },
            orderBy: { order: "asc" },
          },
        },
        orderBy: { order: "asc" },
      },
      licenses: true,
      template: { select: { id: true, name: true } },
      owner: { select: { id: true, name: true } },
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
  });
  if (!estimate) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(estimate);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireEstimateAccess(id, "edit");
  if (auth instanceof NextResponse) return auth;
  const body = await req.json();
  const { name, client, description, notes, status, startDate } = body;
  const estimate = await prisma.estimate.update({
    where: { id },
    data: { name, client, description, notes: notes ?? null, status, startDate: startDate ?? null },
  });
  await recordChange(id, auth, "Updated estimate details");
  return NextResponse.json(estimate);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await requireEstimateAccess(id, "manage");
  if (auth instanceof NextResponse) return auth;
  await prisma.estimate.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
