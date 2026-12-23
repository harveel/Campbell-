import Link from "next/link";
import { CompanyBrand } from "@/components/company-brand";
import { ThemeToggle } from "@/components/theme-toggle";
export function PublicSiteHeader() {
  return <header className="site-header">
    <Link className="brand site-brand" href="/" aria-label="Campbell home"><CompanyBrand /></Link>
    <nav className="main-nav" aria-label="Main navigation"><Link href="/#home">Home</Link><Link href="/#about">About Us</Link><Link href="/#services">Our Services</Link><Link href="/portfolio">Projects Portfolio</Link><Link href="/#process">Our Process</Link><Link href="/#contact">Contact Us</Link></nav>
    <ThemeToggle />
  </header>;
}
