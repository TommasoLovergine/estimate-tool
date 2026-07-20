import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";

// Edits by the same user within this window are folded into one revision
const COALESCE_MS = 15 * 60 * 1000;
const MAX_LABELS_PER_REVISION = 30;

export async function getEstimateSnapshot(estimateId: string) {
  return prisma.estimate.findUnique({
    where: { id: estimateId },
    include: {
      milestones: {
        include: {
          activities: { include: { allocations: true }, orderBy: { order: "asc" } },
        },
        orderBy: { order: "asc" },
      },
      licenses: true,
      billingMilestones: { orderBy: { order: "asc" } },
    },
  });
}

export async function notify(data: {
  userId: string;
  type: string;
  message: string;
  estimateId?: string;
  actorId?: string;
}) {
  await prisma.notification.create({ data });
}

async function collaboratorIds(estimateId: string): Promise<string[]> {
  const estimate = await prisma.estimate.findUnique({
    where: { id: estimateId },
    select: { ownerId: true, members: { select: { userId: true } } },
  });
  if (!estimate) return [];
  const ids = new Set<string>(estimate.members.map((m) => m.userId));
  if (estimate.ownerId) ids.add(estimate.ownerId);
  return [...ids];
}

// "change" notifications are throttled: while a recipient has an unread one for the
// same estimate+actor, it is refreshed instead of duplicated
async function notifyCollaboratorsOfChange(
  estimateId: string,
  actor: SessionUser,
  message: string
) {
  const recipients = (await collaboratorIds(estimateId)).filter((id) => id !== actor.id);
  for (const userId of recipients) {
    const existing = await prisma.notification.findFirst({
      where: { userId, estimateId, actorId: actor.id, type: "change", readAt: null },
    });
    if (existing) {
      await prisma.notification.update({
        where: { id: existing.id },
        data: { message, createdAt: new Date() },
      });
    } else {
      await notify({ userId, type: "change", message, estimateId, actorId: actor.id });
    }
  }
}

export async function recordChange(
  estimateId: string,
  actor: SessionUser,
  label: string,
  opts?: { forceNew?: boolean }
) {
  const estimate = await getEstimateSnapshot(estimateId);
  if (!estimate) return;
  const snapshot = JSON.stringify(estimate);

  const latest = await prisma.estimateRevision.findFirst({
    where: { estimateId },
    orderBy: { updatedAt: "desc" },
  });

  const canCoalesce =
    !opts?.forceNew &&
    latest &&
    latest.userId === actor.id &&
    Date.now() - latest.updatedAt.getTime() < COALESCE_MS;

  if (canCoalesce) {
    const changes: string[] = JSON.parse(latest.changes);
    if (changes[changes.length - 1] !== label) changes.push(label);
    if (changes.length > MAX_LABELS_PER_REVISION) {
      changes.splice(0, changes.length - MAX_LABELS_PER_REVISION);
    }
    await prisma.estimateRevision.update({
      where: { id: latest.id },
      data: { snapshot, changes: JSON.stringify(changes) },
    });
  } else {
    await prisma.estimateRevision.create({
      data: { estimateId, userId: actor.id, snapshot, changes: JSON.stringify([label]) },
    });
  }

  await notifyCollaboratorsOfChange(
    estimateId,
    actor,
    `${actor.name} made changes to "${estimate.name}"`
  );
}
