# Module 1 JavaScript conversion — final acceptance record

## Reason, scope and recovery

The original project requested JavaScript; the project lead explicitly authorized converting Module 1. The verified baseline was preserved before editing in a private credential-free archive at `/tmp/vhir-module1-pre-js-2026-12-31.tar.gz` (mode 0600, SHA-256 `473d158b39bbac31078722d2fcd16d5b4cb584f2f8777558a24a216d63737d83`). The archive excludes `.git`, environment files, secrets, confidential references, dependencies and generated builds. To recover, extract it to a separate temporary directory, inspect its `client/src/sales/Sales.tsx`, and copy the desired files back; do not extract blindly over the active worktree. The prior verification work and screenshots remain preserved in Git's working tree and the archive. No commit, push, merge or deployment occurred.

Conversion inventory before source edits: Module 1 server controllers, services, stores, routes, exact-decimal calculator and their unit tests were already `.js`. The sole Module 1-owned TypeScript application file was the authored 866-line `client/src/sales/Sales.tsx`. It contained React JSX, nine type aliases, typed props/callbacks, generic data fetches and TypeScript assertions. `client/src/App.tsx`, auth and Finance are shared modules; `server/integration/sales-isolated.spec.ts` is test infrastructure, not Module 1 application source. The earlier generated `_jsx`/`_jsxs` file had already been removed before this conversion.

## Source changes and boundaries

- Converted `client/src/sales/Sales.tsx` to readable, maintained `Sales.jsx` (851 lines before later documentation comments). The JSX layout, calculations, callbacks, imports and exports were preserved; only TypeScript syntax was removed. Added small JSDoc descriptions for the resource/data shape and Sales props.
- Kept `server/src/sales/*.js` unchanged. Strict Zod input schemas, BigInt monetary arithmetic, database reconciliation, parameterized SQL, transactions, actor-scoped RLS and permission middleware remain the runtime controls.
- Kept shared `App.tsx`, auth, Finance, React/Vite/TypeScript dependencies and compiler settings. `allowJs: true` and `checkJs: false` already support JSX imports; repository-wide typecheck still runs for remaining TS. No rule, dependency, package lock, API contract or migration changed for the conversion.
- Expanded only the existing rollback-only browser test within `server/integration/sales-isolated.spec.ts`: new browser-created customer and edit, owner queue visibility, simulated Module 2 rejection, Sales edit/resubmission and three conversion-labeled screenshots. Its existing SQL/RLS and Newman assertions remain intact. The test count remains 13.

The mixed-language repository still has shared TypeScript in `client/src/App.tsx`, `client/src/services`, `server/src/auth`, configuration and database tooling, plus Finance JSX. Final repository-wide language standardization remains separate from this approved Module 1 conversion. JavaScript UI shapes are documented with JSDoc; server Zod and database constraints retain actual runtime enforcement. Client response payloads are not newly schema-parsed; this was also true at baseline.

## Behavioural equivalence and security

The pre-conversion and post-conversion production client bundles both used the same generated asset name `index-CoNn9NVo.js` with the same byte-identifying Vite content hash. This is strong evidence that removal of TypeScript-only syntax did not change the executable client bundle. The same isolated fixtures produced draft totals of 800.00, edited totals of 900.00 and resubmitted totals of 1,150.00. All 19 Postman assertions and the SQL tests passed against the same unchanged Sales API implementation. The API route/source inventory and migrations are unchanged, so request/response contracts, revision conflicts, status transitions and error handling remain as in the verified baseline. Nondeterministic IDs and timestamps were excluded from comparison. No unexplained behavioral difference was observed.

The real SQL suite confirms bearer/active/role checks, owner visibility, restricted login/RLS, denial of approval/product/payment/inventory writes, stale/duplicate submission rejection, rollback, historical approval events and zero payment/stock side effects. The browser uses synthetic Supabase Auth while the API and PostgreSQL are real and isolated. The browser's Module 2 rejection transition is explicitly simulated under the isolated test superuser; no production rejection endpoint was added.

## Before and after verification

| Verification | Before conversion | After conversion |
|---|---|---|
| Module 1 source language | Sales UI TSX; server Sales JS | Sales UI readable JSX; server Sales JS |
| Build | Pass | Pass; same client JS bundle hash |
| Typecheck | Pass | Pass for remaining TS and mixed imports |
| ESLint | Pass | Pass |
| Unit/API tests | 63/63 | 63/63 |
| Foundation DB tests | 21/21 | 21/21 |
| Sales isolated tests | 13/13 | 13/13; browser coverage expanded |
| Postman assertions | 19/19 | 19/19 in isolated suite |
| Migration validation | Pass | Pass, 16 local files |
| PostgreSQL migration/replay | 16 applied, zero replay | 16 applied, zero replay on fresh PostgreSQL 17 |
| Database rollback | Zero business rows | Zero customers, invoices, items, approval events, payments and movements |
| Browser desktop/mobile | Pass, synthetic Auth | Pass, synthetic Auth; customer create/edit, owner read and rejection resubmission added |
| Hosted verification | Pending | Pending: read-only status timed out; prior schema attempt reported password auth failure |
| API compatibility | Verified isolated baseline | Same Sales API source and passing controlled requests |
| Business logic equivalence | Verified baseline | Same client bundle hash; controlled SQL/browser amounts and transitions pass |

Fresh conversion screenshots: [desktop draft](screenshots/module-1-javascript-draft.png), [mobile submitted](screenshots/module-1-javascript-submitted-mobile.png), [rejected then resubmitted](screenshots/module-1-javascript-resubmitted.png). They contain synthetic records only. Browser authentication is simulated; real hosted Supabase sign-in was not claimed.

## Hosted read-only status and remaining limits

The ignored maintenance URL parses as a project-scoped PostgreSQL username, a password-present transaction pooler URL on port 6543, with no SSL query overrides or unescaped whitespace. The tracked Supabase Root 2021 CA is valid through 2031; server connection code retains verified TLS and hostname checking. The current read-only `db:migrate:status` retry timed out. A previous `db:schema:check` retry reached the pooler but returned password authentication failure. Thus current hosted migrations, checksums, grants, policies and 015/016 status cannot be asserted. No hosted migration, record, permission or Auth identity was changed. The project lead must restore valid ignored maintenance credentials and connectivity, then rerun read-only status/schema checks. Do not apply 015/016 as part of this conversion.

## Final verdicts

1. **JavaScript conversion:** Accepted for all Module 1-owned application source.
2. **Functional equivalence:** Accepted for the isolated verified baseline; same production bundle and passing controlled flows.
3. **Independent verification:** Passed locally with PostgreSQL 17, Newman and Chromium.
4. **Demonstration readiness:** Reproducible isolated demonstration ready with synthetic Auth; live hosted demonstration needs approved credentials/fixtures.
5. **Hosted acceptance:** Pending read-only connectivity and credential repair.
6. **Cross-module integration:** Sales handoff is verified; owner decision, issuance and physical handover remain Module 2 responsibilities.

## Pre-commit review and suggested handoff

Review the complete uncommitted diff against `main`, including preserved audit work. Confirm there are no generated JSX runtime calls, duplicate Sales implementations, tracked secrets/build artifacts or migration edits. Recommended commit message: `fix(sales): convert module 1 UI to maintainable JavaScript`.

For an authorized future commit and push, the project lead can run:

```bash
git status --short
git diff --check
git diff --stat
git add .gitignore Development_Status.md client/src/App.tsx client/src/sales docs/api/sales.md docs/integration/module-1-* docs/integration/screenshots server/integration/sales-isolated.spec.ts server/src/config/runtime-privileges.ts server/src/finance/controller.js server/src/finance/store.js server/src/utils/schema-check.ts server/tests/runtime-privileges.test.ts client/tsconfig.app.tsbuildinfo client/tsconfig.node.tsbuildinfo
git diff --cached --check
git diff --cached --name-only
git commit -m "fix(sales): convert module 1 UI to maintainable JavaScript"
git push -u origin fix/module-1-review-readiness
```

The previously uncommitted `docs/integration/post-merge-requirements-audit-2026-12-31.md` should be reviewed and staged separately if the project lead wants to publish it. The commands above are documentation only and were **not executed**.
