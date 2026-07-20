import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

export async function POST(req: NextRequest) {
  const { partner, product, isOptional, quantity, unitPrice, margin, estimateId } = await req.json();
  const auth = await requireEstimateAccess(estimateId ?? null, "edit");
  if (auth instanceof NextResponse) return auth;
  const item = await prisma.licenseItem.create({
    data: { partner, product, isOptional: isOptional ?? false, quantity, unitPrice, margin, estimateId },
  });
  await recordChange(estimateId, auth, `Added license "${product}"`);
  return NextResponse.json(item, { status: 201 });
}
