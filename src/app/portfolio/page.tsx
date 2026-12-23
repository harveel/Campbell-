import type { Metadata } from "next";
import Link from "next/link";
import { PublicSiteHeader } from "@/components/public-site-header";
import { CompanyBrand } from "@/components/company-brand";
import { WebsiteVisitTracker } from "@/components/website-visit-tracker";
import { WhatsAppButton } from "@/components/whatsapp-button";
import { PublicMediaGallery } from "@/components/public-media-gallery";
import { listPublicMedia, mediaFolders } from "@/lib/public-media";
import { getPortfolioMediaKind } from "@/lib/portfolio-media";
import { prisma } from "@/lib/prisma";
import { getCompanyProfileSummary, defaultCompanyName } from "@/lib/company-profile";
import { constructionStages } from "@/lib/construction-stages";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Portfolio", description: "Building and construction project portfolio." };
export default async function PortfolioPage() {
  const [projects, gallery, company] = await Promise.all([
    prisma.portfolioProject.findMany({ where: { isPublished: true }, orderBy: { createdAt: "desc" }, include: { media: { where: { isActive: true }, select: { id: true, filename: true, mimeType: true, altText: true } } } }).catch(() => []),
    listPublicMedia(mediaFolders.campbell), getCompanyProfileSummary(),
  ]);
  return <div className="site-shell campbell-site"><WebsiteVisitTracker /><WhatsAppButton /><PublicSiteHeader />
    <main className="portfolio-main"><p className="eyebrow">Projects and portfolio</p><h1>Our portfolio</h1>
      <section className="construction-story" aria-labelledby="construction-story-title">
        <p className="eyebrow">From the ground up</p><h2 id="construction-story-title">Our construction story</h2>
        <p className="construction-story-intro">A chronological look at the work shown in Campbell Tech Services’ supplied project photographs, from early site preparation to a completed residence.</p>
        <div className="construction-stage-grid">{constructionStages.map((stage) => <figure className="construction-stage-card" key={stage.number}>
          <div className="construction-stage-image"><img src={stage.image} alt={stage.alt} loading="lazy" /></div>
          <figcaption><span className="construction-stage-number">Stage {stage.number}</span><h3>{stage.title}</h3><p>{stage.description}</p></figcaption>
        </figure>)}</div>
      </section>
      {projects.length === 0 && <p className="portfolio-intro">Project entries will appear here when published.</p>}
      <div className="live-project-grid">{projects.map(project => <article className="live-project-card" key={project.id}>
        <div className="live-project-meta"><span>{project.category}</span>{project.completionYear && <span>{project.completionYear}</span>}</div>
        <h2>{project.title}</h2><p style={{whiteSpace:"pre-wrap"}}>{project.summary}</p>{project.location && <span>{project.location}</span>}
        <div className="portfolio-project-media">{project.media.map(media => {
          const href = "/portfolio-media/" + media.id;
          const kind = getPortfolioMediaKind(media.mimeType || "");
          return <figure className="portfolio-project-media-item" key={media.id}>
            {kind === "image" ? <a href={href} target="_blank" rel="noreferrer"><img src={href} alt={media.altText || media.filename} /></a> :
             kind === "video" ? <video src={href} controls preload="metadata" /> :
             kind === "audio" ? <audio src={href} controls preload="metadata" /> :
             <a href={href} target="_blank" rel="noreferrer">View document  &#8594; </a>}
            <figcaption>{media.filename}</figcaption>
          </figure>;
        })}</div>
      </article>)}</div>
      <PublicMediaGallery items={gallery} title="Company gallery" description="Supplied company photographs." />
    </main><footer className="site-footer"><CompanyBrand /><span>{company?.name || defaultCompanyName}</span><Link href="/#contact">Contact us  &#8594; </Link></footer>
  </div>;
}
