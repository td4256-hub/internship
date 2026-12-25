# Development status

## Foundation milestones

| Item | Status | Evidence |
| --- | --- | --- |
| SETUP-01: Supabase project created | Reported complete | Existing hosted project per project brief; no credentials supplied here |
| SETUP-02: Team access configured | Reported complete | Team access per project brief; not independently verified |
| SETUP-03: Repository and folder structure | Implemented and inspected | Client, server, docs and workflow directories prepared with tracked placeholders |
| SETUP-04: Client and server initialization | Implemented and tested | React/Vite/Tailwind app, Express health API and local proxy |
| SETUP-05: Supabase connectivity and environment configuration | Implemented and tested | Shared Supabase CA, verified TLS, live transaction pooler connection and read-only query |

## Verification

- Dependency installation and lockfile generation: passed.
- Client and server production builds: passed.
- TypeScript and ESLint checks: passed.
- API test: passed (1 source test).
- Development servers: started successfully; direct health route and Vite proxy both returned `{ "status": "ok" }`.
- npm audit: zero vulnerabilities after Vitest upgrade.
- Database check: live `SELECT 1` passed through the Supabase transaction pooler on port 6543 with CA and hostname verification enabled.
- Compiled production database configuration: bundled CA loaded and live `SELECT 1` passed.
- Connection string inspected for SSL query parameters: none present; future conflicting SSL parameters are rejected.
- After certificate integration: builds, lint, TypeScript checks and API test passed.
- No local database service or dependency is required. Local environment files are ignored by Git.
- SETUP-06 execution: original ten migrations plus forward-only stock correction 011 applied. Live catalog: 24 application tables, 46 FKs, 52 checks, 16 unique constraints, 24 PKs, 67 indexes, 5 restricted RLS policies. Existing automated suite: 6 tests passed; rollback-only integration suite: 21 tests passed; status shows 11 applied and 0 pending; replay applied 0. Zero synthetic application rows remain. Builds, lint, type checks, connectivity, API health and frontend proxy passed. Full limits are recorded in `docs/database/round-2-report.md`.

## Remaining work

- The project has no Auth users. Positive tests requiring an Auth-linked application user remain pending; no Supabase-managed Auth record was changed for testing.
- `vhir_runtime` is a no-login, no-bypass-RLS role without business grants. A separate runtime login, approved grants and server-side authorization are required before business APIs.
- Business policies listed in `docs/database/schema-mapping.md` remain open.

## Upcoming milestones

- SETUP-06 database foundation applied to shared development Supabase; continue Auth-linked positive and business transaction verification in an approved isolated environment.
- Prepare restricted runtime credentials and business APIs only after access and policy review.
- Implement authentication and RBAC, then approved ERP modules and final UI in separate milestones.
