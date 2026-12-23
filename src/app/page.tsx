import Link from "next/link";
import { PublicSiteHeader } from "@/components/public-site-header";
import { CompanyBrand } from "@/components/company-brand";
import { WebsiteVisitTracker } from "@/components/website-visit-tracker";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { getCompanyProfileSummary, getWebsiteContent, defaultCompanyName } from "@/lib/company-profile";
import { constructionProcess, constructionServices } from "@/lib/construction-stages";
import { submitWebsiteEnquiry } from "./actions";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: PageProps<"/">) {
  const [params, company, content] = await Promise.all([searchParams, getCompanyProfileSummary(), getWebsiteContent()]);
  const name = company?.name || defaultCompanyName;
  const services = (content?.services || "").split("\n").map((service) => service.trim()).filter(Boolean);
  const displayedServices = services.length ? services : constructionServices;
  const about = content?.about || "Campbell Tech Services Ltd is a construction and building-solutions company established in 2014. We transform ideas, land and architectural plans into practical, durable structures through careful planning, site preparation, material coordination, structural development and project supervision.";
  return <div className="site-shell campbell-site">
    <WebsiteVisitTracker /><WhatsAppButton /><PublicSiteHeader />
    <main id="top">
      <section className="campbell-hero" id="home">
        <div className="campbell-hero-copy"><p className="eyebrow">Building &amp; construction · Established 2014</p>
          <h1>{content?.headline || "We Build Dreams"}</h1>
          <p className="campbell-intro">{content?.introduction || "From site preparation and foundations to structural works and completed homes, Campbell Tech Services helps turn development plans into lasting spaces."}</p>
          <div className="hero-actions"><Link className="button button-primary" href="/portfolio">Explore portfolio  &#8594; </Link><a className="button campbell-outline" href="#contact">Contact us</a></div>
          <div className="campbell-hero-rule" /><span className="campbell-hero-name">{name}</span>
        </div>
        <div className="campbell-hero-photo"><img src={content?.heroData ? "/site-media/hero" : "/campbell-hero.jpeg"} alt="Campbell Tech Services building and construction work" /></div>
      </section>
      <section className="campbell-section" id="about"><div className="campbell-section-label">01 / About us</div><h2>Building with purpose. Delivering with integrity.</h2>
        <p className="campbell-prose">{about}</p>
        <p className="campbell-prose">Every successful building begins long before the first wall goes up. We value practical site experience, responsible project coordination, quality workmanship and structures that serve for generations.</p>
        <div className="campbell-company"><CompanyBrand /><strong>{name}</strong><span>We Build Dreams</span></div>
      </section>
      <section className="campbell-section campbell-services" id="services"><div className="campbell-section-label">02 / Our services</div><h2>Building &amp; construction solutions</h2>
        <div className="campbell-service-grid">{displayedServices.map((service, i) => <article key={i}><span>{String(i + 1).padStart(2, "0")}</span><p>{service}</p></article>)}</div>
      </section>
      <section className="campbell-section campbell-projects" id="portfolio"><div className="campbell-section-label">03 / Projects portfolio</div><h2>From the ground up</h2>
        <p className="campbell-prose">Follow the construction story through site preparation, material delivery, foundation works, structural development and a completed residence.</p>
        <Link className="text-link" href="/portfolio">View the construction portfolio  &#8594; </Link>
      </section>
      <section className="campbell-section campbell-process" id="process"><div className="campbell-section-label">04 / Our process</div><h2>A clear path from plan to handover</h2>
        <div className="campbell-process-grid">{constructionProcess.map((step, index) => <article key={step.title}><span>{String(index + 1).padStart(2, "0")}</span><h3>{step.title}</h3><p>{step.description}</p></article>)}</div>
      </section>
      <section className="campbell-section" id="contact"><div className="campbell-section-label">05 / Contact us</div><h2>Let’s build your dream</h2>
        <p className="campbell-prose">Planning a new development, preparing a construction site or looking for a dependable building partner? Let’s discuss your project.</p>
        <div className="campbell-contact-grid"><div className="contact-details">
          <p>{company?.address || "Utawala, Opposite Roseville Heights, 100 m behind Oil Max Petrol Station"}</p>
          <a href={"mailto:" + (company?.email || "Campbelltechservice@gmail.com")}>{company?.email || "Campbelltechservice@gmail.com"}</a>
          <a href={"tel:" + (company?.phone || "+254757773418")}>{company?.phone || "0757 773 418 / 0726 926 400"}</a>
        </div>
        <div className="contact-form-wrap">{params.contact === "sent" ? <p role="status">Thank you. Your enquiry has been sent.</p> :
          <form action={submitWebsiteEnquiry} className="contact-form">
            {params.contact === "invalid" && <p role="alert">Check the required fields.</p>}
            {params.contact === "failed" && <p role="alert">Your enquiry could not be saved. Please try again.</p>}
            <label>Name<input name="name" autoComplete="name" minLength={2} maxLength={120} required /></label>
            <label>Email<input name="email" type="email" autoComplete="email" /></label>
            <label>Phone<input name="phone" type="tel" maxLength={40} /></label>
            <label>Project details<textarea name="message" minLength={10} maxLength={2000} rows={4} required /></label>
            <label className="website-honeypot" aria-hidden="true">Leave empty<input name="website" tabIndex={-1} /></label>
            <button className="button button-primary" type="submit">Send enquiry  &#8594; </button>
          </form>}</div></div>
      </section>
    </main>
    <footer className="site-footer"><CompanyBrand /><span>{name}</span><Link href="/portfolio">Portfolio  &#8594; </Link></footer>
  </div>;
}

