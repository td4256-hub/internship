-- Fix negative movement posting: UPDATE existing balance before positive-only INSERT.
CREATE OR REPLACE FUNCTION public.apply_stock_movement() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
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
  UPDATE public.inventory_balances
    SET quantity_on_hand = quantity_on_hand + NEW.quantity_delta, updated_at = now()
    WHERE product_id = NEW.product_id AND warehouse_id = NEW.warehouse_id;
  IF NOT FOUND THEN
    IF NEW.quantity_delta < 0 THEN RAISE EXCEPTION 'Insufficient stock'; END IF;
    INSERT INTO public.inventory_balances(product_id, warehouse_id, quantity_on_hand)
      VALUES (NEW.product_id, NEW.warehouse_id, NEW.quantity_delta)
      ON CONFLICT (product_id, warehouse_id) DO UPDATE
        SET quantity_on_hand = inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand,
            updated_at = now();
  END IF;
  RETURN NEW;
END $$;
