# MAU-RIMS

Mekdela Amba University Research Information Management System: a React/Vite client and Express/Drizzle API backed by Neon PostgreSQL.

## What is implemented

- Public landing page, researcher self-registration, sign-in/out, JWT session cookie, password recovery by SMTP email, profile/password management, protected application routes, and role-based API permissions.
- PostgreSQL tables for users, researcher profiles, university organization units, priority areas, proposals/reviews, ethics applications, projects/milestones/progress, funding opportunities/grant applications, budgets/expenditures, documents, publications, collaborations, announcements, notifications, activities, audit logs, and system settings.
- Normalized PostgreSQL relationships for project members and proposal, ethics, and grant workflow history; UUID identifiers and parameterized Drizzle queries.
- Paginated and searchable record APIs, dashboards, assigned proposal reviewers and staged approvals, ethics decisions/certificates, notifications, document upload/download/version history, and summary PDF/Excel/CSV reporting.
- Responsive application shell and pages for proposals, projects, researchers, publications, ethics, budgets, departments, research areas, collaborations, progress reports, documents, reports, and proposal workflow configuration.

This is a working application foundation, not a certified production deployment. Institutional workflows and financial approval policies must be validated, object storage and automated backups must be configured for production, and the system still needs an institutional privacy and security assessment. Email-based password recovery requires SMTP configuration. Do not use it for sensitive production research data until those controls are reviewed.

## Requirements

- Node.js 20 or later and npm
- Neon PostgreSQL `DATABASE_URL`

## Local setup

1. Copy `server/.env.example` to `server/.env` and set `DATABASE_URL` to the Neon connection string, a random `JWT_SECRET` of at least 32 characters, and the allowed `CLIENT_ORIGIN`. Neon CLI may also provide a root `.env.local`, which the backend reads without exposing it to Vite. To enable password recovery, also set `CLIENT_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Never put backend secrets in the client environment.
2. Install dependencies from the repository root:

   ```powershell
   npm install
   npm install --prefix server
   npm install --prefix client
   ```

3. Configure the initial administrator in `server/.env`:

   ```dotenv
   ADMIN_NAME=System Administrator
   ADMIN_EMAIL=admin@example.edu
   ADMIN_PASSWORD=use-a-unique-password-of-at-least-12-characters
   ```

4. Apply the PostgreSQL schema before starting the API:

   ```powershell
   npm run db:migrate --prefix server
   ```

5. Create the first administrator:

   ```powershell
   npm run create-admin --prefix server
   ```

6. Start both applications from the root:

   ```powershell
   npm run dev
   ```

   The frontend runs at `http://localhost:5173`; the API and database health checks are `http://localhost:5000/api/health` and `http://localhost:5000/api/db/health`.
   Run this command once per workspace. The backend watcher monitors only server application source files. Starting it again reuses the existing MAU-RIMS API without creating another backend watcher. If another process owns port 5000, startup reports the conflict without stopping it.

7. (Optional) Create the two campus records and default priority areas. This is safe to rerun:

   ```powershell
   npm run seed-reference --prefix server
   ```

   For clearly labeled campus demonstration records, run `npm run seed:demo-campuses --prefix server`. This inserts only the two `DEMO-*` campus codes and does not overwrite existing records. With the API running, verify campus create/read/update/delete against PostgreSQL using `npm run verify:campus-crud --prefix server`; the smoke test removes its temporary user and campus afterward.

8. (Optional) Copy `client/.env.example` to `client/.env.local` and set `VITE_API_URL` if the API is not at `http://localhost:5000/api`.

9. Run the backend unit and API smoke tests:

   ```powershell
   npm test --prefix server
   ```

To import existing MongoDB data, set `MONGODB_URI` only in the backend environment and run `npm run migrate:mongodb --prefix server` once the PostgreSQL migrations are applied. The importer opens MongoDB for reads only, maps legacy ObjectIds to deterministic UUIDs, upserts records so reruns do not duplicate them, and checks migrated ID counts. It skips unmapped empty collections and aborts before writing if any unmapped collection contains records. Do not remove the source MongoDB data. The importer uses a development-only MongoDB driver; the production application uses PostgreSQL only.

For frontend deployments, set `VITE_API_URL` to the backend API base URL at build time. Set the backend `CLIENT_ORIGIN` to the exact deployed frontend origin. Configure a persistent upload volume or external storage before hosting documents on an ephemeral platform.

## API outline

- Authentication: `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me`
- Dashboard and reporting: `/api/dashboard`, `/api/reports/summary`
- Public portal summary: `GET /api/public/summary` (published announcements and public research records only)
- Resource collections: `/api/proposals`, `/api/projects`, `/api/researchers`, `/api/publications`, `/api/ethicsApplications`, `/api/progressReports`, `/api/fundingOpportunities`, `/api/grantApplications`, `/api/budgets`, `/api/expenditures`, `/api/documents`, `/api/collaborations`, `/api/announcements`, `/api/notifications`, `/api/campuses`, `/api/colleges`, `/api/departments`, `/api/researchAreas`, `/api/milestones`, `/api/reviews`, `/api/activities`, `/api/auditLogs`, `/api/systemSettings`
- Researcher profile records: `GET /api/researchers/:id/profile`; authorized researcher account picker: `GET /api/researchers/accounts`
- Proposal workflow actions: `POST /api/proposals/:id/submit`, `POST /api/proposals/:id/assign`, and `POST /api/proposals/:id/review`
- Grant workflow actions: `POST /api/grantApplications/:id/submit` and `POST /api/grantApplications/:id/review`
- Proposal reviewer roles: `GET /api/workflow/proposals` and super-admin-only `PUT /api/workflow/proposals`; super administrators and directorate administrators remain emergency reviewers.
- Password recovery: `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`; profile: `PATCH /api/auth/profile`, `POST /api/auth/change-password`
- Report exports: `GET /api/reports/export/pdf` and `GET /api/reports/export/xlsx`
- Document upload and download: `POST /api/documents` (multipart field `file`) and `GET /api/documents/:id/download`
- User administration: `GET/POST /api/users`, `PATCH/DELETE /api/users/:id`

List routes accept `page`, `limit`, `search`, and (where relevant) `status`, `sort`, and `order` query parameters. Authorization is enforced on the API; hiding a UI control is not treated as an access control.

## Initial role setup

Public registration always creates a `principal_investigator`; it cannot choose an elevated role. Use the super administrator account to create accounts and assign roles through the user administration API. The user API is restricted to administrators.

## Deployment notes

- Keep `.env` files and secrets out of source control.
- Require HTTPS in production; the authentication cookie is marked `Secure` when `NODE_ENV=production`.
- Use a Neon PostgreSQL connection string with SSL, keep it in the backend environment, and configure Neon backups/retention for the production branch.
- Set an explicit production `CLIENT_ORIGIN`, rate-limit and monitor the API, and use managed private object storage for uploaded documents.
- Provision backups, retention, access reviews, and incident-response procedures according to university policy.
