CREATE TABLE public.purchase_orders (
  purchase_order_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number varchar(50) NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.suppliers(supplier_id) ON DELETE RESTRICT,
  order_date date NOT NULL DEFAULT current_date,
  approval_status varchar(30) NOT NULL DEFAULT 'not_submitted' CHECK (approval_status IN ('not_submitted','pending','approved','rejected')),
  order_status varchar(30) NOT NULL DEFAULT 'draft' CHECK (order_status IN ('draft','submitted','approved','partially_received','received','cancelled')),
  created_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  submitted_by uuid REFERENCES public.users(user_id) ON DELETE RESTRICT,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (purchase_order_id, supplier_id),
  CHECK ((submitted_by IS NULL) = (submitted_at IS NULL)),
  CHECK (order_status NOT IN ('approved','partially_received','received') OR approval_status = 'approved')
);
CREATE INDEX purchase_orders_supplier_idx ON public.purchase_orders(supplier_id);
CREATE INDEX purchase_orders_approval_idx ON public.purchase_orders(approval_status, created_at);
CREATE TABLE public.purchase_order_items (
  po_item_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(purchase_order_id) ON DELETE RESTRICT,
  product_id uuid NOT NULL REFERENCES public.products(product_id) ON DELETE RESTRICT,
  quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
  unit_price numeric(14,2) NOT NULL CHECK (unit_price >= 0),
  closed_short_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (closed_short_quantity >= 0 AND closed_short_quantity <= quantity),
  UNIQUE (po_item_id, purchase_order_id)
);
CREATE INDEX po_items_order_idx ON public.purchase_order_items(purchase_order_id);
CREATE TABLE public.goods_receipts (
  receipt_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(purchase_order_id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(warehouse_id) ON DELETE RESTRICT,
  received_date timestamptz NOT NULL DEFAULT now(),
  receipt_status varchar(30) NOT NULL DEFAULT 'draft' CHECK (receipt_status IN ('draft','confirmed','cancelled')),
  idempotency_key uuid NOT NULL UNIQUE,
  received_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  confirmed_by uuid REFERENCES public.users(user_id) ON DELETE RESTRICT,
  confirmed_at timestamptz,
  UNIQUE (receipt_id, purchase_order_id),
  CHECK ((confirmed_by IS NULL) = (confirmed_at IS NULL)),
  CHECK (receipt_status <> 'confirmed' OR confirmed_at IS NOT NULL)
);
CREATE INDEX goods_receipts_order_idx ON public.goods_receipts(purchase_order_id);
CREATE INDEX goods_receipts_warehouse_idx ON public.goods_receipts(warehouse_id);
CREATE TABLE public.goods_receipt_items (
  receipt_item_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id uuid NOT NULL,
  purchase_order_id uuid NOT NULL,
  po_item_id uuid NOT NULL,
  received_quantity numeric(14,3) NOT NULL CHECK (received_quantity >= 0),
  accepted_quantity numeric(14,3) NOT NULL CHECK (accepted_quantity >= 0),
  rejected_quantity numeric(14,3) NOT NULL CHECK (rejected_quantity >= 0),
  FOREIGN KEY (receipt_id, purchase_order_id) REFERENCES public.goods_receipts(receipt_id, purchase_order_id) ON DELETE RESTRICT,
  FOREIGN KEY (po_item_id, purchase_order_id) REFERENCES public.purchase_order_items(po_item_id, purchase_order_id) ON DELETE RESTRICT,
  UNIQUE (receipt_id, po_item_id),
  CHECK (received_quantity = accepted_quantity + rejected_quantity)
);
CREATE INDEX receipt_items_po_item_idx ON public.goods_receipt_items(po_item_id);
CREATE FUNCTION public.guard_receipt_confirmation() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE po_status text; item_count integer; excess_count integer;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.receipt_status = 'confirmed' THEN
    RAISE EXCEPTION 'Confirmed receipts are immutable';
  END IF;
  IF NEW.receipt_status = 'confirmed' THEN
    SELECT approval_status INTO po_status FROM public.purchase_orders
      WHERE purchase_order_id = NEW.purchase_order_id FOR UPDATE;
    IF po_status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'Receipt requires approved order'; END IF;
    SELECT count(*) INTO item_count FROM public.goods_receipt_items WHERE receipt_id = NEW.receipt_id;
    IF item_count = 0 THEN RAISE EXCEPTION 'Receipt requires at least one item'; END IF;
    SELECT count(*) INTO excess_count FROM public.purchase_order_items poi
      WHERE poi.purchase_order_id = NEW.purchase_order_id AND
       (SELECT coalesce(sum(gri.accepted_quantity),0)
          FROM public.goods_receipt_items gri JOIN public.goods_receipts gr ON gr.receipt_id = gri.receipt_id
          WHERE gri.po_item_id = poi.po_item_id AND (gr.receipt_status = 'confirmed' OR gr.receipt_id = NEW.receipt_id))
       > poi.quantity - poi.closed_short_quantity;
    IF excess_count > 0 THEN RAISE EXCEPTION 'Accepted quantity exceeds open order quantity'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER receipt_confirmation_guard BEFORE INSERT OR UPDATE ON public.goods_receipts
  FOR EACH ROW EXECUTE FUNCTION public.guard_receipt_confirmation();
CREATE FUNCTION public.guard_confirmed_receipt_items() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE target_receipt uuid;
BEGIN
  target_receipt := CASE WHEN TG_OP = 'DELETE' THEN OLD.receipt_id ELSE NEW.receipt_id END;
  IF EXISTS (SELECT 1 FROM public.goods_receipts WHERE receipt_id = target_receipt AND receipt_status = 'confirmed') THEN
    RAISE EXCEPTION 'Confirmed receipt items are immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.receipt_id <> NEW.receipt_id THEN
    RAISE EXCEPTION 'Receipt item cannot move between receipts';
  END IF;
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.goods_receipts WHERE receipt_id = OLD.receipt_id AND receipt_status = 'confirmed') THEN
    RAISE EXCEPTION 'Confirmed receipt items are immutable';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER confirmed_receipt_items_guard BEFORE INSERT OR UPDATE OR DELETE ON public.goods_receipt_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_confirmed_receipt_items();
CREATE FUNCTION public.guard_approved_order_items() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE target_order uuid;
BEGIN
  target_order := CASE WHEN TG_OP = 'DELETE' THEN OLD.purchase_order_id ELSE NEW.purchase_order_id END;
  IF EXISTS (SELECT 1 FROM public.purchase_orders WHERE purchase_order_id = target_order AND approval_status = 'approved') THEN
    RAISE EXCEPTION 'Approved order items are immutable';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.purchase_order_id <> NEW.purchase_order_id THEN
    RAISE EXCEPTION 'Order item cannot move between orders';
  END IF;
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM public.purchase_orders WHERE purchase_order_id = OLD.purchase_order_id AND approval_status = 'approved') THEN
    RAISE EXCEPTION 'Approved order items are immutable';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER approved_order_items_guard BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_order_items
  FOR EACH ROW EXECUTE FUNCTION public.guard_approved_order_items();

-- Protect new objects before this migration commits.
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.purchase_orders FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.purchase_order_items FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.goods_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.goods_receipts FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.goods_receipt_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.goods_receipt_items FROM PUBLIC, anon, authenticated, service_role;
