import { setPortfolioMediaActive, updateWebsiteContent, updatePortfolioProject, addPortfolioProjectMedia, createPortfolioProject, deletePortfolioProject, deletePortfolioProjects, setPortfolioProjectPublished } from "@/app/dashboard/actions";
import { DeleteProjectForm } from "@/app/dashboard/portfolio/delete-project-form";
import { BulkDeleteProjects } from "@/app/dashboard/portfolio/bulk-delete-projects";
import { getCompanyProfileSummary, getWebsiteContent, defaultCompanyName } from "@/lib/company-profile";
import { prisma } from "@/lib/prisma";
import { requireSectionAccess } from "@/lib/prototype-auth";

export default async function PortfolioManagerPage({ searchParams }: PageProps<"/dashboard/portfolio">) {
  await requireSectionAccess("portfolio");
  const params = await searchParams;
  const [projects, company, content] = await Promise.all([prisma.portfolioProject.findMany({ orderBy: { createdAt: "desc" }, include: { media: { select: { id: true, filename: true, isActive: true } } } }), getCompanyProfileSummary(), getWebsiteContent()]);
  return <main className="dashboard-main">
    <header className="page-title"><div><p className="eyebrow">Website content</p><h1>Portfolio and website editor</h1><p className="dashboard-note">Edit the company profile, homepage content and media, then manage published projects.</p></div><a className="prototype-badge" href="/portfolio">View live page ↗</a></header>
    {params.created === "1" && <p className="notice" role="status">Project added to the portfolio.</p>}{params.media === "added" && <p className="notice" role="status">Project media uploaded.</p>}{params.updated === "1" && <p className="notice" role="status">Project publication status updated.</p>}{params.deleted && <p className="notice" role="status">{params.deleted} portfolio project{params.deleted === "1" ? "" : "s"} deleted.</p>}{params.error === "notfound" && <p className="notice notice-error" role="alert">That project no longer exists.</p>}{params.error === "invalid" && <p className="notice notice-error" role="alert">Check the project details and try again.</p>}{params.error === "media" && <p className="notice notice-error" role="alert">Upload up to 10 supported files with a combined size of 3 MB or less.</p>}
    {params.content === "saved" && <p className="notice" role="status">Website content published.</p>}
    {params.content === "invalid" && <p className="notice notice-error" role="alert">Check the website fields and try again.</p>}
    {params.content === "image" && <p className="notice notice-error" role="alert">Choose JPEG, PNG or WebP images up to 1.4 MB each.</p>}
    <section className="panel form-panel">
      <div className="panel-heading"><div><p className="eyebrow">Website content</p><h3>Company and website editor</h3></div></div>
      <form action={updateWebsiteContent} className="prototype-form">
        <label>Company name<input name="name" defaultValue={company?.name || defaultCompanyName} required maxLength={160} /></label>
        <label>Email<input name="email" type="email" defaultValue={company?.email || ""} /></label>
        <label>Phone<input name="phone" type="tel" defaultValue={company?.phone || ""} maxLength={40} /></label>
        <label>Address<textarea name="address" defaultValue={company?.address || ""} maxLength={300} /></label>
        <label>Homepage headline<input name="headline" defaultValue={content?.headline || "We Build Dreams"} required maxLength={160} /></label>
        <label>Homepage introduction<textarea name="introduction" defaultValue={content?.introduction || ""} maxLength={2000} rows={4} /></label>
        <label>About the company<textarea name="about" defaultValue={content?.about || ""} maxLength={10000} rows={6} /></label>
        <label>Services, one per line<textarea name="services" defaultValue={content?.services || ""} maxLength={10000} rows={5} /></label>
        <label>Replace logo<input name="logo" type="file" accept="image/png,image/jpeg,image/webp" /><small>Optional. Up to 1.4 MB.</small></label>
        <label>Replace homepage image<input name="hero" type="file" accept="image/png,image/jpeg,image/webp" /><small>Optional. Up to 1.4 MB.</small></label>
        <button className="dashboard-button" type="submit">Publish website content</button>
      </form>
    </section>
    <section className="panel table-panel">
      <div className="panel-heading"><div><p className="eyebrow">Website projects</p><h3>All projects</h3></div><BulkDeleteProjects action={deletePortfolioProjects} projectCount={projects.length} /></div>
      {projects.length === 0 ? <p className="empty-state">No projects added yet.</p> : <div className="table-scroll"><table className="portfolio-projects-table">
        <thead><tr><th>Select</th><th>Project</th><th>Category</th><th>Location</th><th>Year</th><th>Project media</th><th>Website</th></tr></thead>
        <tbody>{projects.map((project) => <tr key={project.id}>
          <td><input form="bulk-delete-projects" type="checkbox" name="projectIds" value={project.id} aria-label={`Select ${project.title}`} /></td><td>{project.title}<small className="table-subtext">{project.summary}</small></td><td>{project.category}</td><td>{project.location ?? "—"}</td><td>{project.completionYear ?? "—"}</td>
          <td><form action={addPortfolioProjectMedia} className="portfolio-media-upload-form"><input type="hidden" name="id" value={project.id} /><label>Upload files<input name="media" type="file" multiple accept="image/avif,image/gif,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,audio/webm,application/pdf" /></label><small>Up to 10 files, 48 MB total per upload.</small><button className="dashboard-button" type="submit">Upload media</button></form></td>
          <td><div className="portfolio-publish-controls"><form action={setPortfolioProjectPublished}><input type="hidden" name="id" value={project.id} /><input type="hidden" name="isPublished" value={String(!project.isPublished)} /><button className={`account-status ${project.isPublished ? "is-active" : "is-disabled"} project-publish-button`} type="submit">{project.isPublished ? "Published · unpublish" : "Draft · publish"}</button></form><details><summary>Edit project</summary><form action={updatePortfolioProject} className="prototype-form">
            <input type="hidden" name="id" value={project.id} />
            <label>Project name<input name="title" defaultValue={project.title} required minLength={3} maxLength={160} /></label>
            <label>Category<input name="category" defaultValue={project.category} required minLength={2} maxLength={160} /></label>
            <label>Location<input name="location" defaultValue={project.location || ""} maxLength={160} /></label>
            <label>Completion year<input name="completionYear" type="number" min="1980" max="2100" defaultValue={project.completionYear || ""} /></label>
            <label>Project summary<textarea name="summary" defaultValue={project.summary} required minLength={10} maxLength={2000} rows={4} /></label>
            <label>Add media<input name="media" type="file" multiple accept="image/*,video/*,audio/*,application/pdf" /></label>
            <label className="checkbox-label"><input type="checkbox" name="isPublished" defaultChecked={project.isPublished} /> Publish on website</label>
            <button className="dashboard-button" type="submit">Save project changes</button>
          </form>{project.media.map(media => <div key={media.id}><span>{media.filename}</span>
              <form action={setPortfolioMediaActive}><input type="hidden" name="projectId" value={project.id} /><input type="hidden" name="mediaId" value={media.id} /><input type="hidden" name="active" value={String(!media.isActive)} /><button type="submit" className="staff-action">{media.isActive ? "Hide media" : "Restore media"}</button></form>
            </div>)}
            </details><DeleteProjectForm action={deletePortfolioProject} projectId={project.id} projectTitle={project.title} /></div></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
    <section className="panel form-panel">
      <div className="panel-heading"><div><p className="eyebrow">New portfolio entry</p><h3>Add a completed project</h3></div></div>
      <form action={createPortfolioProject} className="prototype-form">
        <label>Project name<input name="title" required minLength={3} maxLength={160} /></label>
        <label>Category<input name="category" required minLength={2} maxLength={160} placeholder="Project category" /></label>
        <label>Location<input name="location" maxLength={160} /></label>
        <label>Completion year<input name="completionYear" type="number" min="1980" max="2100" /></label>
        <label className="finding-details-input">Project summary<textarea name="summary" rows={4} required minLength={10} maxLength={2000} /></label>
        <label className="finding-details-input">Project media (optional)<input name="media" type="file" multiple accept="image/avif,image/gif,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,audio/mp4,audio/mpeg,audio/ogg,audio/wav,audio/webm,application/pdf" /><small>Up to 10 photos, videos, audio files, or PDFs; 48 MB total per upload.</small></label>
        <label className="checkbox-label"><input type="checkbox" name="isPublished" defaultChecked /> Publish on the website</label>
        <div className="portfolio-form-actions"><button className="dashboard-button" type="submit">Save project</button><button className="dashboard-button portfolio-clear-button" type="reset">Discard draft</button></div>
      </form>
    </section>
  </main>;
}
