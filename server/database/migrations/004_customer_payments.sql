CREATE TABLE public.payments (
  payment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(invoice_id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_date timestamptz NOT NULL DEFAULT now(),
  payment_status varchar(30) NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','confirmed','failed')),
  idempotency_key uuid NOT NULL UNIQUE,
  recorded_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT
);
CREATE INDEX payments_invoice_status_idx ON public.payments(invoice_id, payment_status);
-- Outstanding balance is derived from confirmed payments; no additional application table.
CREATE VIEW public.invoice_outstanding WITH (security_invoker = true) AS
SELECT i.invoice_id, i.grand_total,
       coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'confirmed'), 0)::numeric(14,2) AS paid_amount,
       (i.grand_total - coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'confirmed'), 0))::numeric(14,2) AS outstanding_amount
FROM public.invoices i LEFT JOIN public.payments p ON p.invoice_id = i.invoice_id
GROUP BY i.invoice_id;
CREATE FUNCTION public.guard_customer_payment() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE total numeric(14,2); paid numeric(14,2); current_status text;
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.payment_status <> 'pending' OR NEW.invoice_id <> OLD.invoice_id
       OR NEW.amount <> OLD.amount OR NEW.idempotency_key <> OLD.idempotency_key) THEN
    RAISE EXCEPTION 'Payment changes are restricted to pending status resolution';
  END IF;
  SELECT grand_total, invoice_status INTO total, current_status FROM public.invoices
    WHERE invoice_id = NEW.invoice_id FOR UPDATE;
  IF current_status IS DISTINCT FROM 'issued' THEN RAISE EXCEPTION 'Payments require an issued invoice'; END IF;
  IF NEW.payment_status = 'confirmed' THEN
    SELECT coalesce(sum(amount), 0) INTO paid FROM public.payments
      WHERE invoice_id = NEW.invoice_id AND payment_status = 'confirmed' AND payment_id <> NEW.payment_id;
    IF paid + NEW.amount > total THEN RAISE EXCEPTION 'Payment exceeds invoice balance'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER customer_payment_guard BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_customer_payment();
CREATE FUNCTION public.refresh_invoice_payment_status() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE paid numeric(14,2); total numeric(14,2);
BEGIN
  SELECT grand_total INTO total FROM public.invoices WHERE invoice_id = NEW.invoice_id;
  SELECT coalesce(sum(amount), 0) INTO paid FROM public.payments
    WHERE invoice_id = NEW.invoice_id AND payment_status = 'confirmed';
  UPDATE public.invoices SET payment_status = CASE
    WHEN paid = 0 THEN 'unpaid' WHEN paid >= total THEN 'paid' ELSE 'partially_paid' END
    WHERE invoice_id = NEW.invoice_id;
  RETURN NEW;
END $$;
CREATE TRIGGER customer_payment_status AFTER INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.refresh_invoice_payment_status();

-- Protect new objects before this migration commits.
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.invoice_outstanding FROM PUBLIC, anon, authenticated, service_role;
