import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { unauthorized } from "@/lib/api-auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const roleTypes = await prisma.roleType.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json(roleTypes);
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { name, dailyRate } = await req.json();
  const roleType = await prisma.roleType.create({ data: { name, dailyRate } });
  return NextResponse.json(roleType, { status: 201 });
}
