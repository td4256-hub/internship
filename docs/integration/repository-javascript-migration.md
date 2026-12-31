# Repository-wide JavaScript migration — 2026-12-31

## Scope and recovery

The original project requested JavaScript; the project lead explicitly authorized converting the whole repository. The starting branch was `fix/module-1-review-readiness` at `0348a86d704315644707e0633a1828a82cc2dd71`, with a clean worktree. The verified baseline was build/typecheck/lint, 63 unit/API tests, 21 foundation SQL tests, 13 Sales isolated tests, 19 Newman assertions, 16 PostgreSQL 17 migrations with zero replay, and desktop/mobile isolated browser verification. Hosted acceptance was pending. No commit, push, merge, deployment, hosted write, Auth identity change, or SQL migration change occurred.

A private credential-free preconversion archive is at `/tmp/vhir-repository-pre-js-2027-01-01.tar.gz` (0600; SHA-256 `38a5350480b1d15e817a09b652a5592c6d6f566b70d5c9885140611184dbfa61`). It excludes Git internals, dependencies, builds, confidential references, environment files and build-info. To recover, run `mkdir -p /tmp/vhir-recovery && tar -xzf /tmp/vhir-repository-pre-js-2027-01-01.tar.gz -C /tmp/vhir-recovery`, inspect the desired file there, then copy only selected files to the worktree. Do not extract over the worktree. This archive is temporary local evidence, not a tracked project artifact; the starting Git commit is the durable baseline.

## Source inventory and conversion

Counts include authored client/server source and tooling, exclude dependencies, builds and ignored confidential references. The baseline had **17 `.js`, 2 `.jsx`, 38 `.ts`, 2 `.tsx`, 0 `.mts`/`.cts`, and 0 application-owned `.d.ts`** files. Current source has **55 `.js`, 4 `.jsx`, and 0 `.ts`/`.tsx`/`.mts`/`.cts`/`.d.ts`** files. The new `.mjs` production copy-build script is additional JavaScript tooling. All 40 TS/TSX files were converted from authored source while preserving readable JSX; no transpiler-generated `_jsx`/`_jsxs` output is maintained.

| Area | Converted files (extension before conversion) |
|---|---|
| Client shell, Auth/API and build | `App.tsx`, `main.tsx`, `services/api.ts`, `services/supabase.ts`, `vite.config.ts` |
| API entry and Auth | `src/app.ts`, `src/server.ts`, `src/auth/{controller,dependencies,middleware,routes,service,types,validators}.ts`, `src/middleware/error.ts` |
| Database, environment and security | `src/config/{auth-admin,env,migration-database,runtime-database,runtime-privileges,supabase}.ts`, `src/utils/{db-check,migration-cli,migrations,schema-check}.ts` |
| Tests and isolated integration | `tests/{auth,health,migrations,runtime-privileges}.test.ts`, `integration/{database-isolated.setup,database.spec,sales-isolated.spec}.ts` |
| Review/database scripts and test configuration | `scripts/{auth-sales-readonly,isolated-migrate,owner-access-review,sales-hosted-preflight,sales-hosted-readonly,sales-schema-compare}.ts`, `vitest.config.ts`, `vitest.database-isolated.config.ts` |

Existing Sales/Finance JS and `Sales.jsx` were preserved. Type-only imports, annotations, assertions, generics and interfaces were removed after source inspection; runtime role values, Zod schemas, actual guards, request handling, SQL parameter binding, transactions and exports remain. TypeScript configs and direct `typescript`, `typescript-eslint`, `tsx` and `@types/*` development dependencies were removed. Third-party declaration files in dependencies are not application source. Client ESLint uses React JSX usage rules; server ESLint parses JS. `eslint-plugin-react` was added and `package-lock.json` updated. `npm run typecheck` remains a compatibility alias to `staticcheck`, which runs ESLint syntax/static checks, **not** TypeScript compilation. Vite builds JSX; `server/scripts/build.mjs` copies maintained JS and the tracked Supabase CA to `server/dist`, and production starts with plain Node. No TypeScript runtime loader or compiler is needed.

Important contracts remain enforced at runtime: Zod validates environment, Auth and business input; server permission middleware checks bearer/active user/role; SQL uses bound parameters and restricted runtime access; PostgreSQL constraints/RLS/grants enforce data integrity. TypeScript's compile-time guarantees are gone; JSDoc remains useful for editor navigation but does not replace runtime validation. The Auth dependency now avoids logging raw Supabase error details or URLs, reducing sensitive diagnostic exposure without changing the API response. No API path, method, request/response contract, HTTP status, monetary calculation or migration was intentionally changed.

## Verification and equivalence

| Gate | Before | After |
|---|---|---|
| Production build | Pass | Pass; client asset hash remains `index-CoNn9NVo.js` |
| Static verification / lint | TypeScript typecheck and ESLint pass | JavaScript ESLint/staticcheck and lint pass; no TS compiler claim |
| Unit/API | 63/63 | 63/63 |
| Foundation PostgreSQL | 21/21 | 21/21 |
| Sales isolated integration | 13/13 | 13/13 |
| Newman | 19/19 | 19/19 within Sales suite |
| Local migration validation | 16 valid | 16 valid |
| Disposable PostgreSQL 17 | 16 migrations, zero replay | 16 migrations, zero replay; schema/grant/RLS suites pass |
| Rollback | Zero business rows | Zero customers, invoices, items, payments and stock movements after test teardown |
| Desktop/mobile Chromium | Pass, synthetic Auth | Pass, synthetic Auth and real isolated API/PostgreSQL |
| Hosted Supabase | Pending | Pending: read-only status reached pooler but failed password authentication for configured maintenance user |

The Sales browser fixture reproduced draft totals of 800.00, edited totals of 900.00 and rejected-draft resubmission total of 1,150.00. The same customer/invoice lifecycle, revision conflicts, owner read, submission lock, rejection history and forbidden stock/payment operations pass the unchanged real-SQL assertions. The client production JS asset hash is identical to the baseline, evidence of equivalent client executable output. Server API tests and isolated SQL/Newman checks are the executed compatibility evidence; a byte-for-byte normalized API capture across both versions was not produced. Finance navigation was opened in Chromium; Finance accounting accuracy was outside this conversion check. The isolated browser intercepts Supabase Auth with synthetic sessions; live hosted sign-in was not tested. Fresh screenshots: [draft](screenshots/repository-javascript-draft.png), [mobile submission](screenshots/repository-javascript-submitted-mobile.png), [resubmission](screenshots/repository-javascript-resubmitted.png), [Finance navigation](screenshots/repository-javascript-finance.png).

A first final test attempt inside the restricted sandbox failed 44 loopback-binding API tests with `listen EPERM 127.0.0.1`; rerunning with permitted loopback access passed 63/63. This was an environment restriction, not an application regression. The Sales isolated suite emits an existing `pg` warning about overlapping queries on one test client; its concurrency assertions pass, but that harness should be reviewed before a future `pg` major upgrade. The Vite bundle-size warning is nonblocking. Hosted schema, checksum, 015/016 status and real Auth acceptance remain unknown. The lead must repair the ignored maintenance login and rerun read-only `npm run db:migrate:status` and `npm run db:schema:check`. No hosted migration should be applied for this language change.

## Startup and demonstration

Run `npm install`, configure ignored `client/.env` and `server/.env` from the examples, then `npm run build`, `npm run staticcheck`, `npm run lint`, `npm test`, and `npm run dev`. Production API startup is `npm run start -w server` after build. For the isolated demonstration, create a **new empty** PostgreSQL 17 instance bound to `127.0.0.1:55434`; from `server/` run `node scripts/isolated-migrate.js`, then from root run `npm run db:test:isolated` and `npm run test:sales:isolated`. Set `NEWMAN_BIN`, `PLAYWRIGHT_MODULE` and `BROWSER_BIN` to locally installed external test tools to include Postman and browser stages. See [demo guide](module-1-demo-guide.md). The fixture must never target a shared or hosted database.

## Pre-commit and verdict

The source inventory contains no application-owned TypeScript, no generated JSX runtime source, and no duplicate TS/JS implementation. Historical SQL migrations are unchanged; ignored credentials/confidential references and build artifacts are not staged. Review `git status --short`, `git diff --check`, `git diff --stat`, and new untracked JS/docs/screenshots before any future commit. Recommended message: `refactor: migrate VHIR ERP source and tooling to JavaScript`.

For a future lead-authorized commit and push, after reviewing the staging list, run:

```bash
git add -A -- client server package.json package-lock.json README.md Development_Status.md docs
git diff --cached --check
git diff --cached --name-only
git commit -m "refactor: migrate VHIR ERP source and tooling to JavaScript"
git push -u origin fix/module-1-review-readiness
```

Those commands are instructions only and were not executed. 

**Verdicts:** repository-wide JavaScript compliance passes; functional and security equivalence pass for executed local/isolated checks, with live Auth unverified; database compatibility passes on disposable PostgreSQL; Module 1 isolated demonstration is ready; hosted acceptance is pending; overall ERP completion is pending external owner, purchase, inventory/dispatch and cross-module workflows. Do not present the isolated Approval rejection fixture as a production decision endpoint.
