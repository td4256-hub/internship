CREATE TABLE public.approval_history (
  approval_history_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES public.invoices(invoice_id) ON DELETE RESTRICT,
  purchase_order_id uuid REFERENCES public.purchase_orders(purchase_order_id) ON DELETE RESTRICT,
  submission_number integer NOT NULL CHECK (submission_number > 0),
  event_type varchar(20) NOT NULL CHECK (event_type IN ('submitted','approved','rejected')),
  submitted_by uuid NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL,
  decision_by uuid REFERENCES public.users(user_id) ON DELETE RESTRICT,
  decided_at timestamptz,
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(invoice_id, purchase_order_id) = 1),
  CHECK ((event_type = 'submitted' AND decision_by IS NULL AND decided_at IS NULL AND rejection_reason IS NULL)
      OR (event_type = 'approved' AND decision_by IS NOT NULL AND decided_at IS NOT NULL AND rejection_reason IS NULL)
      OR (event_type = 'rejected' AND decision_by IS NOT NULL AND decided_at IS NOT NULL AND nullif(btrim(rejection_reason), '') IS NOT NULL))
);
CREATE UNIQUE INDEX approval_history_invoice_event_idx ON public.approval_history(invoice_id, submission_number, event_type) WHERE invoice_id IS NOT NULL;
CREATE UNIQUE INDEX approval_history_po_event_idx ON public.approval_history(purchase_order_id, submission_number, event_type) WHERE purchase_order_id IS NOT NULL;
CREATE FUNCTION public.guard_approval_history() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Approval history is append-only'; END IF;
  IF NEW.event_type <> 'submitted' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
      WHERE u.user_id = NEW.decision_by AND u.is_active AND r.role_name = 'business_owner'
    ) THEN RAISE EXCEPTION 'Only an active owner can decide'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.approval_history h
      WHERE h.event_type = 'submitted' AND h.submission_number = NEW.submission_number
        AND h.invoice_id IS NOT DISTINCT FROM NEW.invoice_id
        AND h.purchase_order_id IS NOT DISTINCT FROM NEW.purchase_order_id
        AND h.submitted_by = NEW.submitted_by AND h.submitted_at = NEW.submitted_at
    ) THEN RAISE EXCEPTION 'Decision requires matching submission'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER approval_history_guard BEFORE INSERT OR UPDATE OR DELETE ON public.approval_history
  FOR EACH ROW EXECUTE FUNCTION public.guard_approval_history();
CREATE UNIQUE INDEX approval_history_invoice_decision_idx ON public.approval_history(invoice_id, submission_number)
  WHERE invoice_id IS NOT NULL AND event_type <> 'submitted';
CREATE UNIQUE INDEX approval_history_po_decision_idx ON public.approval_history(purchase_order_id, submission_number)
  WHERE purchase_order_id IS NOT NULL AND event_type <> 'submitted';

-- Protect new objects before this migration commits.
ALTER TABLE public.approval_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.approval_history FROM PUBLIC, anon, authenticated, service_role;
