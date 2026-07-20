import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.licenseItem.findUnique({
    where: { id },
    select: { estimateId: true },
  });
  const auth = await requireEstimateAccess(existing?.estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  const { partner, product, isOptional, quantity, unitPrice, margin } = await req.json();
  const item = await prisma.licenseItem.update({
    where: { id },
    data: { partner, product, isOptional: isOptional ?? false, quantity, unitPrice, margin },
  });
  await recordChange(existing!.estimateId, auth, `Updated license "${product}"`);
  return NextResponse.json(item);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const existing = await prisma.licenseItem.findUnique({
    where: { id },
    select: { estimateId: true, product: true },
  });
  const auth = await requireEstimateAccess(existing?.estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  await prisma.licenseItem.delete({ where: { id } });
  await recordChange(existing!.estimateId, auth, `Deleted license "${existing!.product}"`);
  return NextResponse.json({ ok: true });
}
