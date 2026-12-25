# Project conventions

- Use npm workspaces and commit `package-lock.json` with dependency changes.
- Keep the client in React, Vite and TypeScript; use Tailwind for styling and React Router for navigation.
- Keep the API RESTful under `/api/v1`. Route handlers should delegate to controllers, controllers to services, and services to data access. Validate incoming data with Zod.
- Keep `app.ts` importable without opening a port. Start listening and shut down external resources in `server.ts`.
- Add meaningful Vitest and Supertest coverage for new API behavior. Run build, lint, typecheck and tests before proposing changes.
- Keep hosted database access on the server. Use the transaction pooler URL for application transactions, close pools on shutdown, and review schema changes separately.
- Add new numbered SQL migrations under `server/database/migrations`; never rewrite an applied migration. Run `db:migrate:validate` and read-only `db:migrate:status` during review. `db:migrate` changes schema and requires explicit Round 2 authorization.
- Treat `DATABASE_URL` and `migration-database.ts` as privileged maintenance-only access. Normal API startup does not import them. The prepared `vhir_runtime` database role has NOLOGIN, NOBYPASSRLS and no business grants. Future business APIs need a separate limited login, reviewed grants and server-side permission checks. RLS does not authorize requests made through a privileged connection.
- Database integration tests use rollback-only synthetic records. Never modify Supabase Auth identities directly to satisfy a test. Test against a disposable approved environment when Auth-linked positive cases are needed.
- Never commit `.env` files, connection strings, privileged keys, customer data or confidential documents. Only publishable Supabase keys may be used in the client.
- Work on a feature branch; review the diff and Git status before sharing. Do not commit, push, merge or open a PR unless requested.
