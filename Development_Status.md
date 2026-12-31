# Development status

## Module 1 JavaScript conversion — 2026-12-31

The project lead authorized conversion of Module 1-owned application source to JavaScript/JSX. Authored `Sales.tsx` became readable `Sales.jsx` with the same production bundle hash; server Sales was already JavaScript. The prior verified worktree was archived privately before conversion. Build, typecheck, lint, 63/63 unit/API tests, 21/21 foundation SQL tests, 13/13 Sales isolated tests, 19/19 Newman assertions, local validation of 16 migrations, fresh 16-migration PostgreSQL 17 application, zero replay, rollback and an expanded desktop/mobile Chromium workflow all pass. The browser flow includes customer creation/edit, owner visibility, and simulated rejection followed by Sales resubmission; Auth is synthetic and the API/database are isolated. Three new synthetic screenshots were captured. Current hosted migration status remains unverified because the read-only connection times out; no hosted writes or migrations were performed. See [JavaScript conversion](docs/integration/module-1-javascript-conversion.md). The earlier Module 1 section below is the pre-conversion baseline.

## Module 1 review readiness — 2026-12-31

On `fix/module-1-review-readiness`, the built client/server pass build, typecheck and lint; 63/63 unit/API tests and local validation of 16 migrations pass. A disposable PostgreSQL 17 container applied all 16 migrations and replayed zero; 21/21 foundation tests and 13/13 Sales isolated tests passed, including 19 Newman assertions and a Chromium walkthrough using synthetic Auth and the isolated API/database. A real-SQL fixture verified Sales-side rejected-draft editing/resubmission and preserved approval history. Rollback left zero customer, invoice, item, approval, payment and stock-movement rows. Two synthetic screenshots were captured. The mobile navigation defect seen in the first screenshot was corrected and the browser suite rerun. Shared runtime privilege/schema checks were corrected for migrations 015/016 and the invoker-rights outstanding view without widening grants. **Module 1 is independently verified in isolation and reproducibly demonstrable with synthetic Auth.** Hosted migration/Auth state remains unverified: read-only pooler checks timed out or failed password authentication on retry. See [Module 1 final review](docs/integration/module-1-final-review.md) and [demo guide](docs/integration/module-1-demo-guide.md). Prior hosted and browser results below remain historical.

## Post-merge audit — 2026-12-31

The independent current-main audit is recorded in [docs/integration/post-merge-requirements-audit-2026-12-31.md](docs/integration/post-merge-requirements-audit-2026-12-31.md). Current source has auth, sales and finance API routes, but no mounted owner approval, purchase, goods receipt, physical inventory/dispatch, supplier finance or audit routes. Full workflows A–F are therefore not verified. Local migration validation passed for 16 files. Current build/typecheck fail on an unused client `@ts-expect-error`; lint fails on two finance errors. Supertest and isolated DB tests were blocked by local socket `EPERM`; hosted status/schema checks were blocked by pooler DNS `EAI_AGAIN`. Historical completion statements below describe prior point-in-time results and do not establish current hosted or end-to-end readiness. Corrective development is required before final integration or a complete demonstration.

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

## Dhiti — original PR evidence

This historical implementation/test record is superseded by the integration review below; its service support, demo rates and credential blockers are not the current integrated behavior.

- SALES-03 — Implemented and unit tested. Shared decimal calculator rounds lines to cents, then applies an invoice percentage and demo tax after discount. Proposed policy requires configuration before nonzero rates. 24 tests passed including 11 arithmetic cases.
- SALES-01 / SALES-02 — Customer list, detail, creation and patch plus read-only products and categories implemented under /api/v1. 30 tests passed with mocked Auth and SQL. Migration 013 proposed for optional draft numbers, rate snapshots, dates, revisions, customer activity and product units/service distinction. All 13 files validated for order and checksum only. Prayas must review business permissions, RLS, runtime startup checks and schema before live testing.
- SALES-04 / SALES-05 / SALES-06 — Implemented /api/v1/invoices list, policy, details, create, edit and submit. Revision lock, historical prices, transaction rollback and draft → submitted/pending with a submission event. Server build and 40 local tests passed. Mock SQL only so far. Dev to confirm queue handoff and rejection reset. No approval, numbering, issuance, inventory or payment writes.
- SALES-07 — Implemented authenticated /sales screens for customers, catalogue, selection, invoice filters, editor, preview and confirmation. JavaScript/JSX with minimal wiring into the existing TS foundation. V2 presentation used for styling. Direct Figma comparison pending. Chrome walkthrough passed at 1360 and 390 px with simulated Auth and ephemeral PostgreSQL.
- SALES-08 — 45 Vitest/Supertest tests passed with mocked dependencies. Build, lint, typecheck and 13-file migration validation passed. Rechecked stored customer fields and inactive references. All 19 Postman requests passed via Newman. Chrome exercised sign-in, customer create/edit, mixed items, 945 total, save, edit, refresh, search/filter and submission lock. Both used the compiled API with synthetic Auth and an in-memory PGlite fixture (002/003/008/013 with stub dependencies), not hosted grants. db:check, db:migrate:status, db:schema:check and db:test blocked by absent DATABASE_URL. No hosted changes. See [sales API and review steps](docs/api/sales.md) for contracts, screenshots, fixture and open decisions.
- SALES-04 / SALES-06 follow-up — Compare generated line and invoice amounts on save and submit. SALES-05 / SALES-08 — Added date, status, pagination, sorting and permission regression checks. 55 local tests passed. Hosted verification remains pending.
- SALES-01, SALES-02, SALES-05 and SALES-07 — Refined directory actions, navigation, status badges, rupee amounts, mobile layout and pricing feedback. Compared the visible Figma overview and V2 exports. Layer measurements unverified. Local Chrome regression at 1360, 820 and 390 px passed with synthetic identity, including keyboard focus, Escape, unsaved change warning, empty results, refresh, logout, sign-in and submission. Updated 14 screenshots in docs/api.
- SALES-03 / SALES-08 integration review — ₹1,000 less ₹100 plus ₹45 gives ₹945 in local Chrome and Newman (19/19 assertions). Production rates unchanged. Build, typecheck and validation of 13 migration files passed. Compiled API rejected five requests without bearer tokens. Supabase Auth endpoint reachable with anonymous 401 only. Connector disconnected and no approved test credentials, restricted runtime URL or maintenance URL available. Hosted migration status, connectivity, schema, DB suite and read-only sales review blocked. Customer and invoice persistence, actual role grants, real session renewal and owner handoff still need authorized verification. Main remains TypeScript at 012. No live data, grants or migrations changed.

## PR #4 initial integration review — 2026-12-27 (before hosted authorization)

- Reviewed all 34 source PR files and migration 013 on isolated integration/pr4-sales worktree; original checkout preserved. No commit, push or merge.
- Verified hosted 001–012 migration checksums and live schema (24 RLS tables, 11 policies, 46 FKs, 52 checks, 16 unique constraints, 24 PKs, 67 indexes). Dhiti's read-only sales review passed. Existing restricted runtime startup and active-owner lookup passed; live Auth rejected an invalid bearer. Previous owner browser sign-in/sign-out remain user-confirmed, not rerun without credentials.
- Removed service/installation billing from the client and Postman flow; converted sales UI to TypeScript. Rates remain hard-disabled at zero. Preserved exact decimal/saved-price/reconciliation behavior and separated controllers, services and SQL stores.
- Kept 013 unchanged. Proposed forward-only 014 constrains goods, reuses the existing runtime role/login, supplies narrow grants/actor-aware RLS and six sales permissions for owner/sales only. Runtime cannot approve, issue, modify products/inventory or write payments. Fixed real RLS duplicate-submission 404 to return 409.
- All 14 migrations and zero-op replay passed on isolated PostgreSQL 17. Full updated isolated schema check passed. Local tests: 61 passing; 11 isolated SQL/API/RLS tests, 21 existing rollback-only database tests and all 19 Newman checks passed. Build/lint/typecheck/migration validation passed. No Supabase sales writes performed.
- Hosted 013+014 require explicit Round 2 authorization. Actual Supabase sales integration requires approved disposable Auth identities/records and target; browser refresh/session/sign-out and hosted side effects remain pending. PR #4 is not ready to merge until those gates pass. Exact SQL, checksums, grants, findings and validation are in docs/integration/pr4-sales.md.


## PR #4 authorized hosted rollout — 2026-12-27

- The user explicitly authorized the exact reviewed 013/014 for the existing development project. Target ceqdkgsmdenpawrgttpk matched client/Auth/maintenance/runtime configuration; TLS CA/hostname verification remained enabled. Preflight found matching 001–012, exactly 013/014 pending, 24 RLS tables and no issued-number violations.
- Existing runner applied 013 at 14:06:07.238 UTC and 014 at 14:06:10.513 UTC. Exact approved hashes match hosted history. Status: 14 applied, 0 pending. Replay applied 0 additional migrations; no applied migration was rewritten.
- Hosted schema integrity passed: 24 tables with RLS, 24 policies, 59 checks, 46 FKs, 16 uniques, 24 PKs and 67 indexes. Read-only structural comparison with fresh isolated PostgreSQL matched all 189 columns, 145 constraints, 67 indexes, 24 policies, 14 triggers and 17 migration-defined functions.
- Reused the existing restricted login. Updated startup validation, active-owner lookup and all six owner sales permissions passed. Actual owner-context RLS directory reads passed. Actor-free/unprovisioned access failed closed; prohibited write grants are absent and non-executing SQL privilege probes returned 42501. Ten unauthenticated API checks returned 401 and live Auth rejected an invalid token.
- Fresh owner sign-in/positive bearer API access remains blocked by missing credentials/session. No approved disposable hosted target or fixture authorization is available; no hosted test identities/business records were created or deleted. Hosted lifecycle, browser refresh, live sales/inactive/unrelated account checks, revision/duplicate/concurrency/rollback and draft side effects remain pending. Exact setup/approval instructions are in docs/integration/sales-hosted-testing.md.
- Reran 61 local tests, 11 isolated SQL/API/RLS checks including 19 Newman assertions, and 21 database foundation tests: all passed. Build, lint, typecheck, strict review-script typechecking, migration validation and diff checks passed. Local synthetic fixtures rolled back.
- Preserved all uncommitted integration work on integration/pr4-sales in permanent /home/prayas/projects/internship-pr4 using a file-verified cross-filesystem copy plus git worktree repair after git worktree move returned EXDEV; original checkout remains clean and the temporary source copy is retained as a non-Git backup. No commit, push, merge or deployment. The old auth-only checkout's startup validator rejects the newly authorized business grants; use the integrated worktree for the application.
- PR #4 is not ready to merge until the remaining authenticated hosted lifecycle/browser checks pass. docs/integration/pr4-sales.md records every acceptance criterion, exact hashes/timestamps, external blockers and transfer commands.


## Hosted testing authorization and credential check

- The user authorized controlled hosted sales fixtures on the existing development project, with a condition that real business data is unaffected. A read-only preflight found zero rows in customers, products, categories, invoices, invoice items, approval history, payments, inventory balances/movements, purchasing, suppliers and warehouses; one existing Auth identity remains. No hosted fixture write has occurred in this check.
- The original server configuration was copied into the permanent worktree as an ignored 0600 `server/.env` without overwriting an existing file. Key-name inspection found no `SUPABASE_SERVICE_ROLE_KEY` in the original file or the copied file, and no owner-review credentials file. The reported manual key configuration could not be located; Auth Admin provisioning, positive sign-in and hosted fixture tests await that external configuration.
- `approval_history` has an append-only trigger and restrictive foreign keys. Submitting a hosted fixture would prevent full ordinary deletion of its history/invoice. The test must record created IDs, preserve the audit chain and deactivate its disposable sales account rather than weakening that constraint. No cleanup is needed yet because no fixture has been created.


## PR #4 hosted lifecycle — run `dc694af3-cfd8-4edd-9b5c-d2c7fca4c2bc`

- Authorized development-project fixtures were created after a zero-business-row preflight. Real Supabase Auth Admin supported the configured server-side `sb_secret_` key. Four disposable identities were created; owner, inactive and unrelated identities were cleaned up after testing. Sales remains inactive because its submitted invoices and approval events require the identity by FK.
- Hosted sales API: customer create/edit, catalogue selection, exact zero-rate 1000.00 draft, edit/reread, submission, stale revision and duplicate/locked 409 all passed. Sales `/users` denial and inactive/unrelated 403 passed. Direct restricted SQL approval, issuance, product, inventory, payment and decision writes were denied; transaction rollback left no probe row. Payments, stock movements and balances stayed zero.
- Chrome desktop/mobile sign-in, full reload persistence, submitted preview, disposable owner pending-invoice visibility and sign-out passed. Hosted Newman: 19 assertions, 0 failures. The existing owner's personal sign-in remains blocked because the manually promised ignored owner credential file is absent; no such temporary file was available to remove.
- Retained with explicit authorization: 1 category, 3 physical products, 3 customers, 3 submitted invoices, 9 line items, 3 immutable submission events and the inactive audit-linked sales identity. Exact IDs are in ignored 0600 `server/.sales-hosted-manifest.json`; generated account credentials were removed. No audit history was deleted or bypassed.
- Post-run local tests: 61 unit/API, 11 isolated integration including 19 Newman assertions, 21 foundation database tests passed. Builds, lint, typecheck and migration validation passed. Hosted migration status remained 14 applied/0 pending. PR #4 remains uncommitted and pending the pre-existing owner sign-in check plus final diff review.


## PR #4 final existing-owner acceptance — 2026-12-27

- The manually configured ignored owner credentials file was present with both required fields and mode 0600. A fresh Supabase password sign-in passed. `/auth/me` matched the authenticated identity and `business_owner` role and contained all nine required user-management and sales permissions. Protected `/users`, customers, products, invoices and policy reads returned 200. Session refresh preserved owner identity/permissions; local-scope sign-out cleared the review session without ending other owner sessions. No business writes occurred in this check. Credentials and tokens were not printed. The exact temporary `server/.env.owner-review` file was removed after success.
- All functional integration acceptance gates now have positive evidence: existing-owner Auth, hosted sales lifecycle, browser refresh/preview, permission denials, zero payment/inventory side effects, safe fixture cleanup, 14/0 migration status, and passing local/isolated regression suites. The integrated correction is ready to update PR #4. The currently published PR still points to the old commit; it is not merge-ready until the user-authorized commit/push and resulting PR checks complete. No commit, push or merge was performed.
