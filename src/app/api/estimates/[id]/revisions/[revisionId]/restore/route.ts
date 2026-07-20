import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireEstimateAccess } from "@/lib/api-auth";
import { recordChange } from "@/lib/activity";

type Snapshot = {
  name: string;
  client: string;
  description: string | null;
  notes: string | null;
  status: string;
  startDate: string | null;
  milestones: {
    name: string;
    order: number;
    activities: {
      name: string;
      description: string | null;
      order: number;
      isOptional: boolean;
      ganttOffset: number | null;
      ganttDuration: number | null;
      allocations: { days: number; roleTypeId: string }[];
    }[];
  }[];
  licenses: {
    partner: string;
    product: string;
    isOptional: boolean;
    quantity: number;
    unitPrice: number;
    margin: number;
  }[];
  billingMilestones: {
    name: string;
    description: string | null;
    percentage: number | null;
    fixedAmount: number | null;
    dueDate: string | null;
    order: number;
  }[];
};

export async function POST(
  _: NextRequest,
  { params }: { params: Promise<{ id: string; revisionId: string }> }
) {
  const { id: estimateId, revisionId } = await params;
  const auth = await requireEstimateAccess(estimateId, "edit");
  if (auth instanceof NextResponse) return auth;
  const user = auth;

  const revision = await prisma.estimateRevision.findUnique({
    where: { id: revisionId, estimateId },
  });
  if (!revision) return NextResponse.json({ error: "Revision not found" }, { status: 404 });

  const snap: Snapshot = JSON.parse(revision.snapshot);

  // Allocations referencing role types deleted since the snapshot are skipped
  const roleTypes = await prisma.roleType.findMany({ select: { id: true } });
  const validRoleIds = new Set(roleTypes.map((r) => r.id));

  await prisma.$transaction([
    prisma.milestone.deleteMany({ where: { estimateId } }),
    prisma.licenseItem.deleteMany({ where: { estimateId } }),
    prisma.billingMilestone.deleteMany({ where: { estimateId } }),
    prisma.estimate.update({
      where: { id: estimateId },
      data: {
        name: snap.name,
        client: snap.client,
        description: snap.description,
        notes: snap.notes,
        status: snap.status,
        startDate: snap.startDate,
        milestones: {
          create: snap.milestones.map((m) => ({
            name: m.name,
            order: m.order,
            activities: {
              create: m.activities.map((a) => ({
                name: a.name,
                description: a.description,
                order: a.order,
                isOptional: a.isOptional,
                ganttOffset: a.ganttOffset,
                ganttDuration: a.ganttDuration,
                allocations: {
                  create: a.allocations
                    .filter((al) => validRoleIds.has(al.roleTypeId))
                    .map((al) => ({ days: al.days, roleTypeId: al.roleTypeId })),
                },
              })),
            },
          })),
        },
        licenses: {
          create: snap.licenses.map((l) => ({
            partner: l.partner,
            product: l.product,
            isOptional: l.isOptional,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            margin: l.margin,
          })),
        },
        billingMilestones: {
          create: snap.billingMilestones.map((b) => ({
            name: b.name,
            description: b.description,
            percentage: b.percentage,
            fixedAmount: b.fixedAmount,
            dueDate: b.dueDate,
            order: b.order,
          })),
        },
      },
    }),
  ]);

  const restoredFrom = new Date(revision.updatedAt).toLocaleString("it-IT");
  await recordChange(estimateId, user, `Restored version of ${restoredFrom}`, { forceNew: true });

  return NextResponse.json({ ok: true });
}
