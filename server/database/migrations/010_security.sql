-- Fail closed: no general application DML grants. A narrowly privileged runtime role
-- and server-side authorization must be designed and verified before business APIs.
CREATE ROLE vhir_runtime NOLOGIN NOBYPASSRLS;
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'users','roles','permissions','role_permissions','customers','suppliers','products','categories','warehouses',
    'invoices','invoice_items','payments','purchase_orders','purchase_order_items','goods_receipts','goods_receipt_items',
    'supplier_invoices','supplier_payments','draft_inventory','inventory_balances','stock_movements',
    'approval_history','audit_logs','notifications'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role', table_name);
  END LOOP;
END $$;
REVOKE ALL ON TABLE public.invoice_outstanding, public.supplier_outstanding FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.apply_stock_movement() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.block_stock_movement_change() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_approval_history() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.block_audit_change() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_customer_payment() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.refresh_invoice_payment_status() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_receipt_confirmation() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_confirmed_receipt_items() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_supplier_payment() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.refresh_supplier_payable_status() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_issued_invoice() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_approved_invoice_items() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_approved_order_items() FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.vhir_actor_has_role(required_role text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
    WHERE u.user_id = auth.uid() AND u.is_active AND r.role_name = required_role
  )
$$;
REVOKE ALL ON FUNCTION public.vhir_actor_has_role(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vhir_actor_has_role(text) TO authenticated;
CREATE FUNCTION public.vhir_actor_is_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.user_id = auth.uid() AND u.is_active)
$$;
REVOKE ALL ON FUNCTION public.vhir_actor_is_active() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.vhir_actor_is_active() TO authenticated;
GRANT SELECT ON TABLE public.draft_inventory, public.inventory_balances TO authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.draft_inventory TO authenticated;
CREATE POLICY draft_inventory_read ON public.draft_inventory FOR SELECT TO authenticated
  USING (public.vhir_actor_has_role('business_owner') OR public.vhir_actor_has_role('system_administrator'));
CREATE POLICY draft_inventory_insert ON public.draft_inventory FOR INSERT TO authenticated
  WITH CHECK (public.vhir_actor_has_role('business_owner') AND updated_by = auth.uid());
CREATE POLICY draft_inventory_update ON public.draft_inventory FOR UPDATE TO authenticated
  USING (public.vhir_actor_has_role('business_owner'))
  WITH CHECK (public.vhir_actor_has_role('business_owner') AND updated_by = auth.uid());
CREATE POLICY draft_inventory_delete ON public.draft_inventory FOR DELETE TO authenticated
  USING (public.vhir_actor_has_role('business_owner'));
CREATE POLICY inventory_balances_read ON public.inventory_balances FOR SELECT TO authenticated
  USING (public.vhir_actor_is_active());
