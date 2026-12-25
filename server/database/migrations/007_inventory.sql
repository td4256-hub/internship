CREATE TABLE public.draft_inventory (
  draft_inventory_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(product_id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(warehouse_id) ON DELETE RESTRICT,
  planned_quantity numeric(14,3) NOT NULL DEFAULT 0 CHECK (planned_quantity >= 0),
  updated_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, warehouse_id)
);
CREATE TABLE public.inventory_balances (
  inventory_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(product_id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(warehouse_id) ON DELETE RESTRICT,
  quantity_on_hand numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  quantity_reserved numeric(14,3) NOT NULL DEFAULT 0 CHECK (quantity_reserved >= 0 AND quantity_reserved <= quantity_on_hand),
  quantity_available numeric(14,3) GENERATED ALWAYS AS (quantity_on_hand - quantity_reserved) STORED,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, warehouse_id)
);
CREATE INDEX inventory_balances_warehouse_idx ON public.inventory_balances(warehouse_id);
CREATE TABLE public.stock_movements (
  movement_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(product_id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(warehouse_id) ON DELETE RESTRICT,
  source_type varchar(30) NOT NULL CHECK (source_type IN ('goods_receipt','sale_dispatch','adjustment','opening_stock')),
  receipt_item_id uuid REFERENCES public.goods_receipt_items(receipt_item_id) ON DELETE RESTRICT,
  invoice_item_id uuid REFERENCES public.invoice_items(invoice_item_id) ON DELETE RESTRICT,
  quantity_delta numeric(14,3) NOT NULL CHECK (quantity_delta <> 0),
  actor_id uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  reason text,
  idempotency_key uuid NOT NULL UNIQUE,
  CHECK (
    (source_type = 'goods_receipt' AND receipt_item_id IS NOT NULL AND invoice_item_id IS NULL AND quantity_delta > 0)
    OR (source_type = 'sale_dispatch' AND invoice_item_id IS NOT NULL AND receipt_item_id IS NULL AND quantity_delta < 0)
    OR (source_type IN ('adjustment','opening_stock') AND receipt_item_id IS NULL AND invoice_item_id IS NULL AND nullif(btrim(reason), '') IS NOT NULL)
  ),
  CHECK (source_type <> 'opening_stock' OR quantity_delta > 0)
);
CREATE UNIQUE INDEX stock_movements_receipt_once_idx ON public.stock_movements(receipt_item_id) WHERE receipt_item_id IS NOT NULL;
CREATE INDEX stock_movements_invoice_item_idx ON public.stock_movements(invoice_item_id);
CREATE INDEX stock_movements_product_warehouse_time_idx ON public.stock_movements(product_id, warehouse_id, occurred_at DESC);
-- All stock postings must happen in the same transaction as their source action and audit entry.
-- The trigger serializes balance changes on the unique product/warehouse row.
CREATE FUNCTION public.apply_stock_movement() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE source_product uuid; source_warehouse uuid; source_quantity numeric(14,3); source_status text; dispatched numeric(14,3);
BEGIN
  IF NEW.source_type = 'goods_receipt' THEN
    SELECT poi.product_id, gr.warehouse_id, gri.accepted_quantity, gr.receipt_status
      INTO source_product, source_warehouse, source_quantity, source_status
      FROM public.goods_receipt_items gri
      JOIN public.goods_receipts gr ON gr.receipt_id = gri.receipt_id
      JOIN public.purchase_order_items poi ON poi.po_item_id = gri.po_item_id
      WHERE gri.receipt_item_id = NEW.receipt_item_id;
    IF source_status IS DISTINCT FROM 'confirmed' OR source_product IS DISTINCT FROM NEW.product_id
       OR source_warehouse IS DISTINCT FROM NEW.warehouse_id OR source_quantity IS DISTINCT FROM NEW.quantity_delta THEN
      RAISE EXCEPTION 'Invalid confirmed receipt stock movement';
    END IF;
  ELSIF NEW.source_type = 'sale_dispatch' THEN
    SELECT ii.product_id, ii.quantity, i.invoice_status
      INTO source_product, source_quantity, source_status
      FROM public.invoice_items ii JOIN public.invoices i ON i.invoice_id = ii.invoice_id
      WHERE ii.invoice_item_id = NEW.invoice_item_id FOR UPDATE OF ii;
    IF source_status IS DISTINCT FROM 'issued' OR source_product IS DISTINCT FROM NEW.product_id THEN
      RAISE EXCEPTION 'Only issued invoice items can dispatch stock';
    END IF;
    SELECT coalesce(-sum(quantity_delta), 0) INTO dispatched FROM public.stock_movements
      WHERE invoice_item_id = NEW.invoice_item_id;
    IF dispatched - NEW.quantity_delta > source_quantity THEN
      RAISE EXCEPTION 'Dispatch exceeds invoiced quantity';
    END IF;
  ELSIF NEW.source_type IN ('adjustment','opening_stock') THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
      WHERE u.user_id = NEW.actor_id AND u.is_active AND r.role_name = 'business_owner'
    ) THEN RAISE EXCEPTION 'Owner required for manual stock movement'; END IF;
  END IF;
  INSERT INTO public.inventory_balances(product_id, warehouse_id, quantity_on_hand)
    VALUES (NEW.product_id, NEW.warehouse_id, NEW.quantity_delta)
    ON CONFLICT (product_id, warehouse_id) DO UPDATE
      SET quantity_on_hand = inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand,
          updated_at = now();
  RETURN NEW;
END $$;
CREATE TRIGGER stock_movement_apply BEFORE INSERT ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.apply_stock_movement();
CREATE FUNCTION public.block_stock_movement_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Stock movements are append-only'; END $$;
CREATE TRIGGER stock_movement_immutable BEFORE UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.block_stock_movement_change();

-- Protect new objects before this migration commits.
ALTER TABLE public.draft_inventory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.draft_inventory FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.inventory_balances FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.stock_movements FROM PUBLIC, anon, authenticated, service_role;
