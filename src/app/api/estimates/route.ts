import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { estimateAccessWhere } from "@/lib/access";
import { unauthorized } from "@/lib/api-auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const estimates = await prisma.estimate.findMany({
    where: estimateAccessWhere(user),
    include: {
      milestones: {
        include: {
          activities: {
            include: { allocations: { include: { roleType: true } } },
            orderBy: { order: "asc" },
          },
        },
        orderBy: { order: "asc" },
      },
      licenses: true,
      template: { select: { id: true, name: true } },
      owner: { select: { id: true, name: true } },
      members: { include: { user: { select: { id: true, name: true, email: true } } } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return NextResponse.json(estimates);
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const body = await req.json();
  const { name, client, description, templateId } = body;

  let milestoneData: { name: string; order: number }[] = [];

  if (templateId) {
    const tpl = await prisma.template.findUnique({
      where: { id: templateId },
      include: {
        estimates: {
          take: 1,
          orderBy: { updatedAt: "desc" },
          include: {
            milestones: {
              include: {
                activities: { include: { allocations: true }, orderBy: { order: "asc" } },
              },
              orderBy: { order: "asc" },
            },
          },
        },
      },
    });
    if (tpl?.estimates[0]) {
      const srcEstimate = tpl.estimates[0];
      const estimate = await prisma.estimate.create({
        data: {
          name,
          client,
          description,
          ownerId: user.id,
          templateId,
          milestones: {
            create: srcEstimate.milestones.map((m) => ({
              name: m.name,
              order: m.order,
              activities: {
                create: m.activities.map((a) => ({
                  name: a.name,
                  description: a.description,
                  order: a.order,
                  allocations: {
                    create: a.allocations.map((al) => ({
                      days: al.days,
                      roleTypeId: al.roleTypeId,
                    })),
                  },
                })),
              },
            })),
          },
        },
        include: {
          milestones: {
            include: { activities: { include: { allocations: { include: { roleType: true } } } } },
          },
          licenses: true,
        },
      });
      return NextResponse.json(estimate, { status: 201 });
    }
  }

  const DEFAULT_MILESTONES = [
    "Assessment",
    "Design",
    "Deploy",
    "Pilot",
    "Test",
    "Rollout",
    "Knowledge Transfer",
  ];
  milestoneData = DEFAULT_MILESTONES.map((name, i) => ({ name, order: i }));

  const estimate = await prisma.estimate.create({
    data: {
      name,
      client,
      description,
      ownerId: user.id,
      templateId: templateId || null,
      milestones: { create: milestoneData },
    },
    include: {
      milestones: {
        include: { activities: { include: { allocations: { include: { roleType: true } } } } },
        orderBy: { order: "asc" },
      },
      licenses: true,
    },
  });
  return NextResponse.json(estimate, { status: 201 });
}
