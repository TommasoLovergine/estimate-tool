import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { unauthorized } from "@/lib/api-auth";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const url = new URL(req.url);
  if (url.searchParams.get("countOnly")) {
    const count = await prisma.notification.count({
      where: { userId: user.id, readAt: null },
    });
    return NextResponse.json({ count });
  }

  const notifications = await prisma.notification.findMany({
    where: { userId: user.id },
    select: {
      id: true, type: true, message: true, estimateId: true, readAt: true, createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json(notifications);
}

// Mark as read: { ids: string[] } or { all: true }
export async function PATCH(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { ids, all } = await req.json();
  const where = all
    ? { userId: user.id, readAt: null }
    : { userId: user.id, id: { in: Array.isArray(ids) ? ids : [] } };

  await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
  return NextResponse.json({ ok: true });
}
