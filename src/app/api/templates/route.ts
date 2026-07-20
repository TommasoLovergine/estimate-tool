import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { unauthorized } from "@/lib/api-auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const templates = await prisma.template.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json(templates);
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { name, description, estimateId } = await req.json();

  const template = await prisma.template.create({ data: { name, description } });

  if (estimateId) {
    await prisma.estimate.update({
      where: { id: estimateId },
      data: { templateId: template.id },
    });
  }

  return NextResponse.json(template, { status: 201 });
}
