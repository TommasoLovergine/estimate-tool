import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { notify } from "@/lib/activity";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "view");
  if (auth instanceof NextResponse) return auth;

  const comments = await prisma.comment.findMany({
    where: { estimateId },
    include: { author: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json(comments);
}

// { body: string, mentionUserIds?: string[] } — viewers can comment too
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: estimateId } = await params;
  const auth = await requireEstimateAccess(estimateId, "view");
  if (auth instanceof NextResponse) return auth;
  const user = auth;

  const { body, mentionUserIds } = await req.json();
  if (typeof body !== "string" || body.trim() === "") {
    return NextResponse.json({ error: "Comment cannot be empty" }, { status: 400 });
  }

  const comment = await prisma.comment.create({
    data: { estimateId, authorId: user.id, body: body.trim() },
    include: { author: { select: { id: true, name: true } } },
  });

  const estimate = await prisma.estimate.findUnique({
    where: { id: estimateId },
    select: { name: true, ownerId: true, members: { select: { userId: true } } },
  });
  if (estimate) {
    const collaborators = new Set<string>(estimate.members.map((m) => m.userId));
    if (estimate.ownerId) collaborators.add(estimate.ownerId);
    collaborators.delete(user.id);

    // Mentions are only honored for people who actually collaborate on the estimate
    const mentioned = new Set<string>(
      (Array.isArray(mentionUserIds) ? mentionUserIds : []).filter(
        (uid: string) => uid !== user.id && collaborators.has(uid)
      )
    );

    for (const userId of mentioned) {
      await notify({
        userId,
        type: "mention",
        message: `${user.name} mentioned you in a comment on "${estimate.name}"`,
        estimateId,
        actorId: user.id,
      });
    }
    for (const userId of collaborators) {
      if (mentioned.has(userId)) continue;
      await notify({
        userId,
        type: "comment",
        message: `${user.name} commented on "${estimate.name}"`,
        estimateId,
        actorId: user.id,
      });
    }
  }

  return NextResponse.json(comment, { status: 201 });
}
