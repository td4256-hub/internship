GRANT USAGE ON SCHEMA public TO vhir_runtime;
GRANT SELECT ON public.users, public.roles, public.permissions, public.role_permissions TO vhir_runtime;
GRANT INSERT (user_id, role_id, full_name), UPDATE (role_id, full_name, is_active) ON public.users TO vhir_runtime;
CREATE POLICY runtime_users_select ON public.users FOR SELECT TO vhir_runtime USING (true);
CREATE POLICY runtime_users_insert ON public.users FOR INSERT TO vhir_runtime WITH CHECK (true);
CREATE POLICY runtime_users_update ON public.users FOR UPDATE TO vhir_runtime USING (true) WITH CHECK (true);
CREATE POLICY runtime_roles_select ON public.roles FOR SELECT TO vhir_runtime USING (true);
CREATE POLICY runtime_permissions_select ON public.permissions FOR SELECT TO vhir_runtime USING (true);
CREATE POLICY runtime_role_permissions_select ON public.role_permissions FOR SELECT TO vhir_runtime USING (true);
INSERT INTO public.roles (role_name) VALUES ('business_owner'), ('system_administrator'), ('sales_billing_staff'), ('purchase_staff'), ('inventory_staff'), ('finance_staff') ON CONFLICT (role_name) DO NOTHING;
INSERT INTO public.permissions (permission_name, module) VALUES ('users.read', 'users'), ('users.create', 'users'), ('users.manage', 'users') ON CONFLICT (permission_name) DO NOTHING;
INSERT INTO public.role_permissions (role_id, permission_id)
 SELECT r.role_id, p.permission_id FROM public.roles r CROSS JOIN public.permissions p
 WHERE r.role_name IN ('business_owner', 'system_administrator') AND p.permission_name IN ('users.read', 'users.create', 'users.manage') ON CONFLICT DO NOTHING;
