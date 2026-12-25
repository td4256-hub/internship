CREATE TABLE public.invoices (
  invoice_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number varchar(50) NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(customer_id) ON DELETE RESTRICT,
  invoice_date date NOT NULL DEFAULT current_date,
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  grand_total numeric(14,2) GENERATED ALWAYS AS (subtotal - discount_amount + tax_amount) STORED,
  invoice_status varchar(30) NOT NULL DEFAULT 'draft' CHECK (invoice_status IN ('draft','submitted','approved','issued','cancelled')),
  approval_status varchar(30) NOT NULL DEFAULT 'not_submitted' CHECK (approval_status IN ('not_submitted','pending','approved','rejected')),
  payment_status varchar(30) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','partially_paid','paid')),
  fulfillment_status varchar(30) NOT NULL DEFAULT 'pending' CHECK (fulfillment_status IN ('pending','partially_handed_over','handed_over')),
  handover_mode varchar(20) NOT NULL DEFAULT 'deferred' CHECK (handover_mode IN ('immediate','deferred')),
  created_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  submitted_by uuid REFERENCES public.users(user_id) ON DELETE RESTRICT,
  submitted_at timestamptz,
  issued_by uuid REFERENCES public.users(user_id) ON DELETE RESTRICT,
  issued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (discount_amount <= subtotal),
  CHECK ((submitted_by IS NULL) = (submitted_at IS NULL)),
  CHECK ((issued_by IS NULL) = (issued_at IS NULL)),
  CHECK (invoice_status NOT IN ('approved','issued') OR approval_status = 'approved'),
  CHECK (invoice_status <> 'issued' OR issued_at IS NOT NULL),
  CHECK (invoice_status <> 'submitted' OR approval_status = 'pending')
);
CREATE INDEX invoices_customer_idx ON public.invoices(customer_id);
CREATE INDEX invoices_approval_idx ON public.invoices(approval_status, created_at);
CREATE TABLE public.invoice_items (
  invoice_item_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.invoices(invoice_id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(product_id) ON DELETE RESTRICT,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(14,2) GENERATED ALWAYS AS (round(quantity * unit_price, 2)) STORED
);
CREATE INDEX invoice_items_invoice_idx ON public.invoice_items(invoice_id);
CREATE INDEX invoice_items_product_idx ON public.invoice_items(product_id);
CREATE FUNCTION public.guard_issued_invoice() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.invoice_status = 'issued' AND (
    NEW.invoice_status IS DISTINCT FROM OLD.invoice_status OR NEW.approval_status IS DISTINCT FROM OLD.approval_status
    OR NEW.invoice_number IS DISTINCT FROM OLD.invoice_number OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
    OR NEW.subtotal IS DISTINCT FROM OLD.subtotal OR NEW.discount_amount IS DISTINCT FROM OLD.discount_amount
    OR NEW.tax_amount IS DISTINCT FROM OLD.tax_amount OR NEW.issued_at IS DISTINCT FROM OLD.issued_at
    OR NEW.issued_by IS DISTINCT FROM OLD.issued_by
  ) THEN RAISE EXCEPTION 'Issued invoice cannot be reissued or repriced'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER issued_invoice_guard BEFORE UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_issued_invoice();
CREATE FUNCTION public.guard_approved_invoice_items() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE target_invoice uuid;
BEGIN
  target_invoice := CASE WHEN TG_OP = 'DELETE' THEN OLD.invoice_id ELSE NEW.invoice_id END;
  IF EXISTS (SELECT 1 FROM public.invoices WHERE invoice_id = target_invoice AND approval_status = 'approved') THEN
    RAISE EXCEPTION 'Approved invoice items are immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.invoice_id <> NEW.invoice_id THEN RAISE EXCEPTION 'Invoice item cannot move between invoices'; END IF;
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.invoices WHERE invoice_id = OLD.invoice_id AND approval_status = 'approved') THEN
    RAISE EXCEPTION 'Approved invoice items are immutable';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER approved_invoice_items_guard BEFORE INSERT OR UPDATE OR DELETE ON public.invoice_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_approved_invoice_items();

-- Protect new objects before this migration commits.
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.invoices FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.invoice_items FROM PUBLIC, anon, authenticated, service_role;
