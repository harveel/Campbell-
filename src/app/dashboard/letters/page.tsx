import { prisma } from "@/lib/prisma";
import { requireSectionAccess } from "@/lib/prototype-auth";
import { defaultCompanyName } from "@/lib/company-profile";
import LetterWriter from "./letter-writer";

export default async function LetterTemplatePage() {
  const session = await requireSectionAccess("letters");
  const company = await prisma.companyProfile.findUnique({
    where: { companyId: 1 },
    select: { name: true, address: true, email: true, phone: true, taxInformation: true },
  });
  return <main className="dashboard-main">
    <header className="page-title"><div><p className="eyebrow">Company documents</p><h1>Letter template</h1><p className="dashboard-note">Write beneath the Campbell letterhead and download a Word or PDF copy.</p></div></header>
    <LetterWriter draftKey={`campbell-letter-draft-${session.userId}`} company={{
      name: company?.name || defaultCompanyName,
      address: company?.address || "",
      email: company?.email || "",
      phone: company?.phone || "",
      taxInformation: company?.taxInformation || "",
    }} />
  </main>;
}
