# Disposable Supabase testing setup and authorization

No approved disposable hosted target is configured in the available workspace. The existing development project is `ceqdkgsmdenpawrgttpk`; it is not a disposable test target. Its exact migrations 013/014 have been separately authorized and applied. No hosted test identities or business records were created.

## Approval required before provisioning

Identify a different project reference and explicitly approve its bootstrap, restricted login and fixtures before executing writes. Proposed scope:

- Four supported Supabase Auth accounts: disposable owner, sales, inactive sales and unrelated finance; four corresponding application users. The inactive case has an active Auth identity but `public.users.is_active=false`.
- One category and three physical products at 100.00, 250.00 and 200.00. No services, inventory balances, stock movements or payments.
- At most five synthetic customers and five invoices with line items and submission events. Rates stay zero. Browser persistence requires committed fixtures on this disposable target; explicitly approve that exception to the rollback-only convention. Existing rollback-only suites remain unchanged.
- No deletion is included in this proposal. Submitted history is append-only and has restrictive foreign keys. Do not disable triggers/RLS or force-delete history to clean up. Retain a run manifest of created IDs in an ignored local file, then request separate approval for an appropriate cleanup or complete disposable-project removal. Never remove the shared development project.

Provision Auth accounts through Dashboard Authentication user creation or the server-only [Auth Admin createUser API](https://supabase.com/docs/reference/javascript/auth-admin-createuser), with synthetic addresses at a test domain and unique secrets. Never insert/update hosted `auth.users` with SQL. API credentials and provisioning keys stay server-side and out of chat/Git.

## Create and configure a new target

1. After approval for creating the project, open the Supabase Dashboard and create a new project in the chosen organization, named `VHIR ERP PR4 disposable`. Choose a region, set a unique generated database password in the team's secret manager, and wait for database/Auth readiness. Do not restore or import development data. Supabase documents project creation in its [React quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/reactjs); this repository's SQL replaces its tutorial sample schema.
2. Record the new project reference. It must differ from `ceqdkgsmdenpawrgttpk`. From the project's Connect/API-key controls, obtain its project URL, publishable key and transaction pooler details for port 6543. These must all point to the new reference. Follow the [database connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres). Use the repository's verified CA/hostname configuration; if this target needs a different official CA, stop and review that certificate rather than disabling verification.
3. Create ignored `server/.env.sales-hosted`, permissions 0600. Never overwrite `server/.env` or use the existing development connection as a fallback. Example fields (replace placeholders locally):

   ```dotenv
   SUPABASE_URL=https://<new-project-ref>.supabase.co
   SUPABASE_PUBLISHABLE_KEY=<new-target-publishable-key>
   DATABASE_URL=<new-target-maintenance-transaction-pooler-url>
   RUNTIME_DATABASE_URL=<new-target-restricted-transaction-pooler-url>
   PORT=4319
   CLIENT_URL=http://localhost:5174
   ```

   Omit SSL/TLS query options from both database URLs. Ensure the URL usernames contain the new project's suffix, and the runtime user differs from maintenance. `DATABASE_URL` is only consumed by maintenance tools; the API uses `RUNTIME_DATABASE_URL`.
4. Check the new target is empty and migration status is 0 applied, 14 pending. Only after explicit authorization for this project's bootstrap, use this repository's existing runner:

   ```bash
   cd ~/projects/internship-pr4
   npm ci
   npm run db:migrate:validate
   DOTENV_CONFIG_PATH="$PWD/server/.env.sales-hosted" npm run db:migrate:status
   DOTENV_CONFIG_PATH="$PWD/server/.env.sales-hosted" npm run db:migrate
   DOTENV_CONFIG_PATH="$PWD/server/.env.sales-hosted" npm run db:migrate:status
   ```

   Expect exactly 14 applied and 0 pending, then zero additional migrations on replay. Do not reset a nonempty target or initialize the custom history from assumptions. The existing `sales-hosted-preflight.ts` is intentionally pinned to the authorized development project and must reject this disposable target; independently confirm the new target reference and hashes before its bootstrap.
5. Reuse an existing suitably restricted login on that target if available. A brand-new project needs a separately authorized limited login after migrations have created `vhir_runtime`. Review the following scope; it grants no direct business privileges and no elevated attributes:

   ```sql
   CREATE ROLE vhir_sales_test_runtime LOGIN INHERIT NOSUPERUSER NOCREATEDB
     NOCREATEROLE NOREPLICATION NOBYPASSRLS;
   GRANT vhir_runtime TO vhir_sales_test_runtime;
   ```

   Set that login's unique password through an approved secret-handling administration flow (for example interactive `psql` `\password` over verified TLS), never a committed SQL statement or shell argument. Construct its transaction pooler URL from the target's Connect details and store it only in the ignored file. Then run the schema checker with the new maintenance configuration and the runtime startup validation against the new restricted connection.
6. After explicit fixture approval, provision the four test identities through supported Auth, then create only their matching application rows using the approved target's maintenance setup. Use the existing roles/permissions from 012/014; do not give sales user-management/approval/issuance/finance/stock permissions. Seed only the authorized category and goods. Store the four login pairs in an ignored 0600 test-account file and the created-ID manifest in an ignored local file. No service-role key is needed by the browser or ordinary sales API.
7. Configure ignored `client/.env.sales-hosted` with the new target's `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_API_URL=http://localhost:4319/api/v1`. The absolute API URL deliberately avoids the existing Vite proxy to development port 4000. Start this isolated pair from the permanent worktree:

   ```bash
   DOTENV_CONFIG_PATH="$PWD/server/.env.sales-hosted" npm run dev:server
   # In another terminal, from the same worktree:
   npm run dev -w client -- --mode sales-hosted --host localhost --port 5174 --strictPort
   ```

   Use a separate browser profile/context. Confirm the visible target and API URL before any write. Never share this profile's storage state, tokens or screenshots containing credentials.

## Live acceptance procedure after approval

Sign in as the disposable owner and sales user and verify `/auth/me`. Sales must lack `/users` access. Create/edit a synthetic customer, search/select three goods with quantities 3/2/1, and create an unnumbered invoice with subtotal/total 1000.00 and discount/tax 0.00. Verify saved unit prices and preview, capture its revision, edit, then reload the browser and reopen the invoice from the directory. Repeat via a new authenticated API request and session restoration; require identical persisted amounts/items.

Submit once and confirm submitted/pending plus one matching submitted history event visible to the owner. Retrying submission or editing a submitted invoice must return 409. Before submission, send a stale revision and require 409; verify the latest saved contents remain intact. Use two independent restricted API transactions for a true concurrent-conflict check; a read-only catalog match does not establish this live result.

Unauthenticated/expired tokens must fail; the inactive application user and unrelated finance user must receive 403. Extra approval, issue number, inventory and payment fields must fail strict validation. No approval, issue, inventory or payment routes are implemented by sales. Independently verify restricted SQL grants and RLS denials; do not grant elevated access to facilitate tests.

Use the approved target's read-only maintenance inspection to compare stock movements, balances and payments before/after the actual committed draft/submission. Verify no official number, issue metadata, inventory delta or payment appears. Inject a controlled line-write failure only on this disposable target and confirm header/line/history rollback. Test the 19 sanitized Postman assertions against the same approved fixture; tokens remain local and are never exported.

Do not execute these write steps or cleanup while fixture approval is pending. After finishing, sign out only the review-created sessions, stop the local servers, report the exact created-ID manifest and request the separately authorized cleanup action.

## Existing development owner check

This separate check does not create an identity or business record. Configure ignored `~/projects/internship/server/.env.owner-review` (0600) with `OWNER_REVIEW_EMAIL` and `OWNER_REVIEW_PASSWORD` for the existing owner. Keep the original development server configuration unchanged. Then, from the integration worktree:

```bash
DOTENV_CONFIG_PATH="$HOME/projects/internship/server/.env" \
OWNER_REVIEW_ENV_PATH="$HOME/projects/internship/server/.env.owner-review" \
node --import tsx server/scripts/owner-access-review.ts
```

The script signs in, verifies live owner Auth and users/sales read APIs, refreshes its session, and signs out with `scope: local` so it does not terminate the owner's other sessions. It suppresses credentials, tokens and row bodies. It does not claim browser refresh/persistence coverage.
