CREATE TABLE public.customers (
  customer_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name varchar(150) NOT NULL,
  email varchar(150), phone varchar(30), billing_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.suppliers (
  supplier_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_name varchar(150) NOT NULL,
  email varchar(150), phone varchar(30), address text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.categories (
  category_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_name varchar(100) NOT NULL,
  parent_category_id uuid REFERENCES public.categories(category_id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  CHECK (parent_category_id IS DISTINCT FROM category_id)
);
CREATE INDEX categories_parent_idx ON public.categories(parent_category_id);
CREATE TABLE public.products (
  product_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.categories(category_id) ON DELETE RESTRICT,
  sku varchar(50) NOT NULL UNIQUE,
  product_name varchar(150) NOT NULL,
  selling_price numeric(14,2) NOT NULL CHECK (selling_price >= 0),
  reorder_level numeric(14,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  is_active boolean NOT NULL DEFAULT true
);
CREATE INDEX products_category_idx ON public.products(category_id);
CREATE TABLE public.warehouses (
  warehouse_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_name varchar(100) NOT NULL,
  location text,
  is_active boolean NOT NULL DEFAULT true
);

-- Protect new objects before this migration commits.
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.customers FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.suppliers FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.categories FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.products FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.warehouses FROM PUBLIC, anon, authenticated, service_role;
