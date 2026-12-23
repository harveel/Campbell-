import { getCompanyProfileSummary, defaultCompanyName } from "@/lib/company-profile";
export async function CompanyBrand({ className = "" }: { className?: string }) {
  const profile = await getCompanyProfileSummary();
  return <img className={`company-logo ${className}`} src="/campbell-logo.png?v=20261223" alt={profile?.name || defaultCompanyName} />;
}
