-- Proposed only. Existing numbers remain intact. Dev assigns the official number at issue.
ALTER TABLE public.invoices
  ALTER COLUMN invoice_number DROP NOT NULL,
  ADD CONSTRAINT issued_number_required CHECK (invoice_status <> 'issued' OR nullif(btrim(invoice_number),'') IS NOT NULL),
  ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  ADD COLUMN discount_percent numeric(5,2) CHECK (discount_percent BETWEEN 0 AND 100),
  ADD COLUMN demo_tax_percent numeric(5,2) CHECK (demo_tax_percent BETWEEN 0 AND 100),
  ADD COLUMN due_date date CHECK (due_date >= invoice_date);
-- Existing catalogue is physical only. Coordinate Dev's dispatch check before enabling services.
ALTER TABLE public.products
  ADD COLUMN is_stock_item boolean NOT NULL DEFAULT true,
  ADD COLUMN unit varchar(30) CHECK (btrim(unit) <> '');
ALTER TABLE public.customers ADD COLUMN is_active boolean NOT NULL DEFAULT true;
