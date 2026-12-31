# VHIR ERP post-merge integration and requirements audit — 2026-12-31

## Executive summary and verdict

**Additional corrective development is required. VHIR ERP is not ready for final integration, a complete business demonstration, or final frontend design.** The merged API exposes authentication, sales drafts/submission and customer finance reads/payment recording. It has no mounted purchase, goods receipt, physical inventory, invoice approval/issuance/handover, supplier finance, audit or approval-notification API. The proposed schema is broader than the executable application. The build, typecheck and lint gates also fail on current main.

This is an independent source and local-check audit. No hosted writes, migration application, identity changes or business fixes were made. The hosted database and browser could not be verified in this run. Prior hosted claims in `Development_Status.md` are historical evidence, not current verification.

## Scope, sources and evidence key

Reviewed `README.md`, `AGENTS.md`, `Development_Status.md`, API contracts, database mapping and migration reports, integration reports, all merged commits PR #1–#6 (`git log --all`), application routes/services/data access, migrations 001–016, tests, and the Phase 2 presentation text. Phase 2 describes end-to-end role, purchasing, inventory and payment flows. Its service/installation example and proposed invoice approval are superseded by documented project decisions: physical products only, owner approval required, stock deducted at physical handover, and zero unapproved tax/discount. The Phase 1 PDF exists locally but no PDF text/visual reader is installed here; its exact wording and the original development-plan task inventory/acceptance criteria could not be independently extracted. `docs/requirements` and `docs/architecture` contain placeholders, not the original plan. Thus this matrix is a **reconstructed auditable inventory**, not a claim to reproduce the inaccessible original plan. Confidential documents remain untouched.

Evidence abbreviations: **S** = inspected source/schema; **T** = existing mocked unit/API tests; **H** = historical hosted evidence in project reports; **L** = local command this run; **X** = cross-module runtime evidence unavailable. Status abbreviations: **FV** fully implemented/verified, **IPV** implemented/partially verified, **PI** partially implemented, **NI** not implemented, **II** incorrectly implemented, **BD** unresolved business decision, **DE** deferred/excluded. No row is FV from current end-to-end evidence.

## Requirements traceability matrix

The endpoint column uses `/api/v1` as its base. “Schema” denotes local migration definitions, not confirmed hosted state. Tests named below were inspected; passing historical results do not imply a current pass.

| ID | Original requirement / expected behavior | Actual implementation; source; endpoint | Database dependency; test/evidence | Status; gap |
|---|---|---|---|---|
| SETUP-01 | Hosted Supabase project | Configured URL in environment; `config/env.ts` | Hosted access; H only | IPV; current project state unverified |
| SETUP-02 | Team access | No repository-verifiable evidence | External console; none | IPV; external verification required |
| SETUP-03 | Repository/workspaces | npm client/server workspaces; root package and lock | None; S | IPV; empty architecture/requirements directories, stale README |
| SETUP-04 | React/Vite/Tailwind and Express | Present; `client/src`, `server/src/app.ts`, `server.ts`; `/health` | None; S,L | II; current client build/typecheck fail |
| SETUP-05 | Environment, TLS, restricted runtime | CA verification and startup privilege checks; `config/runtime-database.ts` | Pooler and runtime grants; S,H | IPV; current connectivity unavailable |
| SETUP-06 | Ordered migrations, integrity, history | 001–016 local; validator passes; `utils/migrations.ts` | `vhir_migrations`; L,H | IPV; hosted history/drift and 015–016 application unknown |
| AUTH-01 | Sign in, restore, refresh, sign out, route guard | Supabase session and `/sign-in`, `/sales`, `/finance`; `App.tsx`, `services/supabase.ts` | Auth identities; T,H | IPV; live refresh and browser unverified; profile failure still renders links |
| AUTH-02 | Verify bearer, inactive/unprovisioned denial | `auth/middleware.ts`; `/auth/me` | users/roles/permissions; T,H | IPV; mocked cases exist, current Supertest blocked by bind restriction |
| AUTH-03 | Provision, activate, assign six roles, prevent escalation | `auth/routes.ts`, service; `/users` | 001,012; T,H | IPV; no current six-role matrix or hosted tests |
| SALES-01 | Create/edit/read customers | `sales/routes.js`, service/store; `/customers` | customers, 002,014; T,H | IPV; direct API evidence historical |
| SALES-02 | Physical product catalogue | `/products`, `/categories`; `sales/store.js` | products/categories, 002,013,014; T,H | IPV; read-only catalogue; service distinction relies on data/schema checks |
| SALES-03 | Accurate quantities/prices/totals | `sales/money.js`, `invoices.js`; invoice endpoints | invoices/items, 003,013; T,H | IPV; zero rates enforced; monetary cross-module reconciliation unavailable |
| SALES-04 | Create/edit draft, revision and duplicate-submit lock | `sales/invoices.js`, `invoice-store.js`; `/invoices`, `/:id/submit` | 003,008,013,014; T,H | IPV; source includes revision lock and transaction |
| SALES-05 | Preview/list, rejection reason, editable resubmission | `client/src/sales/Sales.jsx`, invoice detail | invoices/approval_history; T | PI; rejected-draft handling exists, but no decision endpoint creates that state |
| SALES-06 | Owner queue, approval, issuance, dispatch | No route/service mounted | approvals, stock movements; X | NI; sales lifecycle stops at submitted/pending |
| SALES-07 | Functional sales UI | `/sales` in `App.tsx`, `Sales.jsx` | Sales APIs; H | IPV; browser verification historical only |
| APPROVAL-01 | Owner-only invoice/PO queue and decisions | No mounted approval route | 008, purchase_orders; X | NI; owner vs admin cannot be exercised |
| APPROVAL-02 | Mandatory reason, append-only history, atomic/revision resubmission | Submission history and DB guard; no decision transaction | approval_history, 008,014; T | PI; no rejection action, concurrent decision handling unimplemented |
| INVENTORY-01 | Warehouses, draft/actual balances and movements | Schema only; no API/UI | 002,007,010,011; prior DB tests | PI; runtime operations absent |
| INVENTORY-02 | Receipt in, handover out, no negative/duplicate/concurrent movement | DB trigger/constraints; no workflow API | 005,007,011; prior DB tests | PI; dispatch and receipt integration absent |
| INVENTORY-03 | Owner-only manual correction and movement history | No route/UI | 007,010; X | NI; cannot enforce via current API |
| PURCHASE-01 | Suppliers, PO create/edit/submit, owner decision | Schema only | 002,005,008; X | NI; no API/UI |
| PURCHASE-02 | Partial goods receipt and inventory increase | Schema/trigger only | 005,007; prior DB tests | PI; no API integration |
| PURCHASE-03 | Supplier invoices/payments/balances | Schema only | 006; X | NI; no API/UI |
| FINANCE-01 | Customer partial/full payments and balances | Finance route/store, DB function; `/finance/payments`, `/finance/invoices/outstanding` | 004,015,016; no finance API tests | IPV; 016 hosted application unknown; isolated write verification blocked |
| FINANCE-02 | Duplicate/concurrent payment prevention, precision | Idempotency UUID, invoice row lock in 016 | 004,016; S | IPV; amount accepted as JS number then `toFixed(2)`; exact cent input not enforced |
| REPORT-01 | Sales, purchase, inventory, payment reports and dashboard | Finance aggregate only; `/finance/reports`, `/finance/dashboard` | invoices/payments/view; S | PI; no sales/purchase/inventory reports; limited finance summary |
| NOTIFY-01 | Approval and business notifications | Finance outstanding query labeled notifications | 009, invoices; S | II; `/finance/notifications` is outstanding balances, not notification records |
| AUDIT-01 | Actor/timestamp audit history and role access | Audit schema only; no API or write integration | audit_logs, 009; S | PI; append-only DB guard does not create application events |
| UI-01 | Functional navigation, modules, error handling | Sales/finance links only, auth routes | Current APIs; S,H | PI; purchase/inventory/approval unavailable; final visual design DE |
| LANGUAGE-01 | Original JavaScript preference vs TS convention | 13 JS, 2 JSX, 22 TS, 2 TSX in `client/src`/`server/src` | Compiler config; S,L | BD; mixed language and stale `@ts-expect-error` breaks build |

**Completion denominator:** 31 reconstructed rows above. Implementation completion counts FV+IPV only: **15/31 = 48.4%**. Current-run verified completion counts FV only: **0/31 = 0%**. These are conservative row counts, not effort-weighted product progress. The missing Phase 1 plan can change the denominator; do not present these as original-plan percentages.

## Cross-module workflows

| Workflow | Result and stopping point |
|---|---|
| A sales | Draft/submission source exists; no owner decision, issue or physical handover API. End-to-end blocked. |
| B rejection | Mock test exercises a rejected row, but no executable owner rejection transition. End-to-end blocked. |
| C purchase | No supplier/PO/receipt/supplier invoice API. End-to-end blocked. |
| D inventory protection | DB protections exist locally; direct API role and movement tests cannot be run because endpoints are absent. |
| E finance | Payment function offers row lock and idempotency; no issued-invoice path in app, so full reconciliation cannot run. |
| F access | Auth and sales checks exist in mocked tests; six-role live cross-module matrix unavailable. Direct API exposure currently limited to mounted routes. |

## Database, migrations and foundation

Local 001–016 files are ordered and checksum-valid. 015 adds finance grants/policies and 016 replaces direct payment writes with a security-definer function; whether either is hosted is unknown because read-only status/schema checks failed at DNS resolution. Previously reported 001–014 application is not treated as current fact. Migrations define 24 original business tables plus migration history and later schema changes; hosted constraints, indexes, grants, RLS, functions, triggers, drift and checksums remain unverified. No migration was applied or altered. An isolated database test attempted `127.0.0.1:55434` and was blocked by sandbox socket permissions before its 21 tests ran. The repository includes generated tracked `client/tsconfig.*.tsbuildinfo`; source tree also contains empty placeholder docs and an outdated README foundation description. `.gitignore` covers local environment and private reference files; no secrets were intentionally inspected or copied into this report.

## Authentication and security findings

| Severity | Finding | Reproduction/evidence | Remediation |
|---|---|---|---|
| High | Missing approval/dispatch/receipt workflows prevent authorized state transitions and stock accounting | `app.ts` mounts only auth, sales, finance; no other route source | Implement owner decision and physical event APIs with atomic stock changes and independent tests |
| High | Finance payment path depends on migration 016 whose hosted state is unverified | `finance/store.js` calls `vhir_record_customer_payment`; current status DNS failure | Verify 015–016 status and grants read-only; authorize deployment separately if pending |
| Medium | Payment input rounds arbitrary decimal values | `z.coerce.number().positive()` then `toFixed(2)` in `finance/store.js`; e.g. 1.005 becomes a different cent amount | Define approved precision behavior and validate decimal input exactly |
| Medium | Finance controller logs raw errors | `finance/controller.js` calls `console.error(..., e)`; database errors can include query context | Structured, redacted logging and correlation ID |
| Medium | Finance “notifications” are outstanding invoices, not notification records | `finance/store.js` query vs `notifications` table | Implement notification lifecycle and permissions |
| Medium | Frontend exposes module links after profile lookup fails | `App.tsx` renders `Protected` links with `Profile unavailable` | Require active server profile before module navigation; server remains final authority |
| Low | Current quality gates fail | Build/typecheck TS2578; lint two finance errors | Resolve in corrective branch |

No confirmed SQL injection or API IDOR was found in the inspected mounted paths: sales uses bound values and strict Zod inputs, and API permissions are checked server-side. This does not establish absence across unbuilt modules. `vhir_runtime` is restricted at startup by `runtime-database.ts`; live role/grant inspection remains necessary. Role assignment tests cover administrator escalation in mocks, and owner approval authority is absent rather than accidentally granted through an approval API. Unresolved permissions remain denied where routes use `requirePermission`.

## Verification results, 2026-12-31

| Check | Result | Verification class |
|---|---|---|
| `git fetch origin main`; branch/status | origin/main and main at `81ac17e`, initially clean | Repository read-only |
| `npm run db:migrate:validate` | Pass: 16 ordered local files | Local static |
| `npm run build`, `npm run typecheck` | Fail: unused `@ts-expect-error` in `client/src/App.tsx:2` | Local compiler |
| `npm run lint` | Fail: undefined `console` in finance controller; unused `fail` in finance store | Local lint |
| `npm test` | 18 pass, 44 fail; 44 Supertest failures share `listen EPERM 127.0.0.1` | Local mocked/API, socket blocked |
| `npm run db:test:isolated` | 21 skipped; `connect EPERM 127.0.0.1:55434` | Isolated PostgreSQL, socket blocked |
| `db:migrate:status`, `db:schema:check` | DNS `EAI_AGAIN` for hosted pooler | Hosted read-only, blocked |
| Migration replay / Postman / browser | Not run: isolated DB and HTTP binding unavailable; no current browser fixture or authorized hosted writes | Unverified |

Tests printed the configured Supabase project URL during import; the report omits it. No credential, token or password was printed by this audit. Build/checks changed a tracked TypeScript build-info file, which was restored from `HEAD` without modifying Git index. No database changes occurred.

## JavaScript and TypeScript assessment

Client/server source count: 13 `.js`, 2 `.jsx`, 22 `.ts`, 2 `.tsx`. Sales and finance JS are imported into TS entry points; `App.tsx` has an obsolete suppression for Finance. `allowJs`/type settings should be reviewed before claiming JS modules are typechecked. No wholesale source conversion is authorized. Standardizing on JS would touch roughly 24 TS/TSX files, declarations, Zod type boundaries and build/test configs; estimate **1–3 engineer weeks plus regression testing**, with loss of compile-time contracts and increased migration risk. Retaining TS preserves typed auth/config and compiler checks but requires converting or typing JS boundaries and fixing current gate errors. Final choice requires project approval. Generated `.tsbuildinfo` files should be removed from tracked source in a later cleanup.

## Decisions, blockers and remediation order

Unresolved decisions: excess/short deliveries and purchase closure; supplier invoice matching/accounting; customer overpayment handling; price override, tax and discount rules; language standardization. Keep policies denied/zero until approved. Services and installation billing and final visual design are explicitly excluded/deferred.

External blockers: Phase 1 PDF extraction and original development plan unavailable in this environment; `.git` read-only prevented feature branch creation; sandbox disallowed local HTTP/PostgreSQL sockets; hosted pooler DNS failed. A fully evidenced hosted and browser sign-off needs approved disposable identities/fixtures, reachable read-only maintenance connection, and a network/socket-capable runner. No approval is requested for hosted writes during this audit.

Priority 0: repair build/lint/typecheck and establish a disposable integration runner; verify hosted migration status/privileges read-only before finance use. Priority 1: implement and test owner approval/rejection, issuance/handover and stock posting; then PO/receipt and supplier accounting. Priority 2: complete reports, notifications, audit events, full six-role checks and browser workflows. Priority 3: docs/generated-file cleanup and language decision. Rough remaining effort is **6–12 engineer weeks** plus business decisions and hosted validation; this is a planning range, not a commitment.
