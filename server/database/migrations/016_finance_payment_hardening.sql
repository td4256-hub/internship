
-- Finance payment hardening.
-- Remove direct payment and invoice payment-status writes
-- from the runtime role.

REVOKE INSERT ON public.payments FROM vhir_runtime;
REVOKE UPDATE (payment_status) ON public.invoices FROM vhir_runtime;

DROP POLICY IF EXISTS finance_invoice_payment_status_update
ON public.invoices;

-- Controlled payment recording function.
-- SECURITY DEFINER must be owned by a trusted migration owner.
CREATE FUNCTION public.vhir_record_customer_payment(
  p_invoice_id uuid,
  p_amount numeric,
  p_payment_date timestamptz,
  p_idempotency_key uuid
)
RETURNS SETOF public.payments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid;
  existing public.payments;
  result public.payments;
  total numeric(14,2);
  paid numeric(14,2);
  current_status text;
BEGIN
  -- Require the authenticated application actor.
  actor := nullif(current_setting('vhir.actor_id', true), '')::uuid;

  IF actor IS NULL THEN
    RAISE EXCEPTION 'Authenticated actor required'
      USING ERRCODE = '42501';
  END IF;

  -- Validate Finance write permission.
  IF NOT public.vhir_sales_permission('finance.write') THEN
    RAISE EXCEPTION 'Finance write permission required'
      USING ERRCODE = '42501';
  END IF;

  -- Validate payment amount.
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive'
      USING ERRCODE = '22023';
  END IF;

  -- Require a valid invoice and serialize payment recording.
  SELECT grand_total, invoice_status
  INTO total, current_status
  FROM public.invoices
  WHERE invoice_id = p_invoice_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found'
      USING ERRCODE = '23503';
  END IF;

  IF current_status <> 'issued' THEN
    RAISE EXCEPTION 'Payment requires an issued invoice'
      USING ERRCODE = '23514';
  END IF;

  -- Return an existing payment for a matching idempotency key.
  SELECT *
  INTO existing
  FROM public.payments
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF existing.invoice_id <> p_invoice_id
       OR existing.amount <> p_amount THEN
      RAISE EXCEPTION 'Idempotency key already used'
        USING ERRCODE = '23505';
    END IF;

    RETURN NEXT existing;
    RETURN;
  END IF;

  -- Calculate the total confirmed amount already received.
  SELECT coalesce(sum(amount), 0)
  INTO paid
  FROM public.payments
  WHERE invoice_id = p_invoice_id
    AND payment_status = 'confirmed';

  -- Prevent overpayment.
  IF paid + p_amount > total THEN
    RAISE EXCEPTION 'Payment exceeds invoice balance'
      USING ERRCODE = '23514';
  END IF;

  -- Record a confirmed payment.
  INSERT INTO public.payments (
    invoice_id,
    amount,
    payment_date,
    payment_status,
    idempotency_key,
    recorded_by
  )
  VALUES (
    p_invoice_id,
    p_amount,
    coalesce(p_payment_date, now()),
    'confirmed',
    p_idempotency_key,
    actor
  )
  RETURNING *
  INTO result;

  RETURN NEXT result;
  RETURN;
END;
$$;

-- Remove default and application-client execution privileges.
REVOKE ALL ON FUNCTION public.vhir_record_customer_payment(
  uuid, numeric, timestamptz, uuid
) FROM PUBLIC, anon, authenticated, service_role;

-- Allow the backend runtime role to call the controlled function.
GRANT EXECUTE ON FUNCTION public.vhir_record_customer_payment(
  uuid, numeric, timestamptz, uuid
) TO vhir_runtime;
