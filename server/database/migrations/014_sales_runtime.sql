-- Reviewed proposal only: apply to shared Supabase only after explicit authorization.
-- 013 stays byte-for-byte intact. This forward migration fixes its service extension.
ALTER TABLE public.products ADD CONSTRAINT products_goods_only CHECK (is_stock_item);

-- The server sets this actor transaction-locally after verified bearer authentication.
-- It is never accepted from request bodies, and never survives a pooled transaction.
CREATE FUNCTION public.vhir_sales_permission(required_permission text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    JOIN public.role_permissions rp ON rp.role_id = u.role_id
    JOIN public.permissions p ON p.permission_id = rp.permission_id
    WHERE u.user_id = nullif(current_setting('vhir.actor_id', true), '')::uuid
      AND u.is_active AND p.permission_name = required_permission
  )
$$;
REVOKE ALL ON FUNCTION public.vhir_sales_permission(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vhir_sales_permission(text) TO vhir_runtime;

GRANT SELECT ON public.customers, public.categories, public.products,
  public.invoices, public.invoice_items, public.approval_history TO vhir_runtime;
GRANT INSERT (customer_name,email,phone,billing_address,is_active),
  UPDATE (customer_name,email,phone,billing_address,is_active) ON public.customers TO vhir_runtime;
GRANT INSERT (customer_id,invoice_date,due_date,discount_percent,demo_tax_percent,subtotal,discount_amount,tax_amount,created_by),
  UPDATE (customer_id,invoice_date,due_date,discount_percent,demo_tax_percent,subtotal,discount_amount,tax_amount,revision,invoice_status,approval_status,submitted_by,submitted_at)
  ON public.invoices TO vhir_runtime;
GRANT INSERT (invoice_id,product_id,quantity,unit_price), DELETE ON public.invoice_items TO vhir_runtime;
GRANT INSERT (invoice_id,submission_number,event_type,submitted_by,submitted_at) ON public.approval_history TO vhir_runtime;

CREATE POLICY sales_customers_select ON public.customers FOR SELECT TO vhir_runtime
  USING (public.vhir_sales_permission('customers.read'));
CREATE POLICY sales_customers_insert ON public.customers FOR INSERT TO vhir_runtime
  WITH CHECK (public.vhir_sales_permission('customers.read') AND public.vhir_sales_permission('customers.write'));
CREATE POLICY sales_customers_update ON public.customers FOR UPDATE TO vhir_runtime
  USING (public.vhir_sales_permission('customers.read') AND public.vhir_sales_permission('customers.write'))
  WITH CHECK (public.vhir_sales_permission('customers.read') AND public.vhir_sales_permission('customers.write'));
CREATE POLICY sales_categories_select ON public.categories FOR SELECT TO vhir_runtime
  USING (public.vhir_sales_permission('products.read'));
CREATE POLICY sales_products_select ON public.products FOR SELECT TO vhir_runtime
  USING (public.vhir_sales_permission('products.read') AND is_stock_item);
CREATE POLICY sales_invoices_select ON public.invoices FOR SELECT TO vhir_runtime
  USING (public.vhir_sales_permission('invoices.read') AND public.vhir_sales_permission('customers.read') AND public.vhir_sales_permission('products.read'));
CREATE POLICY sales_invoices_insert ON public.invoices FOR INSERT TO vhir_runtime
  WITH CHECK (public.vhir_sales_permission('invoices.write') AND public.vhir_sales_permission('invoices.read')
    AND public.vhir_sales_permission('customers.read') AND public.vhir_sales_permission('products.read')
    AND created_by = nullif(current_setting('vhir.actor_id',true),'')::uuid
    AND invoice_status='draft' AND approval_status='not_submitted' AND invoice_number IS NULL
    AND payment_status='unpaid' AND issued_at IS NULL AND issued_by IS NULL
    AND submitted_by IS NULL AND submitted_at IS NULL AND revision=1
    AND discount_percent=0 AND demo_tax_percent=0 AND discount_amount=0 AND tax_amount=0);
CREATE POLICY sales_invoices_update ON public.invoices FOR UPDATE TO vhir_runtime
  USING (invoice_status='draft' AND approval_status='not_submitted'
    AND (public.vhir_sales_permission('invoices.write') OR public.vhir_sales_permission('invoices.submit')))
  WITH CHECK ((invoice_status='draft' AND approval_status='not_submitted' AND public.vhir_sales_permission('invoices.write'))
    OR (invoice_status='submitted' AND approval_status='pending' AND public.vhir_sales_permission('invoices.submit')
      AND submitted_by=nullif(current_setting('vhir.actor_id',true),'')::uuid AND submitted_at IS NOT NULL));
CREATE POLICY sales_items_select ON public.invoice_items FOR SELECT TO vhir_runtime
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.invoice_id=invoice_items.invoice_id));
CREATE POLICY sales_items_insert ON public.invoice_items FOR INSERT TO vhir_runtime
  WITH CHECK (public.vhir_sales_permission('invoices.write') AND EXISTS (
    SELECT 1 FROM public.invoices i WHERE i.invoice_id=invoice_items.invoice_id AND i.invoice_status='draft' AND i.approval_status='not_submitted'));
CREATE POLICY sales_items_delete ON public.invoice_items FOR DELETE TO vhir_runtime
  USING (public.vhir_sales_permission('invoices.write') AND EXISTS (
    SELECT 1 FROM public.invoices i WHERE i.invoice_id=invoice_items.invoice_id AND i.invoice_status='draft' AND i.approval_status='not_submitted'));
CREATE POLICY sales_history_select ON public.approval_history FOR SELECT TO vhir_runtime
  USING (invoice_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.invoices i WHERE i.invoice_id=approval_history.invoice_id));
CREATE POLICY sales_history_insert ON public.approval_history FOR INSERT TO vhir_runtime
  WITH CHECK (public.vhir_sales_permission('invoices.submit') AND event_type='submitted' AND purchase_order_id IS NULL
    AND decision_by IS NULL AND decided_at IS NULL AND rejection_reason IS NULL
    AND submitted_by=nullif(current_setting('vhir.actor_id',true),'')::uuid AND EXISTS (
      SELECT 1 FROM public.invoices i WHERE i.invoice_id=approval_history.invoice_id
        AND i.invoice_status='submitted' AND i.approval_status='pending'
        AND i.submitted_by=approval_history.submitted_by AND i.submitted_at=approval_history.submitted_at));

-- Column grants and RLS alone cannot compare old/new lifecycle values.
-- Apply only to the restricted runtime; downstream maintenance/owner modules
-- must use their separately reviewed privileges, never this sales capability.
CREATE FUNCTION public.guard_sales_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND NOT rolbypassrls)
     OR NOT pg_has_role(current_user,'vhir_runtime','member') THEN RETURN NEW; END IF;
  IF NEW.discount_percent IS DISTINCT FROM 0::numeric OR NEW.demo_tax_percent IS DISTINCT FROM 0::numeric
     OR NEW.discount_amount <> 0 OR NEW.tax_amount <> 0 THEN
    RAISE EXCEPTION 'Business rates require review' USING ERRCODE='42501';
  END IF;
  IF TG_OP='UPDATE' THEN
    IF OLD.invoice_status <> 'draft' OR OLD.approval_status <> 'not_submitted'
       OR NEW.revision <> OLD.revision+1 THEN
      RAISE EXCEPTION 'Draft changed or locked' USING ERRCODE='40001';
    END IF;
    IF NEW.invoice_status='submitted' AND (
      ROW(NEW.customer_id,NEW.invoice_date,NEW.due_date,NEW.subtotal,NEW.discount_amount,NEW.tax_amount,NEW.discount_percent,NEW.demo_tax_percent)
      IS DISTINCT FROM
      ROW(OLD.customer_id,OLD.invoice_date,OLD.due_date,OLD.subtotal,OLD.discount_amount,OLD.tax_amount,OLD.discount_percent,OLD.demo_tax_percent)
    ) THEN RAISE EXCEPTION 'Submission cannot reprice an invoice' USING ERRCODE='42501'; END IF;
    IF NEW.invoice_status='draft' AND
       ROW(NEW.submitted_by,NEW.submitted_at) IS DISTINCT FROM ROW(OLD.submitted_by,OLD.submitted_at) THEN
      RAISE EXCEPTION 'Draft cannot set submission metadata' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_sales_transition() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER sales_transition_guard BEFORE INSERT OR UPDATE ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.guard_sales_transition();

INSERT INTO public.permissions(permission_name,module) VALUES
 ('customers.read','sales'),('customers.write','sales'),('products.read','sales'),
 ('invoices.read','sales'),('invoices.write','sales'),('invoices.submit','sales')
 ON CONFLICT (permission_name) DO NOTHING;
INSERT INTO public.role_permissions(role_id,permission_id)
 SELECT r.role_id,p.permission_id FROM public.roles r CROSS JOIN public.permissions p
 WHERE r.role_name IN ('business_owner','sales_billing_staff')
 AND p.permission_name IN ('customers.read','customers.write','products.read','invoices.read','invoices.write','invoices.submit')
 ON CONFLICT DO NOTHING;
-- No approve, issue, product update, inventory or payment grants.
