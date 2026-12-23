# Deployment

The existing deployment scripts build the public site and staff portal as separate Next.js services. Configure PostgreSQL and use private values for `PROTOTYPE_ADMIN_EMAIL`, `PROTOTYPE_ADMIN_PASSWORD` and `PROTOTYPE_SESSION_SECRET`. Set the public and portal URLs in `PUBLIC_SITE_URL` and `STAFF_PORTAL_URL`, run `npm run db:deploy` before deployment, then seed the company profile with `npm run db:seed`.

For local development, see [README.md](README.md). The seeded workspace contains no fictional customer or construction project records. The owner can add company content and publish real projects through the staff portfolio editor after sign-in.

Configure HTTPS, persistent PostgreSQL and strong staff credentials at the hosting provider before accepting enquiries or using the finance workspace publicly.
