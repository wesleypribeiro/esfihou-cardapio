-- 20261022213000_foodcontrol_management_v23
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS cost_price numeric NOT NULL DEFAULT 0;

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS sku text;

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS track_stock boolean NOT NULL DEFAULT false;

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS stock_quantity numeric NOT NULL DEFAULT 0;

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS low_stock_threshold numeric NOT NULL DEFAULT 0;

ALTER TABLE public.financial_entry ADD COLUMN IF NOT EXISTS supplier_id uuid REFERENCES public.supplier(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.supplier (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  contact_name text,
  phone text,
  email text,
  document text,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT supplier_contact_name_check CHECK (((contact_name IS NULL) OR (char_length(contact_name) <= 120))),
  CONSTRAINT supplier_document_check CHECK (((document IS NULL) OR (char_length(document) <= 30))),
  CONSTRAINT supplier_email_check CHECK (((email IS NULL) OR (char_length(email) <= 180))),
  CONSTRAINT supplier_name_check CHECK (((char_length(name) >= 2) AND (char_length(name) <= 120))),
  CONSTRAINT supplier_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000))),
  CONSTRAINT supplier_phone_check CHECK (((phone IS NULL) OR (char_length(phone) <= 30))),
  CONSTRAINT supplier_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.supplier FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.supplier FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.supplier TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.supplier FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.supplier TO service_role;

ALTER TABLE public.supplier ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "supplier_tenant_all" ON public.supplier;
CREATE POLICY "supplier_tenant_all" ON public.supplier AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.inventory_movement (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE CASCADE NOT NULL,
  supplier_id uuid REFERENCES public.supplier(id) ON DELETE SET NULL,
  movement_type text NOT NULL,
  quantity numeric NOT NULL,
  previous_quantity numeric NOT NULL,
  new_quantity numeric NOT NULL,
  unit_cost numeric,
  reason text NOT NULL,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inventory_movement_movement_type_check CHECK (movement_type IN ('entry', 'exit', 'adjustment', 'loss')),
  CONSTRAINT inventory_movement_new_quantity_check CHECK ((new_quantity >= (0)::numeric)),
  CONSTRAINT inventory_movement_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000))),
  CONSTRAINT inventory_movement_previous_quantity_check CHECK ((previous_quantity >= (0)::numeric)),
  CONSTRAINT inventory_movement_quantity_check CHECK ((quantity <> (0)::numeric)),
  CONSTRAINT inventory_movement_reason_check CHECK (((char_length(reason) >= 2) AND (char_length(reason) <= 120))),
  CONSTRAINT inventory_movement_unit_cost_check CHECK (((unit_cost IS NULL) OR (unit_cost >= (0)::numeric))),
  CONSTRAINT inventory_movement_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.inventory_movement FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.inventory_movement FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_movement TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.inventory_movement FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.inventory_movement TO service_role;

ALTER TABLE public.inventory_movement ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inventory_movement_tenant_all" ON public.inventory_movement;
CREATE POLICY "inventory_movement_tenant_all" ON public.inventory_movement AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.cash_session (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  opened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'open'::text,
  opening_amount numeric NOT NULL DEFAULT 0,
  expected_amount numeric,
  counted_amount numeric,
  discrepancy numeric,
  opening_notes text,
  closing_notes text,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cash_session_closing_notes_check CHECK (((closing_notes IS NULL) OR (char_length(closing_notes) <= 1000))),
  CONSTRAINT cash_session_counted_amount_check CHECK (((counted_amount IS NULL) OR (counted_amount >= (0)::numeric))),
  CONSTRAINT cash_session_expected_amount_check CHECK (((expected_amount IS NULL) OR (expected_amount >= (0)::numeric))),
  CONSTRAINT cash_session_opening_amount_check CHECK ((opening_amount >= (0)::numeric)),
  CONSTRAINT cash_session_opening_notes_check CHECK (((opening_notes IS NULL) OR (char_length(opening_notes) <= 1000))),
  CONSTRAINT cash_session_status_check CHECK (status IN ('open', 'closed')),
  CONSTRAINT cash_session_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.cash_session FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.cash_session FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cash_session TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.cash_session FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cash_session TO service_role;

ALTER TABLE public.cash_session ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cash_session_tenant_all" ON public.cash_session;
CREATE POLICY "cash_session_tenant_all" ON public.cash_session AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.cash_movement (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  cash_session_id uuid REFERENCES public.cash_session(id) ON DELETE CASCADE NOT NULL,
  movement_type text NOT NULL,
  direction text NOT NULL,
  amount numeric NOT NULL,
  description text NOT NULL,
  payment_method text,
  reference_order_id uuid REFERENCES public."order"(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cash_movement_amount_check CHECK ((amount > (0)::numeric)),
  CONSTRAINT cash_movement_description_check CHECK (((char_length(description) >= 2) AND (char_length(description) <= 240))),
  CONSTRAINT cash_movement_direction_check CHECK (direction IN ('in', 'out')),
  CONSTRAINT cash_movement_movement_type_check CHECK (movement_type IN ('sale', 'supply', 'withdrawal', 'expense', 'refund', 'adjustment')),
  CONSTRAINT cash_movement_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.cash_movement FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.cash_movement FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cash_movement TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.cash_movement FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.cash_movement TO service_role;

ALTER TABLE public.cash_movement ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cash_movement_tenant_all" ON public.cash_movement;
CREATE POLICY "cash_movement_tenant_all" ON public.cash_movement AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE INDEX IF NOT EXISTS cash_movement_session_created ON public.cash_movement USING btree (cash_session_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS menu_item_company_sku_unique ON public.menu_item USING btree (company_id, lower(sku)) WHERE (sku IS NOT NULL);

CREATE INDEX IF NOT EXISTS inventory_movement_company_created ON public.inventory_movement USING btree (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS cash_session_company_opened ON public.cash_session USING btree (company_id, opened_at DESC);

CREATE INDEX IF NOT EXISTS menu_item_company_stock_alert ON public.menu_item USING btree (company_id, stock_quantity) WHERE (track_stock = true);

CREATE INDEX IF NOT EXISTS inventory_movement_item_created ON public.inventory_movement USING btree (menu_item_id, created_at DESC);

CREATE INDEX IF NOT EXISTS supplier_company_name ON public.supplier USING btree (company_id, name);

CREATE UNIQUE INDEX IF NOT EXISTS cash_session_one_open_per_company ON public.cash_session USING btree (company_id) WHERE (status = 'open'::text);

CREATE OR REPLACE FUNCTION public.adjust_inventory_v1(_menu_item_id uuid, _new_quantity numeric, _reason text, _notes text DEFAULT NULL::text, _supplier_id uuid DEFAULT NULL::uuid, _unit_cost numeric DEFAULT NULL::numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _item public.menu_item%ROWTYPE;
  _movement_id uuid;
  _delta numeric;
  _movement_type text;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF _new_quantity < 0 THEN RAISE EXCEPTION 'O estoque não pode ser negativo'; END IF;
  IF char_length(trim(coalesce(_reason, ''))) < 2 THEN RAISE EXCEPTION 'Informe o motivo do ajuste'; END IF;
  IF _unit_cost IS NOT NULL AND _unit_cost < 0 THEN RAISE EXCEPTION 'Custo inválido'; END IF;
  IF _supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.supplier WHERE id = _supplier_id AND company_id = _company_id
  ) THEN RAISE EXCEPTION 'Fornecedor inválido'; END IF;

  SELECT * INTO _item FROM public.menu_item
  WHERE id = _menu_item_id AND company_id = _company_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;

  _delta := _new_quantity - _item.stock_quantity;
  IF _delta = 0 THEN RAISE EXCEPTION 'Informe uma quantidade diferente da atual'; END IF;
  _movement_type := CASE WHEN _delta > 0 THEN 'entry' ELSE 'exit' END;

  UPDATE public.menu_item SET
    stock_quantity = _new_quantity,
    track_stock = true,
    cost_price = coalesce(_unit_cost, cost_price)
  WHERE id = _item.id;

  INSERT INTO public.inventory_movement (
    company_id, menu_item_id, supplier_id, movement_type, quantity,
    previous_quantity, new_quantity, unit_cost, reason, notes, created_by
  ) VALUES (
    _company_id, _item.id, _supplier_id, _movement_type, _delta,
    _item.stock_quantity, _new_quantity, _unit_cost,
    trim(_reason), nullif(trim(coalesce(_notes, '')), ''), auth.uid()
  ) RETURNING id INTO _movement_id;
  RETURN _movement_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.adjust_inventory_v1(uuid, numeric, text, text, uuid, numeric) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.adjust_inventory_v1(uuid, numeric, text, text, uuid, numeric) TO authenticated;

GRANT EXECUTE ON FUNCTION public.adjust_inventory_v1(uuid, numeric, text, text, uuid, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.close_cash_session_v1(_cash_session_id uuid, _counted_amount numeric, _notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _session public.cash_session%ROWTYPE;
  _expected numeric;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF _counted_amount < 0 THEN RAISE EXCEPTION 'O valor contado não pode ser negativo'; END IF;
  SELECT * INTO _session FROM public.cash_session
  WHERE id = _cash_session_id AND company_id = _company_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Caixa não está aberto'; END IF;

  SELECT _session.opening_amount
    + coalesce(sum(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0)
  INTO _expected
  FROM public.cash_movement WHERE cash_session_id = _session.id;

  UPDATE public.cash_session SET
    status = 'closed', closed_by = auth.uid(), closed_at = now(),
    expected_amount = _expected, counted_amount = _counted_amount,
    discrepancy = _counted_amount - _expected,
    closing_notes = nullif(trim(coalesce(_notes, '')), '')
  WHERE id = _session.id;
  RETURN _session.id;
END;
$function$;

REVOKE ALL ON FUNCTION public.close_cash_session_v1(uuid, numeric, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.close_cash_session_v1(uuid, numeric, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.close_cash_session_v1(uuid, numeric, text) TO service_role;

CREATE OR REPLACE FUNCTION public.open_cash_session_v1(_opening_amount numeric, _notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _session_id uuid;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF _opening_amount < 0 THEN RAISE EXCEPTION 'O saldo inicial não pode ser negativo'; END IF;
  IF EXISTS (SELECT 1 FROM public.cash_session WHERE company_id = _company_id AND status = 'open') THEN
    RAISE EXCEPTION 'Já existe um caixa aberto';
  END IF;
  INSERT INTO public.cash_session (company_id, opened_by, opening_amount, opening_notes)
  VALUES (_company_id, auth.uid(), _opening_amount, nullif(trim(coalesce(_notes, '')), ''))
  RETURNING id INTO _session_id;
  RETURN _session_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.open_cash_session_v1(numeric, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.open_cash_session_v1(numeric, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.open_cash_session_v1(numeric, text) TO service_role;

CREATE OR REPLACE FUNCTION public.register_cash_movement_v1(_cash_session_id uuid, _movement_type text, _direction text, _amount numeric, _description text, _payment_method text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _movement_id uuid;
  _available numeric;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF _movement_type NOT IN ('sale', 'supply', 'withdrawal', 'expense', 'refund', 'adjustment') THEN
    RAISE EXCEPTION 'Tipo de movimentação inválido';
  END IF;
  IF _direction NOT IN ('in', 'out') OR _amount <= 0 THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  IF char_length(trim(coalesce(_description, ''))) < 2 THEN RAISE EXCEPTION 'Informe a descrição'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.cash_session
    WHERE id = _cash_session_id AND company_id = _company_id AND status = 'open'
  ) THEN RAISE EXCEPTION 'Caixa não está aberto'; END IF;
  IF _direction = 'out' THEN
    SELECT session.opening_amount
      + coalesce(sum(CASE WHEN movement.direction = 'in' THEN movement.amount ELSE -movement.amount END), 0)
    INTO _available
    FROM public.cash_session AS session
    LEFT JOIN public.cash_movement AS movement ON movement.cash_session_id = session.id
    WHERE session.id = _cash_session_id
    GROUP BY session.opening_amount;
    IF _amount > coalesce(_available, 0) THEN RAISE EXCEPTION 'Saldo insuficiente no caixa'; END IF;
  END IF;

  INSERT INTO public.cash_movement (
    company_id, cash_session_id, movement_type, direction,
    amount, description, payment_method, created_by
  ) VALUES (
    _company_id, _cash_session_id, _movement_type, _direction,
    _amount, trim(_description), nullif(trim(coalesce(_payment_method, '')), ''), auth.uid()
  ) RETURNING id INTO _movement_id;
  RETURN _movement_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.register_cash_movement_v1(uuid, text, text, numeric, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.register_cash_movement_v1(uuid, text, text, numeric, text, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.register_cash_movement_v1(uuid, text, text, numeric, text, text) TO service_role;

DROP TRIGGER IF EXISTS trg_supplier_updated ON public.supplier;
CREATE TRIGGER trg_supplier_updated BEFORE UPDATE ON public.supplier FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cash_session_updated ON public.cash_session;
CREATE TRIGGER trg_cash_session_updated BEFORE UPDATE ON public.cash_session FOR EACH ROW EXECUTE FUNCTION set_updated_at();
