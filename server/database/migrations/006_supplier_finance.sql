CREATE TABLE public.supplier_invoices (
  supplier_invoice_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(supplier_id) ON DELETE RESTRICT,
  purchase_order_id uuid,
  invoice_number varchar(50) NOT NULL,
  total_amount numeric(14,2) NOT NULL CHECK (total_amount >= 0),
  payable_status varchar(30) NOT NULL DEFAULT 'unpaid' CHECK (payable_status IN ('unpaid','partially_paid','paid')),
  invoice_date date NOT NULL DEFAULT current_date,
  recorded_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  UNIQUE (supplier_id, invoice_number),
  FOREIGN KEY (purchase_order_id, supplier_id) REFERENCES public.purchase_orders(purchase_order_id, supplier_id) ON DELETE RESTRICT
);
CREATE INDEX supplier_invoices_po_idx ON public.supplier_invoices(purchase_order_id);
CREATE TABLE public.supplier_payments (
  supplier_payment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_invoice_id uuid NOT NULL REFERENCES public.supplier_invoices(supplier_invoice_id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  payment_date timestamptz NOT NULL DEFAULT now(),
  payment_status varchar(30) NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','confirmed','failed')),
  idempotency_key uuid NOT NULL UNIQUE,
  recorded_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT
);
CREATE INDEX supplier_payments_invoice_status_idx ON public.supplier_payments(supplier_invoice_id, payment_status);
CREATE VIEW public.supplier_outstanding WITH (security_invoker = true) AS
SELECT i.supplier_invoice_id, i.total_amount,
       coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'confirmed'), 0)::numeric(14,2) AS paid_amount,
       (i.total_amount - coalesce(sum(p.amount) FILTER (WHERE p.payment_status = 'confirmed'), 0))::numeric(14,2) AS outstanding_amount
FROM public.supplier_invoices i LEFT JOIN public.supplier_payments p ON p.supplier_invoice_id = i.supplier_invoice_id
GROUP BY i.supplier_invoice_id;
CREATE FUNCTION public.guard_supplier_payment() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE total numeric(14,2); paid numeric(14,2);
BEGIN
  IF TG_OP = 'UPDATE' AND (OLD.payment_status <> 'pending' OR NEW.supplier_invoice_id <> OLD.supplier_invoice_id
       OR NEW.amount <> OLD.amount OR NEW.idempotency_key <> OLD.idempotency_key) THEN
    RAISE EXCEPTION 'Supplier payment changes are restricted to pending status resolution';
  END IF;
  SELECT total_amount INTO total FROM public.supplier_invoices
    WHERE supplier_invoice_id = NEW.supplier_invoice_id FOR UPDATE;
  IF NEW.payment_status = 'confirmed' THEN
    SELECT coalesce(sum(amount), 0) INTO paid FROM public.supplier_payments
      WHERE supplier_invoice_id = NEW.supplier_invoice_id AND payment_status = 'confirmed'
        AND supplier_payment_id <> NEW.supplier_payment_id;
    IF paid + NEW.amount > total THEN RAISE EXCEPTION 'Supplier payment exceeds payable balance'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER supplier_payment_guard BEFORE INSERT OR UPDATE ON public.supplier_payments
  FOR EACH ROW EXECUTE FUNCTION public.guard_supplier_payment();
CREATE FUNCTION public.refresh_supplier_payable_status() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE paid numeric(14,2); total numeric(14,2);
BEGIN
  SELECT total_amount INTO total FROM public.supplier_invoices WHERE supplier_invoice_id = NEW.supplier_invoice_id;
  SELECT coalesce(sum(amount), 0) INTO paid FROM public.supplier_payments
    WHERE supplier_invoice_id = NEW.supplier_invoice_id AND payment_status = 'confirmed';
  UPDATE public.supplier_invoices SET payable_status = CASE
    WHEN paid = 0 THEN 'unpaid' WHEN paid >= total THEN 'paid' ELSE 'partially_paid' END
    WHERE supplier_invoice_id = NEW.supplier_invoice_id;
  RETURN NEW;
END $$;
CREATE TRIGGER supplier_payment_status AFTER INSERT OR UPDATE ON public.supplier_payments
  FOR EACH ROW EXECUTE FUNCTION public.refresh_supplier_payable_status();

-- Protect new objects before this migration commits.
ALTER TABLE public.supplier_invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.supplier_invoices FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.supplier_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.supplier_payments FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.supplier_outstanding FROM PUBLIC, anon, authenticated, service_role;
