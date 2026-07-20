import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { unauthorized, forbidden } from "@/lib/api-auth";
import { canAccessEstimate } from "@/lib/access";

// Author, estimate owner or admin can delete a comment
export async function DELETE(
  _: NextRequest,
  { params }: { params: Promise<{ id: string; commentId: string }> }
) {
  const { id: estimateId, commentId } = await params;
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const comment = await prisma.comment.findUnique({
    where: { id: commentId, estimateId },
    select: { authorId: true },
  });
  if (!comment) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const isAuthor = comment.authorId === user.id;
  if (!isAuthor && !(await canAccessEstimate(user, estimateId, "manage"))) return forbidden();

  await prisma.comment.delete({ where: { id: commentId } });
  return NextResponse.json({ ok: true });
}
