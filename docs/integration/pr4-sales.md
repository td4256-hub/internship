# PR #4 integration review — 2026-12-27

Source: td4256-hub/internship PR #4, feature/dhiti-sales-billing at 274897aaf39312a29ebcf1b90fb49749ab87dcbe. Main fetched at abe812d (authentication PR #3 merged). Existing checkout feat/auth-rbac at be26162 was clean and remains untouched. Integration work remains uncommitted on integration/pr4-sales. Its worktree was moved from /tmp/internship-pr4 to the permanent /home/prayas/projects/internship-pr4 after hosted verification; see the preservation commands below. No commit, push, PR or merge was made.

## Findings and corrections

- **Product requirement:** service/installation items were enabled by the original UI, proposed classification and Postman fixture. The UI/fixture now use physical products only. Forward migration 014 constrains every catalogue row to goods. 013 is preserved byte-for-byte, including its original comments; it is never deployed alone as the completed sales integration.
- **Runtime blocker:** original startup rejected any business grants. Startup now inspects exact effective column privileges, inherited ownership, RLS and restricted role flags, allowing only the reviewed maximum. Product UPDATE, official numbers, issuance metadata, payment/inventory writes, broad table writes and TRUNCATE remain prohibited.
- **Missing grants/RLS/permissions:** 014 supplies 13 actor-aware sales policies, limited grants and six permissions for owner/sales staff. It creates no login and reuses vhir_runtime membership. Authorization includes accepting a shared directory and shared invoice pool for permitted owner/sales staff.
- **RLS integration defect:** PostgreSQL UPDATE visibility applies to SELECT FOR UPDATE. Originally, repeated submission under real RLS produced 404. Eligibility is now checked on the visible invoice before locking, preserving 409 for locked/stale drafts.
- **Rates:** the original environment switches could enable unresolved discount/demo tax. Both are hard-disabled at zero in the API and restricted-runtime trigger. Generic exact-decimal arithmetic remains independently tested. The product-only Postman fixture totals 1000.00, not the historical 945.00 demo.
- **Architecture:** the client is TypeScript again; new money arithmetic is typed. HTTP controllers delegate to sales services, which delegate SQL to stores. Zod remains strict, app.ts remains importable and resource shutdown remains in server.ts. Catalogue reads use transaction snapshots instead of requesting product UPDATE solely for FOR SHARE.
- **Safety:** no maintenance connection is imported by app.ts/server.ts or sales runtime code; verified CA/hostname TLS remains unchanged. Forward-only migration validation and isolated real PostgreSQL testing precede any shared application.

## All 34 original changed files reviewed

| Files | Review |
| --- | --- |
| Development_Status.md | Distinguished reported local completion from hosted evidence; added current integration results |
| client/eslint.config.js; client/tsconfig.app.json; client/src/App.tsx | Reviewed route protection/build/lint wiring; restored TypeScript-only client configuration |
| client/src/sales/Sales.jsx | Reviewed all 844 lines; converted to Sales.tsx, removed services, retained customer/catalogue/editor/preview/submission UX |
| client/src/sales/sales.css | Reviewed all responsive/style rules; retained existing stylesheet and Tailwind utilities |
| docs/api/Sales.postman_collection.json; docs/api/Sales.postman_environment.json | Reviewed all 19 requests/assertions and sanitized variables; switched to product-only zero-rate fixture |
| docs/api/sales.md | Rewrote contract, policy, authorization and verification instructions to match integration |
| docs/api/customer.png; customers.png; edit-customer.png; editor.png; invoices.png; mobile.png; new-customer.png; picker.png; preview-desktop.png; preview.png; product-detail.png; products.png; submitted.png; tablet.png | Visually inspected all 14 images; preserved as explicitly historical simulated evidence, with obsolete services/demo rates documented |
| server/database/migrations/013_sales_drafts.sql | Reviewed all statements against 001–012 and downstream invariants; unchanged; 014 supplies product-only restriction and permissions |
| server/scripts/sales-review.js | Reviewed full maintenance-only report; executed read-only on hosted Supabase, rolled back |
| server/src/app.ts; server/tsconfig.json | Reviewed route registration and JS inclusion; auth lifecycle retained |
| server/src/sales/customer.js; invoices.js; money.js; routes.js; store.js | Reviewed every original line; kept validation, exact decimals, saved prices, parameter binding, reconciliation and atomic submission; introduced controller/service/store separation and actor-scoped transactions |
| server/tests/money.test.js; server/tests/sales.test.js | Reviewed every test; expanded rate, inactive, actor, privilege and real SQL/RLS coverage |

## Hosted baseline evidence from the initial review

- Initial migration status verified 001–012 applied with matching checksums and 013/014 pending. The subsequent explicitly authorized rollout below supersedes that pending state.
- Existing main/012 schema checker passed: 24 tables with RLS, 11 policies, 46 foreign keys, 52 checks, 16 unique constraints, 24 primary keys and 67 indexes. The Auth identity FK and restricted runtime role passed.
- Dhiti's exact read-only sales-review.js completed: existing columns, constraints, indexes, permissions, runtime grants and history inspected without exposing rows or credentials.
- Existing runtime login passed both original and updated startup validation. Restricted runtime active-owner lookup returned business_owner with users.read/users.create/users.manage. The live Supabase Auth endpoint rejected an invalid bearer.
- The 013 issued-number preflight found zero issued invoices with missing/blank numbers.
- Prior successful owner browser sign-in, /auth/me, /users and sign-out remain user-confirmed evidence in Development_Status.md. No owner password/session or approved disposable test identities are configured here; this run does not claim a new live sign-in/sign-out test.

## Exact hosted authorization package — APPLIED with explicit user authorization

Review the exact SQL files, not just this summary:

1. [013_sales_drafts.sql](../../server/database/migrations/013_sales_drafts.sql), SHA-256 `ce7f012ce2ae75e0a9853f3dcea490bf3533b71e647c1969f43a091f5ed9dc84`.
2. [014_sales_runtime.sql](../../server/database/migrations/014_sales_runtime.sql), SHA-256 `3d17da056a3b27e3a815a15b0a6d28ca9b2f1cd5db5b249cb529dea6acc27aec`.

013 permits null pre-issue numbers, preserves UNIQUE numbering and requires a nonblank issued number; adds positive revision, nullable pricing snapshots, valid due date, customer activity, unit and the original stock classification. Existing values are retained; legacy pricing snapshots remain null for manual review. 014 adds products_goods_only, the narrowly scoped permission helper and transition guard, 13 RLS policies and these grants to the existing vhir_runtime role:

| Table | SELECT | INSERT columns | UPDATE columns | DELETE |
| --- | --- | --- | --- | --- |
| customers | Yes | customer_name,email,phone,billing_address,is_active | Same | No |
| categories, products | Yes | None | None | No |
| invoices | Yes | customer_id,invoice_date,due_date,discount_percent,demo_tax_percent,subtotal,discount_amount,tax_amount,created_by | customer_id,invoice_date,due_date,discount_percent,demo_tax_percent,subtotal,discount_amount,tax_amount,revision,invoice_status,approval_status,submitted_by,submitted_at | No |
| invoice_items | Yes | invoice_id,product_id,quantity,unit_price | None | Editable draft lines only |
| approval_history | Visible invoice events only | invoice_id,submission_number,event_type,submitted_by,submitted_at | None | No |

Only submitted history events and draft→pending submission are permitted. UPDATE policies and the trigger reject approval/issuance; column grants exclude number/issue/payment/fulfillment fields. Existing users/roles/permissions access from 012 is retained. No new permission or grant authorizes stock, payments, approvals or issuance. No browser database grants change. No new login, secret rotation or Auth identity change is included.

The user explicitly authorized this exact package for the existing development target. The preflight, existing runner apply, status and schema checks below have now completed. These are the retained rollout instructions for audit: first verify target/history/hashes, then run the existing `npm run db:migrate`; it must apply exactly 013 and 014, followed by status and schema verification. Do not start the sales application between the two pending migrations. The runner commits migrations individually: if 014 fails, stop with sales disabled and inspect status; do not rewrite/rollback 013 or run the old sales PR against the partial schema. All tables retain RLS throughout.

This authorization does not authorize hosted business test writes, creating Auth identities, or using the shared project as a disposable database. Those require an explicitly approved disposable Supabase target and provisioned test accounts/records. Never insert directly into hosted auth.users.

## Isolated validation and test evidence

- PostgreSQL 17 disposable container, localhost-only transport; all 14 migrations executed through the existing runner. Replay applied zero; history contains 14 matching checksums. No shared database resets or RLS/TLS bypasses were used.
- Full updated schema checker passed against the isolated 14-migration schema, including 24 RLS tables, 24 policies, 59 checks, unchanged 46 FKs/16 uniques/24 PKs/67 indexes and exact column grant maximums.
- Local unit/Supertest suite: 61 passing tests, up from 55 baseline.
- Isolated SQL/API/RLS suite: 11 passing tests (including schema/actor reset and the Newman run). Customer creation/edit/read, product selection, strict price validation, unnumbered draft creation, editing, refresh/persistence through new requests, submission, owner visibility, inactive/unrelated/unauthenticated denials, stale revisions, duplicate submit, locked edits, injected rollback after line writes, direct SQL denials and zero inventory/payment side effects. Separate real restricted-login transactions verify the actor clears after commit/pool reuse.
- Existing database foundation suite: 21 rollback-only tests passed against isolated PostgreSQL after 014, covering constraints, approvals, inventory posting, payments, RLS and transaction behavior.
- Newman: all 19 product-only zero-rate requests/assertions pass against the actual isolated PostgreSQL/RLS API. Auth bearer verification is synthetic in this suite; active user lookup and permissions use real SQL/RLS. All fixture records/identities are synthetic local records and roll back at teardown. This is not a hosted Supabase result or a browser refresh test.
- Build, lint, TypeScript and 14-file migration validation pass. Package dependencies and package-lock.json are unchanged; Newman was installed only in a temporary tools directory.

## Downstream compatibility and remaining gates

No approval, inventory or payment module functionality was added. The submitted/pending state plus immutable append-only submission event matches the existing approval schema. Product-only invoices retain inventory compatibility. No numbering sequence is consumed at draft/submission; uniqueness and issued-number requirements remain. Payment status stays unpaid, fulfillment stays pending and issued_at stays null. Actual stock movements, balances, draft inventory and payments remain unchanged in isolated tests. Future owner approval/issuance permissions and business-rate decisions require their own review.

**Not ready to merge yet.** The hosted schema gate has passed. Remaining external gates are existing-owner credentials/session, an explicitly approved disposable Supabase target, and explicit authorization for its identities/fixtures (including committed browser fixtures). Then run actual hosted sign-in, create/edit/reload/session-restoration/submission, sales/inactive/unrelated authorization, concurrency/rollback and side-effect checks plus a browser walkthrough. No hosted sales lifecycle write claim is made. No commit/push/merge is authorized.


## Authorized hosted rollout results — 2026-12-27

The user authorized applying the exact reviewed 013 and 014 to the existing VHIR ERP development project, conditional on matching target identity, hashes and preflight. The original ignored server/client configuration matched project `ceqdkgsmdenpawrgttpk`; both database URLs matched that reference and transaction pooler port 6543. Maintenance and runtime users differ. PostgreSQL version number was 170012. Verified CA/hostname TLS stayed enabled throughout. Preflight confirmed exactly 12 matching applied migrations, only 013/014 pending, 24 RLS-enabled tables and zero issued invoices with invalid official numbers.

The existing runner returned `Applied 2 migration(s)`:

| Migration | Recorded applied_at UTC | SHA-256 |
| --- | --- | --- |
| 013_sales_drafts.sql | 2026-12-27T14:06:07.238Z | ce7f012ce2ae75e0a9853f3dcea490bf3533b71e647c1969f43a091f5ed9dc84 |
| 014_sales_runtime.sql | 2026-12-27T14:06:10.513Z | 3d17da056a3b27e3a815a15b0a6d28ca9b2f1cd5db5b249cb529dea6acc27aec |

Post-apply checks confirmed 14 matching applied migrations and 0 pending. Replaying the existing runner returned `Applied 0 migration(s)` and retained 14/0 status. No applied SQL file, credential, login or Auth identity was changed by this work beyond the exact authorized schema/permission package. No hosted test identities or business records were created and no cleanup was attempted.

The hosted schema checker passed: 24 RLS tables, 24 policies, 59 checks, 46 FKs, 16 unique constraints, 24 PKs, 67 indexes and 27 explicitly named indexes. A separate read-only comparison against fresh isolated PostgreSQL matched all 189 columns, 145 constraints, 67 indexes, 24 policy definitions, 14 trigger definitions and 17 migration-defined functions. This compares actual expressions/definitions, not only counts or policy names.

Actual restricted-login validation passed after migration. The existing owner's active application lookup now has all six sales permissions. Owner-context RLS customer/product/category reads succeeded without printing row contents. Actor-free and unprovisioned actor access failed closed. Runtime grants exclude payment/inventory/product writes and invoice number, issuance, payment/fulfillment fields. SQL EXPLAIN planning of prohibited issue-number, inventory, payment and product writes failed with permission code 42501; those statements were never executed. Approval/transition policies exactly match the isolated database where real SQL approval/issuance denials passed. A live sales-account assertion still requires an approved identity.

Actual API health returned 200; ten unauthenticated protected read/write requests returned 401, and an invalid token was rejected through live Supabase Auth. A fresh owner password sign-in and bearer-authenticated positive API run are **blocked**, because no owner credentials or usable browser session is configured. Existing user-confirmed sign-in/sign-out remains historical evidence and is not relabeled as a new result. `server/scripts/owner-access-review.ts` is ready to perform sign-in, users/sales reads, refresh and local-scope sign-out when ignored credentials are provided. It never logs credentials/tokens/rows or signs out the owner's other sessions.

All local checks were rerun after rollout: 61 unit/Supertest tests, 11 real isolated integration checks including all 19 Newman assertions, and 21 existing rollback-only database tests passed. Production builds, lint, typecheck, strict typechecking of the new review scripts, migration validation and diff checks passed. Isolated fixtures were rolled back and the disposable local PostgreSQL container was removed afterward.

The original feat/auth-rbac checkout is deliberately unchanged. Its old startup grant validator predates business access and rejects the new sales grants on restart. Run the integrated application from the permanent integration worktree with the existing ignored server configuration; do not use the old checkout's server to validate the integrated module. No production deployment or shared API process replacement was performed.

## Acceptance criteria and exact remaining blockers

| Criterion | Result and evidence |
| --- | --- |
| 1. Verify target and history | PASS: ceqdkgsmdenpawrgttpk matched client/Auth/two poolers; 001–012 hashes matched before apply |
| 2. Apply exact 013/014 | PASS: existing runner applied 2; hashes/timestamps recorded above |
| 3. Verify schema/RLS/runtime | PASS: 24 RLS tables/24 policies, exact effective column grants, and all catalog definitions matched isolated SQL |
| 4. Verify replay | PASS: runner applied 0; 14 applied/0 pending |
| 5. Existing owner sign-in and authenticated API | BLOCKED: no credentials/session; active-owner restricted lookup and live invalid-token rejection passed; fresh positive bearer test not claimed |
| 6. Identify approved disposable target | No approved/configured target found in available workspace; exact creation/configuration instructions in sales-hosted-testing.md |
| 7. Explicit fixture approval | Requested, still pending; zero hosted test identities/business records created |
| 8. Hosted customer/catalogue/draft/edit/preview/submit | BLOCKED on approved disposable target and fixtures. Existing-owner RLS directory reads passed; full lifecycle passed locally |
| 9. Browser refresh persistence | BLOCKED on browser/session and approved committed disposable fixtures; API reread persistence passed locally |
| 10. Duplicate, denial and revision checks | Isolated real PostgreSQL passed; hosted unauthenticated/invalid/unprovisioned denials passed. Live sales duplicate/revision tests remain blocked |
| 11. Sales cannot approve/issue/stock/pay | Hosted exact grants/policies and no-execution permission probes passed; isolated SQL/API denials passed. Actual hosted sales identity test remains blocked |
| 12. Draft/submission side effects | Isolated zero-inventory/payment assertions passed; actual hosted draft/submission comparison remains blocked, because no hosted fixture writes are approved |
| 13. Authorized cleanup only | PASS for current scope: no hosted test data created/deleted. No Auth identities or unrelated records modified |
| 14. All checks rerun | PASS: 61 local + 11 isolated + 21 foundation tests, 19 Newman assertions, build/lint/typecheck/migration validation |
| 15. Documentation | PASS: this report, Development_Status.md, API guide and disposable setup instructions updated |
| 16. Preserve and transfer work | PASS: same integration/pr4-sales branch and all uncommitted/untracked work preserved in permanent worktree; commands below |

No disposable hosted project credentials or provisioning administration access is available. Creating one, bootstrapping it, creating Auth identities/app mappings and committing browser fixtures require the exact target and explicit approval. The proposed fixture plan covers four identities, one category/three goods, at most five customers/five invoices plus lines/submission history, and no inventory/payment data or deletion. See [the exact setup and acceptance procedure](sales-hosted-testing.md). Pending time is not approval.

## Permanent worktree preservation and exact Git commands

The direct Git worktree move encountered a cross-filesystem EXDEV limit. The worktree was copied intact, verified file-for-file, and registered at its permanent location with git worktree repair, preserving its existing integration/pr4-sales branch, tracked edits, untracked source files and ignored build artifacts. The temporary copy remains a backup with its duplicate .git pointer removed after verification. No stash, commit, merge, checkout overwrite or source-branch change is needed. The original checkout remains clean.

Exact transfer commands used (already completed; do not recopy over the existing permanent checkout):

```bash
# The ordinary worktree move failed with EXDEV; no source work was lost.
# Copy only when the destination does not already exist:
test ! -e /home/prayas/projects/internship-pr4 && \
  cp -a /tmp/internship-pr4 /home/prayas/projects/internship-pr4
# Verify the copy file-for-file, including untracked/ignored files, before repair.
git -C /home/prayas/projects/internship worktree repair \
  /home/prayas/projects/internship-pr4
```

A SHA-256/relative-path/symlink-target manifest comparison verified the copied tree before repair. After checking branch/status/diff and registration, only the obsolete `/tmp/internship-pr4/.git` pointer was removed from the backup. Its source files remain intact. Do not run Git commands in that backup; use the registered permanent worktree. No migration, source branch or existing checkout was overwritten.

Verify the permanent checkout:

```bash
git -C /home/prayas/projects/internship-pr4 branch --show-current
git -C /home/prayas/projects/internship-pr4 status --short
git -C /home/prayas/projects/internship-pr4 diff --check
git -C /home/prayas/projects/internship worktree list
```

The branch command must show integration/pr4-sales. Git diff alone does not show new untracked files, so review both status and the untracked source before any later authorized commit. Install dependencies with `npm ci` in the permanent worktree when needed; no credentials are copied from the original checkout. Nothing has been committed, pushed or merged.


## Follow-up hosted test authorization and current blocker

The user has now authorized controlled fixtures on the existing development project, contingent on no real business data being affected. Read-only counts confirmed every inspected business table has zero rows; Auth has one pre-existing identity. Thus no existing business rows would be selected or modified by fixture tests. `approval_history` is append-only with restrictive FKs, so submitted test records cannot be fully removed without changing audit constraints. Any authorized run will record exact created IDs and leave an audited submitted fixture plus an inactive test account if those constraints apply. No fixture has yet been created.

The original server `.env` was copied without overwrite to the ignored, mode-0600 permanent worktree file. Neither original nor copy currently contains a `SUPABASE_SERVICE_ROLE_KEY` variable, and no ignored owner credentials file is present. The user has been asked to identify the configured key's path or add it to the original file. Once the key and manual owner credentials are available, continue the hosted Auth and sales lifecycle checks under this new approval. The prior disposable-project instructions remain as an alternative but no longer describe the only authorized target.


## Authorized hosted lifecycle and browser verification — run `dc694af3-cfd8-4edd-9b5c-d2c7fca4c2bc`

The user explicitly authorized controlled fixtures on the existing development project and retention of immutable submitted test invoices. Immediately before fixture creation, all inspected business tables were empty; only the pre-existing owner Auth identity existed. The backend `sb_secret_` key was present in an ignored 0600 server environment file. Its value was never printed. Auth Admin `listUsers` and supported `createUser` calls succeeded. No direct hosted `auth.users` writes were made.

Created four disposable Auth/application users: sales, inactive sales, unrelated finance and an owner for browser queue verification. The fixture uses one physical-product category and three goods priced 100.00, 250.00 and 200.00. The first hosted API flow created and edited a synthetic customer, created an unnumbered 1000.00 invoice from quantities 3/2/1 at zero rates, edited and reread it, rejected a stale revision, submitted it once and rejected duplicate submission and a locked edit. Active sales could not access `/users`; inactive sales and unrelated finance received 403. Real Supabase Auth issued each disposable session and the API used the existing restricted runtime login. The submitted invoice produced exactly one approval event. Payments, stock movements and inventory balances stayed zero.

Chrome exercised the integrated React app at desktop and mobile sizes. Sales signed in, reopened the invoice directory after a full browser reload, viewed the persisted submitted preview and signed out. The disposable owner signed in on mobile, saw the pending invoice in the owner-visible list and signed out. This was a real hosted Auth/API/database browser flow, not a mocked UI. The pre-existing owner's password sign-in remains unverified because `server/.env.owner-review` was absent from both the original and permanent worktrees. The disposable owner check does not substitute for that specific acceptance item.

The sanitized hosted Postman collection passed all 19 assertions. An initial wrapper reported failure because it parsed the Newman CLI summary incorrectly; the JSON-reporter rerun showed 19 assertions, zero failures. That initial run also created valid fixtures. Direct restricted SQL attempts to approve, issue, make a decision, alter a product, alter inventory and insert a payment were denied. A synthetic restricted customer insert followed by ROLLBACK left no probe row. The first global-count rollback assertion raced with the concurrently running Postman customer creation; it was corrected to query only the probe row and passed on rerun. No real business row was touched by either probe.

Safe cleanup removed the three unreferenced disposable owner, inactive and finance identities and their application users. The audit-linked sales application user was deactivated and its Auth identity retained because invoice and approval foreign keys reference it. The generated fixture credential file was removed. The following audited fixtures remain as explicitly authorized: **3 synthetic customers, 3 physical products, 1 synthetic category, 3 submitted invoices, 9 invoice items and 3 immutable submitted approval events**, plus the inactive sales identity. Their exact IDs, run label and cleanup state are recorded in ignored 0600 `server/.sales-hosted-manifest.json`; the manifest is not tracked or committed. No payment, stock movement or inventory balance was created. Approval history was not deleted or bypassed.

Final hosted migration status returned 14 applied, 0 pending. Local regressions after this run: 61 unit/Supertest tests, 11 isolated SQL/API/RLS checks including 19 isolated Newman assertions, 21 rollback-only foundation database tests, client/server build, lint, typecheck and migration validation all passed. The build warned about a large client chunk, which did not fail the build. Final hosted schema and fixture-count recheck are recorded in the command results; see Development_Status.md.

Remaining acceptance limit: the existing owner's personal password sign-in and `/auth/me` access cannot be verified until the manually entered `OWNER_REVIEW_EMAIL` and `OWNER_REVIEW_PASSWORD` file is present. The requested temporary owner-review file does not exist at either expected path, so there was nothing to remove. All disposable browser sessions were signed out, and the generated fixture credential file was deleted. The integration work is not committed, pushed or merged. PR #4 remains pending this specific owner check and final review of the uncommitted diff.


## Final existing-owner acceptance and PR handoff

The user supplied the temporary ignored owner credential file. Its required fields were nonempty and its file mode was 0600. A fresh password sign-in succeeded against the existing owner identity. `/auth/me` matched the signed-in Auth UUID, returned `business_owner`, and included all nine required `users.read`, `users.create`, `users.manage`, `customers.read`, `customers.write`, `products.read`, `invoices.read`, `invoices.write` and `invoices.submit` permissions. Authenticated `/users`, customer, product, invoice and sales-policy reads returned 200. Refreshing the session preserved identity, role and permissions. Local-scope sign-out cleared only this review session. The owner credential file was then removed. No credentials, tokens or business rows were printed or written.

The remaining functional acceptance criterion is now complete. PR #4's **integration corrections are ready for commit and PR update**, with hosted lifecycle, browser, permission, cleanup and regression evidence above. The current public PR still has head `274897aaf39312a29ebcf1b90fb49749ab87dcbe` because commit and push were explicitly withheld, so the published PR is **not yet ready to merge as it stands**. After the integration commit is pushed to Dhiti's source branch, confirm GitHub checks and review the final PR diff before merging. No commit, push or merge has been performed here.

The one-off, project-pinned fixture creation and cleanup runners are preserved locally in ignored `server/.integration-local/`, alongside the ignored 0600 fixture manifest. They will not be added to PR #4 by the commands below. Reusable application code, rollback-only integration tests, read-only review scripts and documentation remain in the worktree.

Exact future commands to update Dhiti's existing PR #4, when commit/push are authorized:

```bash
cd /home/prayas/projects/internship-pr4
git fetch origin
# Stop if Dhiti's source branch moved since this review.
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/feature/dhiti-sales-billing)"
git status --short
git diff --check
git add -A
git diff --cached --check
git diff --cached --stat
git diff --cached --name-only
# Confirm this staged list contains no .env, .sales-hosted-manifest.json, or .integration-local paths.
git commit -m "fix(sales): integrate product-only billing with restricted runtime"
git push origin HEAD:feature/dhiti-sales-billing
gh pr view 4 --json headRefOid,mergeable,statusCheckRollup
```

The source branch is currently identical to this worktree's HEAD at `274897a`; `main` is `abe812d`. The push above is a normal fast-forward if the source branch remains unchanged. The `test` command must pass before staging or committing. Review the staged filenames and resulting PR checks before merging.
