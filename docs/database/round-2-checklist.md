# SETUP-06 remaining verification checklist

Completed on the shared development Supabase database:

- [x] Independently review the 24-table inventory, source diagrams, migration order and additive preflight.
- [x] Apply the original ten migrations and forward-only correction 011 after confirming zero public tables and no history.
- [x] Verify 24 tables and matching history checksums, RLS, grants, constraints and indexes.
- [x] Replay migrations with zero new applications.
- [x] Test rollback-only synthetic records, temporary DDL rollback, advisory lock contention and concurrent SKU conflict.
- [x] Verify zero synthetic application rows remain.

Still required before business APIs or production use:

- [ ] Confirm owner self-approval, excess delivery, short closure, overpayment, tax and supplier accounting policies.
- [ ] Review the applied design with all four teammates, including recovery/forward-fix plan and backups.
- [ ] Test positive Auth-linked invoice, PO, payment, receipt, approval, inventory and inactive-user cases in an approved isolated environment or with authorized identities. Do not insert into `auth.users` directly.
- [ ] Test actual concurrent migration runners and an induced migration failure in an isolated environment; current shared history must not be damaged.
- [ ] Provision a separate runtime login with least-privilege grants and verify server-side authorization before adding business APIs. The prepared `vhir_runtime` role intentionally cannot log in.
- [ ] Implement and test atomic business transactions listed in `round-2-report.md`; the schema alone does not perform those workflows.
