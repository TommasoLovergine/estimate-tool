import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { unauthorized } from "@/lib/api-auth";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await params;
  const { name, dailyRate } = await req.json();
  const roleType = await prisma.roleType.update({ where: { id }, data: { name, dailyRate } });
  return NextResponse.json(roleType);
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { id } = await params;
  await prisma.roleType.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
