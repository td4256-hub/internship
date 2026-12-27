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

## AUTH-01–03 current status

- Supabase sign-in, session restoration, sign-out, protected route, bearer verification, active application user lookup, account management endpoints and deny-by-default permission middleware are implemented. A duplicate router discovered during browser sign-in was fixed.
- Migration 012 was applied with explicit authorization: 12 applied, 0 pending. Live schema check passed for 24 tables, 11 RLS policies, 46 FKs, 52 checks, 16 unique constraints, 24 PKs and 67 indexes. The restricted runtime login uses verified TLS, has `vhir_runtime` membership, and passed startup privilege checks. Its secret URL is only in ignored `server/.env`.
- The first owner Auth identity and matching active `business_owner` application user were created with user authorization. Restricted runtime lookup confirms `users.read`, `users.create` and `users.manage`. The user confirmed live browser sign-in, `/auth/me` returning `business_owner`, authenticated `/users` returning 200, and sign-out redirecting to `/sign-in`. No browser session token was shared with this workspace.
- Build, lint, typecheck, migration validation and 13 local tests passed. Local tests mock Auth; they are distinct from live browser checks. The server Auth Admin key is not yet configured, so account invitations are not live-tested.
- The business permission matrix and policies in `docs/database/schema-mapping.md` remain open. No business grants or APIs were added.

## Dhiti — Customer, Product and Invoice Management

- SALES-03 — Implemented and unit tested. Shared decimal calculator rounds lines to cents, then applies an invoice percentage and demo tax after discount. Proposed policy requires configuration before nonzero rates. 24 tests passed including 11 arithmetic cases.
- SALES-01 / SALES-02 — Customer list, detail, creation and patch plus read-only products and categories implemented under /api/v1. 30 tests passed with mocked Auth and SQL. Migration 013 proposed for optional draft numbers, rate snapshots, dates, revisions, customer activity and product units/service distinction. All 13 files validated for order and checksum only. Prayas must review business permissions, RLS, runtime startup checks and schema before live testing.
- SALES-04 / SALES-05 / SALES-06 — Implemented /api/v1/invoices list, policy, details, create, edit and submit. Revision lock, historical prices, transaction rollback and draft → submitted/pending with a submission event. Server build and 40 local tests passed. Mock SQL only so far. Dev to confirm queue handoff and rejection reset. No approval, numbering, issuance, inventory or payment writes.
- SALES-07 — Implemented authenticated /sales screens for customers, catalogue, selection, invoice filters, editor, preview and confirmation. JavaScript/JSX with minimal wiring into the existing TS foundation. V2 presentation used for styling. Direct Figma comparison pending. Chrome walkthrough passed at 1360 and 390 px with simulated Auth and ephemeral PostgreSQL.
- SALES-08 — 45 Vitest/Supertest tests passed with mocked dependencies. Build, lint, typecheck and 13-file migration validation passed. Rechecked stored customer fields and inactive references. All 19 Postman requests passed via Newman. Chrome exercised sign-in, customer create/edit, mixed items, 945 total, save, edit, refresh, search/filter and submission lock. Both used the compiled API with synthetic Auth and an in-memory PGlite fixture (002/003/008/013 with stub dependencies), not hosted grants. db:check, db:migrate:status, db:schema:check and db:test blocked by absent DATABASE_URL. No hosted changes. See [sales API and review steps](docs/api/sales.md) for contracts, screenshots, fixture and open decisions.
- SALES-04 / SALES-06 follow-up — Compare generated line and invoice amounts on save and submit. SALES-05 / SALES-08 — Added date, status, pagination, sorting and permission regression checks. 55 local tests passed. Hosted verification remains pending.
- SALES-01, SALES-02, SALES-05 and SALES-07 — Refined directory actions, navigation, status badges, rupee amounts, mobile layout and pricing feedback. Compared the visible Figma overview and V2 exports. Layer measurements unverified. Local Chrome regression at 1360, 820 and 390 px passed with synthetic identity, including keyboard focus, Escape, unsaved change warning, empty results, refresh, logout, sign-in and submission. Updated 14 screenshots in docs/api.
- SALES-03 / SALES-08 integration review — ₹1,000 less ₹100 plus ₹45 gives ₹945 in local Chrome and Newman (19/19 assertions). Production rates unchanged. Build, typecheck and validation of 13 migration files passed. Compiled API rejected five requests without bearer tokens. Supabase Auth endpoint reachable with anonymous 401 only. Connector disconnected and no approved test credentials, restricted runtime URL or maintenance URL available. Hosted migration status, connectivity, schema, DB suite and read-only sales review blocked. Customer and invoice persistence, actual role grants, real session renewal and owner handoff still need authorized verification. Main remains TypeScript at 012. No live data, grants or migrations changed.
