-- Application identities use auth.users; no application passwords are stored.
CREATE TABLE public.roles (
  role_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_name varchar(50) NOT NULL UNIQUE CHECK (role_name IN ('business_owner','system_administrator','sales_billing_staff','purchase_staff','inventory_staff','finance_staff')),
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.permissions (
  permission_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_name varchar(100) NOT NULL UNIQUE,
  module varchar(100),
  description text
);
CREATE TABLE public.role_permissions (
  role_id uuid NOT NULL REFERENCES public.roles(role_id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(permission_id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE public.users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  role_id uuid NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT,
  full_name varchar(100) NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_role_id_idx ON public.users(role_id);

-- Protect new objects before this migration commits.
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.roles FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.permissions FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.role_permissions FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.users FROM PUBLIC, anon, authenticated, service_role;
