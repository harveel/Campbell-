# Campbell Tech Services Ltd

A contractor company website and staff workspace for building and construction.

## Local development

Install Node.js 20 or newer and start Docker Desktop. Run these commands from the project folder:

```powershell
npm.cmd install
docker run -d --name campbell-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=sitesite -p 127.0.0.1:5434:5432 -v campbell-pgdata:/var/lib/postgresql/data postgres:16
```

For later sessions, start the existing database with `docker start campbell-db`. Then run:

```powershell
npm.cmd run db:deploy
npm.cmd run db:seed
npm.cmd run dev:both
```

The public website runs at http://localhost:3002 and the staff portal at http://localhost:3001. The seed does not insert example customers or projects.

A local `.env` is created on first setup with a private generated staff password and session secret. Read the password on your own computer with `Get-Content .env`. Use the `PROTOTYPE_ADMIN_EMAIL` and `PROTOTYPE_ADMIN_PASSWORD` values shown there to sign in. Keep `.env` private.

## Manage website content

Sign in at http://localhost:3001/login. The portfolio section contains a text editor for the company name, phone, email, address, homepage headline, introduction, about text and services. Replace the logo or homepage photo there. Published projects support editable details and uploads for photos, video, audio and PDF documents. You can hide or restore individual project media.

The website enquiry form adds submitted enquiries to the staff workspace. Company details also appear in quotation and invoice exports.

The staff portal keeps the existing customers, enquiries, quotations, invoices, receipts, analytics, reports and settings. School payment templates and Findings have been removed from the active portal navigation and reports.

## Checks

`npm.cmd run typecheck`, `npm.cmd run lint` and `npm.cmd run db:validate` pass. The end-to-end smoke check applies migrations and verifies the public website, portfolio, staff login and database health.
