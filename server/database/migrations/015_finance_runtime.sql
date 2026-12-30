
-- Finance runtime permissions and RLS.
-- Apply only after reviewing the migration plan and authorizing the target database.

-- Finance permissions.
INSERT INTO public.permissions (permission_name, module)
VALUES
  ('finance.read', 'finance'),
  ('finance.write', 'finance')
ON CONFLICT (permission_name) DO NOTHING;

-- Business Admin and Finance Staff may read financial records.
-- Only Finance Staff may record payments.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE
  (r.role_name IN ('business_owner', 'finance_staff')
    AND p.permission_name = 'finance.read')
  OR
  (r.role_name = 'finance_staff'
    AND p.permission_name = 'finance.write')
ON CONFLICT DO NOTHING;

-- Payment history and outstanding balances.
GRANT SELECT ON public.payments TO vhir_runtime;
GRANT SELECT ON public.invoice_outstanding TO vhir_runtime;

-- Allow Finance Staff to record confirmed customer payments.
GRANT INSERT (
  invoice_id,
  amount,
  payment_date,
  payment_status,
  idempotency_key,
  recorded_by
) ON public.payments TO vhir_runtime;

-- The existing payment status trigger updates this one invoice column.
GRANT UPDATE (payment_status) ON public.invoices TO vhir_runtime;

-- Payment history visibility.
CREATE POLICY finance_payments_select
ON public.payments
FOR SELECT
TO vhir_runtime
USING (
  public.vhir_sales_permission('finance.read')
);

-- Payment recording.
CREATE POLICY finance_payments_insert
ON public.payments
FOR INSERT
TO vhir_runtime
WITH CHECK (
  public.vhir_sales_permission('finance.write')
  AND recorded_by =
    nullif(current_setting('vhir.actor_id', true), '')::uuid
  AND payment_status = 'confirmed'
  AND EXISTS (
    SELECT 1
    FROM public.invoices i
    WHERE i.invoice_id = payments.invoice_id
      AND i.invoice_status = 'issued'
  )
);

-- Allow the existing payment status trigger to update issued invoices.
-- Column grants restrict the runtime login to payment_status only.
CREATE POLICY finance_invoice_payment_status_update
ON public.invoices
FOR UPDATE
TO vhir_runtime
USING (
  invoice_status = 'issued'
  AND public.vhir_sales_permission('finance.write')
)
WITH CHECK (
  invoice_status = 'issued'
  AND public.vhir_sales_permission('finance.write')
);
