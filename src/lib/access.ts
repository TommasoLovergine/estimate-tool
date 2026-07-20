import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";

// view: owner, admin, any member. edit: owner, admin, editor member. manage: owner, admin (sharing, delete).
export type AccessLevel = "view" | "edit" | "manage";

export async function canAccessEstimate(
  user: SessionUser,
  estimateId: string,
  level: AccessLevel
): Promise<boolean> {
  if (user.role === "admin") return true;
  const estimate = await prisma.estimate.findUnique({
    where: { id: estimateId },
    select: {
      ownerId: true,
      members: { where: { userId: user.id }, select: { role: true } },
    },
  });
  if (!estimate) return false;
  // ownerId null only for pre-auth legacy rows: treat as accessible
  if (estimate.ownerId === user.id || estimate.ownerId === null) return true;
  const memberRole = estimate.members[0]?.role;
  if (!memberRole) return false;
  if (level === "manage") return false;
  if (level === "edit") return memberRole === "editor";
  return true;
}

// Prisma where-clause limiting an estimate list to what the user can see
export function estimateAccessWhere(user: SessionUser) {
  if (user.role === "admin") return {};
  return {
    OR: [
      { ownerId: user.id },
      { ownerId: null },
      { members: { some: { userId: user.id } } },
    ],
  };
}

export async function estimateIdFromMilestone(id: string) {
  const m = await prisma.milestone.findUnique({ where: { id }, select: { estimateId: true } });
  return m?.estimateId ?? null;
}

export async function estimateIdFromActivity(id: string) {
  const a = await prisma.activity.findUnique({
    where: { id },
    select: { milestone: { select: { estimateId: true } } },
  });
  return a?.milestone.estimateId ?? null;
}

export async function estimateIdFromAllocation(id: string) {
  const al = await prisma.resourceAllocation.findUnique({
    where: { id },
    select: { activity: { select: { milestone: { select: { estimateId: true } } } } },
  });
  return al?.activity.milestone.estimateId ?? null;
}

export async function estimateIdFromBillingMilestone(id: string) {
  const b = await prisma.billingMilestone.findUnique({ where: { id }, select: { estimateId: true } });
  return b?.estimateId ?? null;
}

export async function estimateIdFromLicense(id: string) {
  const l = await prisma.licenseItem.findUnique({ where: { id }, select: { estimateId: true } });
  return l?.estimateId ?? null;
}
