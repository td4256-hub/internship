# Module 1 Sales and Billing review — 2026-12-31

## Executive summary and verdict

The [repository-wide JavaScript migration](repository-javascript-migration.md) supersedes the source-language, tooling and browser evidence below. The file paths in this historical review describe the pre-migration implementation. All application source is now maintainable JavaScript/JSX; all listed local gates still pass, with expanded converted-client browser coverage. Hosted read-only acceptance remains pending.

The Sales implementation on `fix/module-1-review-readiness` builds, passes JavaScript static checks and lints. **63/63 unit/API, 21/21 foundation SQL and 13/13 Sales isolated tests pass**, including 19 Newman assertions and a Chromium walkthrough against the isolated PostgreSQL-backed API. Previous rejection reasons remain visible after an Approval module returns an invoice to `draft/not_submitted`. **Module 1 is independently verified with synthetic Auth and disposable PostgreSQL.** Hosted migration state and real Supabase sign-in remain unverified today.

This report supersedes the *current gate results* in the 2026-12-31 post-merge audit; it preserves that report as a point-in-time baseline. No owner decision, issuance, dispatch, payment or stock mutation was added.

## Requirements and evidence

The recoverable task IDs and scope come from `Development_Status.md`, `docs/api/sales.md`, `docs/integration/pr4-sales.md`, PR #4/#5 source history, migrations 013/014 and the Phase 2 workflow presentation. The original Phase 1 PDF is present but could not be extracted because this environment has no PDF reader. No original development-plan acceptance list is present under `docs/requirements` or `docs/architecture`. Exact original criterion wording is therefore unavailable; this matrix states documented, executable requirements without inventing additional policy.

| Task | Expected Sales behavior | Current implementation and evidence | Status |
|---|---|---|---|
| SALES-01 | Customer create/edit/list/detail, contact fields, search and inactive customer exclusion | `sales/routes.js`, `customer.js`, `service.js`, `store.js`; strict Zod, parameterized SQL and active check on invoice save/submit; isolated API/database suite passes | Verified in isolation |
| SALES-02 | Read-only physical catalogue, search/category, multiple distinct selections | Product/category GET routes, products_goods_only check in 014, duplicate line rejection in `invoices.js`, picker in `Sales.jsx`; isolated tests pass | Verified in isolation; hosted schema unverified |
| SALES-03 | Exact cent calculations, 3-decimal quantity, saved price, database reconciliation, zero rates | BigInt `money.js`, generated numeric columns in 003, reconciliation in `invoices.js`; isolated invoice totals and browser preview pass | Verified in isolation |
| SALES-04 | Atomic draft create/edit, dates, reload, revision lock, no payment/stock effects | `invoices.js` and `invoice-store.js` use repeatable-read transaction and row lock; real SQL rollback/stale checks and browser refresh/edit pass | Verified in isolation |
| SALES-05 | List/search/filter/page/sort, detail/preview and rejection reason | `invoice-store.js` and `Sales.jsx`; persisted values in detail; browser preview and real SQL rejection reason check pass | Verified in isolation |
| SALES-06 | `draft/not_submitted` to `submitted/pending`, submission history, owner read, duplicate lock | `invoices.js`, `invoice-store.js`; real SQL owner read, duplicate lock, browser submit and Postman pass; no owner decision route | Verified to Sales handoff |
| SALES-07 | Protected functional Sales workspace, forms, preview, confirmation, unsaved warning, sign-out | `App.jsx`, readable `Sales.jsx`; synthetic-Auth browser run verifies sign-in, navigation, edit, mobile, submit, sign-out | Verified with synthetic Auth; live Auth pending |
| SALES-08 | Unit/API, isolated SQL, Postman, browser and hosted checks | 63 local tests, 21 foundation SQL tests, 13 Sales isolated tests, 19 Newman assertions and synthetic-Auth Chromium flow pass; hosted check blocked | Independently verified locally; hosted check outstanding |

### Rejection follow-up and handoff contract

Module 2 must atomically append a rejected approval event with reason, return the **same** invoice to `draft/not_submitted`, and increment `revision`. Sales detail selects the latest rejection reason from append-only `approval_history` even after reset or resubmission. Sales PATCH requires that returned draft state and exact revision; submit appends a new submission event and changes it to `submitted/pending`. Mocked API regression exercises display, edit and resubmit without deleting history or creating another invoice. This is **Sales-side handling plus a simulated Approval-to-Sales handoff**, not an actual cross-module rejection test. Sales has no reject/approve/reset/issue route.

## Corrections and changed files

- Restored authored `Sales.tsx` from the reviewed pre-PR #5 version, then converted it to readable `Sales.jsx` under the project lead's explicit Module 1 JavaScript authorization. The generated PR #5 JSX runtime output was replaced. Its direct import of the shared exact-decimal Sales calculator remains; the server and client use one implementation.
- `client/src/App.jsx`: removed obsolete suppression; home navigation now waits for a successful profile response and required permissions. Direct `/sales` still uses server-checked bearer and permissions.
- `server/src/finance/controller.js` and `store.js`: removed a raw-error console call and unused import solely to restore lint; no Finance business logic changed.
- `.gitignore`: ignores TypeScript build-info; removed the two tracked generated build-info files from the worktree. These files are compiler artifacts, not application source.
- `client/src/sales/sales.css`: corrected narrow mobile navigation after inspecting the fresh screenshot.
- `server/src/config/runtime-privileges.js` and `server/src/utils/schema-check.js`: the startup/schema verification now recognizes only the explicitly granted `security_invoker` outstanding-balance view and the finance policies introduced by 015/016. Unsafe ordinary views remain rejected. `server/tests/runtime-privileges.test.js` covers this rule.
- `server/integration/sales-isolated.spec.js`: added real SQL simulated rejection/resubmission and built-client Chromium workflow; the test harness now checks the complete local migration set. Synthetic screenshots are under `docs/integration/screenshots/`.
- `Development_Status.md` and this review/demo guide record current evidence. The earlier uncommitted post-merge audit is preserved.

Current source composition: server and client application source, tests and tooling are JS/JSX. The former shared TS/TSX modules and tests were converted after this Module 1 review. The JavaScript static check is ESLint, not TypeScript compilation.

## API and database boundary

All endpoints are under `/api/v1`: `GET /customers`, `/customers/:id`, `/products`, `/products/:id`, `/categories`, `/invoices`, `/invoices/:id`, `/invoices/policy`; `POST /customers`, `/invoices`, `/invoices/:id/submit`; `PATCH /customers/:id`, `/invoices/:id`. Sales routes require bearer authentication and specific permissions. Only owner and Sales staff are mapped to the six Sales permissions by migration 014; system administrator and other roles are not. Client fields cannot set price, status, invoice number, stock, payment, actor or approval decision. An unauthorized approval or inventory operation has no Module 1 endpoint and no Sales runtime grant.

Migrations 002, 003, 008, 013 and 014 define customers/products, invoices/items, approval history, revisions/rate snapshots and restricted Sales RLS/grants. Invoices use numeric(14,2), items numeric(14,3) quantities and numeric(14,2) prices, with generated line totals. The Sales runtime may append only `submitted` approval events and may update only editable draft invoices. Migration 014 is unchanged. Current local migration validation covers 001–016; hosted status and drift could not be read because the configured maintenance login failed password authentication on the latest retry. Prior PR #4 documentation reports a successful 001–014 hosted rollout and hosted Sales lifecycle; that is historical, not a current hosted check. Migrations 015/016 were neither applied nor modified here.

## Verification and security

| Check | Current result |
|---|---|
| Production build | Pass, both workspaces; Vite reports a nonblocking bundle-size warning |
| JavaScript staticcheck | Pass, both workspaces; `typecheck` is a compatibility alias |
| ESLint | Pass, both workspaces |
| `npm test` | 63/63 pass when loopback binding is enabled; tests use mocked Auth/SQL except pure unit cases |
| `db:migrate:validate` | Pass, 16 ordered local files |
| `test:sales:isolated` | 13/13 pass on disposable PostgreSQL 17; includes real SQL/RLS, owner visibility, simulated owner rejection, resubmission, rollback and zero stock/payment effects |
| `db:test:isolated` | 21/21 pass on the same disposable PostgreSQL 17 |
| Local migration replay | 16 applied, then zero on replay; checksums and schema checker passed |
| Hosted migration status/schema | Initial sandbox DNS `EAI_AGAIN`; unrestricted retry reached pooler but timed out or returned password authentication failure. Current 015/016 state unknown. No hosted write. |
| Newman/Postman | 19 product-only assertions passed inside the isolated Sales suite |
| Browser and screenshots | Built client in Chromium at desktop/mobile, synthetic Supabase sign-in, real isolated API/PostgreSQL. Customer/product selection, draft save, refresh, edit, totals, submit lock and sign-out passed. See [draft](screenshots/module-1-isolated-draft.png) and [mobile submitted](screenshots/module-1-isolated-submitted-mobile.png). Auth was simulated; hosted sign-in was not tested. |

The disposable database was inspected after rollback: zero customers, invoices, items, approval events, payments and stock movements remain. The two screenshots contain synthetic customer data only.

The passing API suite covers missing/invalid tokens, inactive/unprovisioned users, Sales permissions, forbidden client fields, stale edits, duplicate submission, rollback and mocked rejected-draft resubmission. The isolated suite executed restricted-login/RLS, owner visibility, physical-stock/payment side-effect and real SQL checks on disposable PostgreSQL 17. A six-role live matrix and direct hosted API check remain outstanding. There is no evidence of owner approval rights assigned to system administrator; the endpoint itself belongs to Module 2.

## Remaining dependencies and four verdicts

1. **Implementation completeness:** Sales boundary implemented for recoverable SALES-01–08. Exact Phase 1 acceptance wording unavailable.
2. **Independent verification:** Passed in an isolated local environment, including SQL/RLS, Postman and browser with synthetic Auth. Hosted migration/auth verification remains open.
3. **Demonstration readiness:** Reproducible isolated demonstration is ready using the commands in the demo guide. A live hosted Supabase demonstration still needs valid approved credentials and connectivity.
4. **Cross-module integration readiness:** Handoff contract defined; actual owner decision/rejection/issuance integration depends on Module 2. No claim of end-to-end sales lifecycle.

Project lead next steps: confirm or refresh the ignored maintenance connection credentials without sharing them in chat, restore pooler connectivity and run read-only migration/schema checks; verify whether 015/016 are applied, without applying them as part of Module 1 sign-off. For a live hosted demonstration, provide an approved disposable Sales identity and fixtures. Do not use shared business records for review fixtures.
