import { prisma } from "@/lib/prisma";

export const defaultCompanyName = "Campbell Tech Services Ltd";
export async function getCompanyProfileSummary() {
  try {
    return await prisma.companyProfile.findUnique({ where: { companyId: 1 }, select: { name: true, address: true, phone: true, email: true, whatsappNumber: true, whatsappMessage: true } });
  } catch { return null; }
}
export async function getWebsiteContent() {
  try {
    return await prisma.websiteContent.findUnique({ where: { id: 1 }, select: { headline: true, introduction: true, about: true, services: true, logoData: true, heroData: true } });
  } catch { return null; }
}
