import { notFound } from "next/navigation";
import Link from "next/link";
import { PublicSiteHeader } from "@/components/public-site-header";
import { CompanyBrand } from "@/components/company-brand";
import { WebsiteVisitTracker } from "@/components/website-visit-tracker";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { getWebsiteContent, getCompanyProfileSummary, defaultCompanyName } from "@/lib/company-profile";
export const dynamic = "force-dynamic";
export default async function SolutionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [content, company] = await Promise.all([getWebsiteContent(), getCompanyProfileSummary()]);
  const services = (content?.services || "").split("\n").map(s => s.trim()).filter(Boolean);
  const index = Number(slug) - 1;
  if (!/^[1-9]\d*$/.test(slug) || !services[index]) notFound();
  return <div className="site-shell campbell-site"><WebsiteVisitTracker /><WhatsAppButton /><PublicSiteHeader />
    <main className="campbell-section"><p className="eyebrow">Services</p><h1>{services[index]}</h1>
      <Link className="button button-primary" href="/#contact">Discuss your project</Link>
      <p><Link className="text-link" href="/#services">Back to services</Link></p>
    </main><footer className="site-footer"><CompanyBrand /><span>{company?.name || defaultCompanyName}</span></footer>
  </div>;
}
