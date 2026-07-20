import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const roles = [
    { name: "Project Manager", dailyRate: 900 },
    { name: "Senior Consultant", dailyRate: 800 },
    { name: "Consultant", dailyRate: 650 },
    { name: "Junior Consultant", dailyRate: 450 },
    { name: "Solution Architect", dailyRate: 1000 },
    { name: "Technical Lead", dailyRate: 850 },
  ];

  for (const role of roles) {
    await prisma.roleType.upsert({
      where: { name: role.name },
      update: {},
      create: role,
    });
  }

  const adminEmail = process.env.ADMIN_EMAIL ?? "admin@example.com";
  const adminPassword = process.env.ADMIN_PASSWORD ?? "admin123";

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      name: "Administrator",
      passwordHash: await bcrypt.hash(adminPassword, 10),
      role: "admin",
    },
  });

  // Legacy estimates created before auth existed get assigned to the admin
  const orphans = await prisma.estimate.updateMany({
    where: { ownerId: null },
    data: { ownerId: admin.id },
  });

  console.log("Seed complete — default roles created.");
  console.log(`Admin user: ${adminEmail} (password: ${adminPassword === "admin123" ? "admin123 — change it after first login" : "from ADMIN_PASSWORD env"})`);
  if (orphans.count > 0) console.log(`${orphans.count} existing estimate(s) assigned to admin.`);
}

main().finally(() => prisma.$disconnect());
