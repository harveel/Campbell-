import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

if (!process.env.PROTOTYPE_ADMIN_EMAIL) {
  throw new Error("Set PROTOTYPE_ADMIN_EMAIL in .env before seeding the database.");
}

const adminEmail = process.env.PROTOTYPE_ADMIN_EMAIL.toLowerCase();

async function main() {
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: { name: "Campbell Administrator", email: adminEmail },
    update: { name: "Campbell Administrator" },
  });

  const role = await prisma.role.upsert({ where: { name: "Prototype administrator" }, create: { name: "Prototype administrator", description: "Local prototype role; replace with agreed production access rules." }, update: {} });
  await prisma.userRole.upsert({ where: { userId_roleId: { userId: admin.id, roleId: role.id } }, create: { userId: admin.id, roleId: role.id }, update: {} });

  const permissions = ["customers.read", "customers.write", "documents.read", "documents.write"];
  for (const key of permissions) {
    const permission = await prisma.permission.upsert({ where: { key }, create: { key, description: `Prototype permission: ${key}` }, update: {} });
    await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } }, create: { roleId: role.id, permissionId: permission.id }, update: {} });
  }

  await prisma.companySettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  await prisma.companyProfile.upsert({
    where: { companyId: 1 },
    create: { companyId: 1, name: "Campbell Tech Services Ltd", address: "Utawala, Opposite Roseville Heights, 100 m behind Oil Max Petrol Station", email: "campbelltechservice@gmail.com", phone: "0757 773 418 / 0726 926 400" },
    update: { name: "Campbell Tech Services Ltd", address: "Utawala, Opposite Roseville Heights, 100 m behind Oil Max Petrol Station", email: "campbelltechservice@gmail.com", phone: "0757 773 418 / 0726 926 400" },
  });
  await prisma.documentSettings.upsert({ where: { companyId: 1 }, create: { companyId: 1, quotePrefix: "QUO", invoicePrefix: "INV", receiptPrefix: "REC", defaultTaxRate: 0, quoteValidityDays: 30, terms: "Prototype terms — replace before use." }, update: {} });
  await prisma.branding.upsert({ where: { companyId: 1 }, create: { companyId: 1 }, update: {} });
  await prisma.websiteAppearance.upsert({ where: { companyId: 1 }, create: { companyId: 1 }, update: {} });

  console.info("Campbell workspace initialized. No customer or project records were seeded.");
}

main().catch((error) => {
  console.error("Could not seed the prototype database.", error);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
