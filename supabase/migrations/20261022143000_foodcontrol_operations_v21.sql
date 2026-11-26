-- 20261022143000_foodcontrol_operations_v21
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS delivery_zone_id uuid REFERENCES public.delivery_zone(id) ON DELETE SET NULL;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS dining_table_id uuid REFERENCES public.dining_table(id) ON DELETE SET NULL;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS dining_session_id uuid REFERENCES public.dining_session(id) ON DELETE SET NULL;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS service_label text;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS guest_count integer;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS attendant_name text;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS payment_received_at timestamptz;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS payment_received_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS payment_notes text;

DO $$ BEGIN ALTER TABLE public."order" ADD CONSTRAINT order_guest_count_check CHECK (((guest_count IS NULL) OR ((guest_count >= 1) AND (guest_count <= 100)))) NOT VALID; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.dining_area (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dining_area_company_id_name_key UNIQUE(company_id, name),
  CONSTRAINT dining_area_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 80))),
  CONSTRAINT dining_area_sort_order_check CHECK (((sort_order >= 0) AND (sort_order <= 10000))),
  CONSTRAINT dining_area_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.dining_area FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.dining_area FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dining_area TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.dining_area FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dining_area TO service_role;

ALTER TABLE public.dining_area ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dining_area_tenant_all" ON public.dining_area;
CREATE POLICY "dining_area_tenant_all" ON public.dining_area AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.dining_table (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  area_id uuid REFERENCES public.dining_area(id) ON DELETE SET NULL,
  name text NOT NULL,
  capacity integer NOT NULL DEFAULT 4,
  status text NOT NULL DEFAULT 'available'::text,
  qr_token uuid NOT NULL DEFAULT gen_random_uuid(),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dining_table_company_id_name_key UNIQUE(company_id, name),
  CONSTRAINT dining_table_qr_token_key UNIQUE(qr_token),
  CONSTRAINT dining_table_capacity_check CHECK (((capacity >= 1) AND (capacity <= 100))),
  CONSTRAINT dining_table_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 40))),
  CONSTRAINT dining_table_sort_order_check CHECK (((sort_order >= 0) AND (sort_order <= 10000))),
  CONSTRAINT dining_table_status_check CHECK (status IN ('available', 'occupied', 'reserved', 'cleaning', 'inactive')),
  CONSTRAINT dining_table_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.dining_table FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.dining_table FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dining_table TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.dining_table FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dining_table TO service_role;

ALTER TABLE public.dining_table ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dining_table_tenant_all" ON public.dining_table;
CREATE POLICY "dining_table_tenant_all" ON public.dining_table AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.dining_session (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  table_id uuid REFERENCES public.dining_table(id) ON DELETE RESTRICT NOT NULL,
  customer_name text,
  guest_count integer NOT NULL DEFAULT 1,
  attendant_name text,
  status text NOT NULL DEFAULT 'open'::text,
  opened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT dining_session_check CHECK ((((status = 'open'::text) AND (closed_at IS NULL)) OR (status <> 'open'::text))),
  CONSTRAINT dining_session_guest_count_check CHECK (((guest_count >= 1) AND (guest_count <= 100))),
  CONSTRAINT dining_session_status_check CHECK (status IN ('open', 'closed', 'cancelled')),
  CONSTRAINT dining_session_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.dining_session FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.dining_session FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dining_session TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.dining_session FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dining_session TO service_role;

ALTER TABLE public.dining_session ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dining_session_tenant_all" ON public.dining_session;
CREATE POLICY "dining_session_tenant_all" ON public.dining_session AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE UNIQUE INDEX IF NOT EXISTS dining_session_one_open_per_table ON public.dining_session USING btree (table_id) WHERE (status = 'open'::text);

CREATE INDEX IF NOT EXISTS idx_dining_table_company_status ON public.dining_table USING btree (company_id, status, sort_order);

CREATE INDEX IF NOT EXISTS idx_order_delivery_zone ON public."order" USING btree (company_id, delivery_zone_id, created_at DESC) WHERE (delivery_zone_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_order_dining_session ON public."order" USING btree (dining_session_id, created_at) WHERE (dining_session_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_dining_session_company_status ON public.dining_session USING btree (company_id, status, opened_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_company_service ON public."order" USING btree (company_id, type, created_at DESC);

CREATE OR REPLACE FUNCTION public.close_dining_session_v1(_session_id uuid, _payment_method text, _payment_notes text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _table_id uuid;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  SELECT table_id INTO _table_id FROM public.dining_session
  WHERE id = _session_id AND company_id = _company_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
  UPDATE public."order" SET
    status = 'entregue', delivered_at = coalesce(delivered_at, now()),
    payment_method = _payment_method, payment_status = 'pago',
    payment_received_at = now(), payment_received_by = auth.uid(),
    payment_notes = nullif(trim(_payment_notes), '')
  WHERE dining_session_id = _session_id AND company_id = _company_id AND status <> 'cancelado';
  UPDATE public.dining_session SET
    status = 'closed', closed_at = now(), closed_by = auth.uid()
  WHERE id = _session_id;
  UPDATE public.dining_table SET status = 'cleaning' WHERE id = _table_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.close_dining_session_v1(uuid, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.close_dining_session_v1(uuid, text, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.close_dining_session_v1(uuid, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.create_public_order_v3(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company public.company%ROWTYPE;
  _zone public.delivery_zone%ROWTYPE;
  _customer_id uuid;
  _order_id uuid := gen_random_uuid();
  _existing_order_id uuid;
  _line jsonb;
  _item public.menu_item%ROWTYPE;
  _qty int;
  _extras jsonb;
  _extras_total numeric;
  _requested_extra_count int;
  _distinct_extra_count int;
  _matched_extra_count int;
  _unit_price numeric;
  _subtotal numeric := 0;
  _delivery_fee numeric := 0;
  _effective_min_order numeric := 0;
  _discount numeric := 0;
  _total numeric;
  _eta_minutes int;
  _phone text := regexp_replace(coalesce(_customer_phone, ''), '\D', '', 'g');
  _coupon public.coupon%ROWTYPE;
  _allowed boolean := false;
BEGIN
  SELECT * INTO _company
  FROM public.company
  WHERE slug = lower(trim(_slug)) AND status IN ('trial', 'active');
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante indisponível'; END IF;

  IF _client_token IS NULL THEN RAISE EXCEPTION 'Identificador do pedido inválido'; END IF;
  SELECT id INTO _existing_order_id
  FROM public."order"
  WHERE company_id = _company.id AND client_token = _client_token;
  IF FOUND THEN RETURN _existing_order_id; END IF;

  IF length(trim(coalesce(_customer_name, ''))) < 2 OR length(trim(_customer_name)) > 120 THEN
    RAISE EXCEPTION 'Informe seu nome';
  END IF;
  IF length(_phone) < 10 OR length(_phone) > 15 THEN
    RAISE EXCEPTION 'Informe um telefone válido';
  END IF;
  IF _order_type NOT IN ('delivery', 'pickup') THEN RAISE EXCEPTION 'Tipo de pedido inválido'; END IF;
  IF coalesce((_company.service_modes->>_order_type)::boolean, true) IS NOT TRUE THEN
    RAISE EXCEPTION 'Esta modalidade está indisponível';
  END IF;
  IF length(coalesce(_notes, '')) > 800 THEN
    RAISE EXCEPTION 'Os dados do pedido excedem o tamanho permitido';
  END IF;

  IF _order_type = 'delivery' THEN
    IF coalesce(jsonb_typeof(_customer_address), 'null') <> 'object'
      OR length(trim(coalesce(_customer_address->>'street', ''))) < 2
      OR length(trim(coalesce(_customer_address->>'number', ''))) < 1
      OR length(trim(coalesce(_customer_address->>'neighborhood', ''))) < 2 THEN
      RAISE EXCEPTION 'Informe o endereço completo de entrega';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.delivery_zone
      WHERE company_id = _company.id AND active = true
    ) THEN
      SELECT * INTO _zone
      FROM public.delivery_zone
      WHERE id = _delivery_zone_id AND company_id = _company.id AND active = true;
      IF NOT FOUND THEN RAISE EXCEPTION 'Escolha um bairro atendido'; END IF;
      _delivery_fee := greatest(coalesce(_zone.delivery_fee, _company.delivery_fee), 0);
      _effective_min_order := greatest(coalesce(_zone.min_order, _company.min_order), 0);
      _eta_minutes := _zone.eta_minutes;
      _customer_address := _customer_address || jsonb_build_object(
        'zone_id', _zone.id,
        'zone_name', _zone.name
      );
    ELSE
      _delivery_fee := greatest(_company.delivery_fee, 0);
      _effective_min_order := greatest(_company.min_order, 0);
      _eta_minutes := coalesce((_company.operation_settings->>'default_prep_minutes')::int, 30) + 15;
    END IF;
  ELSE
    _customer_address := NULL;
    _delivery_zone_id := NULL;
    _effective_min_order := greatest(_company.min_order, 0);
    _eta_minutes := coalesce((_company.operation_settings->>'default_prep_minutes')::int, 30);
  END IF;

  _allowed := CASE _payment_method
    WHEN 'cash_on_delivery' THEN coalesce((_company.payment_methods->>'cash')::boolean, true)
    WHEN 'credit_card_on_delivery' THEN coalesce((_company.payment_methods->>'credit_card')::boolean, true)
    WHEN 'debit_card_on_delivery' THEN coalesce((_company.payment_methods->>'debit_card')::boolean, true)
    WHEN 'pix_on_delivery' THEN coalesce((_company.payment_methods->>'pix_at_counter')::boolean, false)
    WHEN 'card_on_delivery' THEN coalesce((_company.payment_methods->>'credit_card')::boolean, true)
    ELSE false
  END;
  IF NOT _allowed THEN RAISE EXCEPTION 'Forma de pagamento indisponível'; END IF;

  IF _scheduled_for IS NOT NULL AND
    (_scheduled_for < now() + interval '30 minutes' OR _scheduled_for > now() + interval '7 days') THEN
    RAISE EXCEPTION 'Agende entre 30 minutos e 7 dias a partir de agora';
  END IF;
  IF _scheduled_for IS NOT NULL AND
    coalesce((_company.operation_settings->>'accept_scheduled_orders')::boolean, true) IS NOT TRUE THEN
    RAISE EXCEPTION 'Este restaurante não aceita pedidos agendados';
  END IF;
  IF NOT public.restaurant_open_at(
    _company.business_hours, coalesce(_scheduled_for, now()), _company.timezone
  ) THEN
    RAISE EXCEPTION 'O restaurante está fechado no horário escolhido';
  END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) < 1 OR jsonb_array_length(_lines) > 50 THEN
    RAISE EXCEPTION 'Carrinho inválido';
  END IF;

  FOR _line IN SELECT value FROM jsonb_array_elements(_lines)
  LOOP
    _qty := coalesce((_line->>'qty')::int, 0);
    IF _qty < 1 OR _qty > 50 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
    IF length(coalesce(_line->>'notes', '')) > 500 THEN
      RAISE EXCEPTION 'A observação de um item excede o tamanho permitido';
    END IF;
    SELECT * INTO _item
    FROM public.menu_item
    WHERE id = (_line->>'menu_item_id')::uuid
      AND company_id = _company.id AND available = true AND price >= 0
      AND (category_id IS NULL OR EXISTS (
        SELECT 1 FROM public.menu_category AS category
        WHERE category.id = menu_item.category_id
          AND category.company_id = menu_item.company_id AND category.active = true
      ));
    IF NOT FOUND THEN RAISE EXCEPTION 'Um item do carrinho não está mais disponível'; END IF;

    WITH requested AS (
      SELECT (value->>'id')::uuid AS id, coalesce((value->>'qty')::int, 0) AS qty
      FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
    ), matched AS (
      SELECT requested.id, requested.qty, extra.name, extra.price
      FROM requested JOIN public.menu_item_extra AS extra
        ON extra.id = requested.id AND extra.menu_item_id = _item.id
       AND extra.price >= 0 AND requested.qty BETWEEN 1 AND extra.max_qty
    )
    SELECT (SELECT count(*) FROM requested), (SELECT count(DISTINCT id) FROM requested),
      count(*), coalesce(sum(price * qty), 0),
      coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'price', price, 'qty', qty, 'total', price * qty
      ) ORDER BY name) FILTER (WHERE id IS NOT NULL), '[]'::jsonb)
    INTO _requested_extra_count, _distinct_extra_count, _matched_extra_count,
      _extras_total, _extras
    FROM matched;
    IF _requested_extra_count <> _distinct_extra_count OR _requested_extra_count <> _matched_extra_count THEN
      RAISE EXCEPTION 'Um adicional do carrinho é inválido';
    END IF;
    _unit_price := _item.price + _extras_total;
    _subtotal := _subtotal + (_unit_price * _qty);
  END LOOP;

  IF _subtotal < _effective_min_order THEN
    RAISE EXCEPTION 'O pedido mínimo é R$ %', to_char(_effective_min_order, 'FM999990D00');
  END IF;

  IF nullif(trim(coalesce(_coupon_code, '')), '') IS NOT NULL THEN
    SELECT * INTO _coupon FROM public.coupon
    WHERE company_id = _company.id AND lower(code) = lower(trim(_coupon_code))
      AND active = true AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at >= now())
      AND (max_uses IS NULL OR uses_count < max_uses)
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cupom inválido ou expirado'; END IF;
    IF _subtotal < _coupon.min_order THEN
      RAISE EXCEPTION 'Este cupom exige pedido mínimo de R$ %', to_char(_coupon.min_order, 'FM999990D00');
    END IF;
    _discount := CASE
      WHEN _coupon.discount_type = 'percent' THEN round(_subtotal * least(_coupon.discount_value, 100) / 100, 2)
      ELSE least(_coupon.discount_value, _subtotal)
    END;
  END IF;

  _total := greatest(0, _subtotal + _delivery_fee - _discount);
  IF _payment_method = 'cash_on_delivery' AND _payment_change_for IS NOT NULL AND _payment_change_for < _total THEN
    RAISE EXCEPTION 'O valor para troco deve ser igual ou maior que o total';
  END IF;
  IF _payment_method <> 'cash_on_delivery' THEN _payment_change_for := NULL; END IF;

  BEGIN
    INSERT INTO public.customer (
      company_id, name, phone, address, total_orders, total_spent, last_order_at
    ) VALUES (
      _company.id, trim(_customer_name), _phone, _customer_address, 1, _total, now()
    )
    ON CONFLICT (company_id, phone) DO UPDATE SET
      name = EXCLUDED.name, address = EXCLUDED.address,
      total_orders = public.customer.total_orders + 1,
      total_spent = public.customer.total_spent + _total, last_order_at = now()
    RETURNING id INTO _customer_id;

    INSERT INTO public."order" (
      id, company_id, customer_id, customer_name, customer_phone, customer_address,
      type, status, payment_method, payment_status, subtotal, delivery_fee, discount,
      total, notes, eta_minutes, source, scheduled_for, payment_change_for, coupon_code,
      client_token, delivery_zone_id, service_label
    ) VALUES (
      _order_id, _company.id, _customer_id, trim(_customer_name), _phone, _customer_address,
      _order_type, 'novo', _payment_method, 'pendente', _subtotal, _delivery_fee, _discount,
      _total, nullif(trim(coalesce(_notes, '')), ''), _eta_minutes, 'cardapio', _scheduled_for,
      _payment_change_for, CASE WHEN _coupon.id IS NULL THEN NULL ELSE upper(_coupon.code) END,
      _client_token, _delivery_zone_id,
      CASE WHEN _order_type = 'delivery' THEN coalesce(_zone.name, 'Entrega') ELSE 'Retirada' END
    );

    FOR _line IN SELECT value FROM jsonb_array_elements(_lines)
    LOOP
      _qty := (_line->>'qty')::int;
      SELECT * INTO _item FROM public.menu_item
      WHERE id = (_line->>'menu_item_id')::uuid AND company_id = _company.id
        AND available = true AND price >= 0;
      WITH requested AS (
        SELECT (value->>'id')::uuid AS id, coalesce((value->>'qty')::int, 0) AS qty
        FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
      ), matched AS (
        SELECT requested.id, requested.qty, extra.name, extra.price
        FROM requested JOIN public.menu_item_extra AS extra
          ON extra.id = requested.id AND extra.menu_item_id = _item.id
         AND requested.qty BETWEEN 1 AND extra.max_qty
      )
      SELECT count(*), coalesce(sum(price * qty), 0),
        coalesce(jsonb_agg(jsonb_build_object(
          'id', id, 'name', name, 'price', price, 'qty', qty, 'total', price * qty
        ) ORDER BY name) FILTER (WHERE id IS NOT NULL), '[]'::jsonb)
      INTO _matched_extra_count, _extras_total, _extras FROM matched;
      _unit_price := _item.price + _extras_total;
      INSERT INTO public.order_item (
        order_id, menu_item_id, name, qty, unit_price, total, extras, notes
      ) VALUES (
        _order_id, _item.id, _item.name, _qty, _unit_price, _unit_price * _qty,
        _extras, nullif(trim(coalesce(_line->>'notes', '')), '')
      );
    END LOOP;
    IF _coupon.id IS NOT NULL THEN
      UPDATE public.coupon SET uses_count = uses_count + 1 WHERE id = _coupon.id;
    END IF;
  EXCEPTION WHEN unique_violation THEN
    SELECT id INTO _existing_order_id FROM public."order"
    WHERE company_id = _company.id AND client_token = _client_token;
    IF FOUND THEN RETURN _existing_order_id; END IF;
    RAISE;
  END;
  RETURN _order_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_public_order_v3(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_public_order_v3(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.create_staff_order_v1(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _order_id uuid := gen_random_uuid();
  _session_id uuid;
  _table public.dining_table%ROWTYPE;
  _line jsonb;
  _item public.menu_item%ROWTYPE;
  _qty int;
  _subtotal numeric := 0;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF _order_type NOT IN ('dine_in', 'counter') THEN RAISE EXCEPTION 'Canal interno inválido'; END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) < 1 OR jsonb_array_length(_lines) > 50 THEN
    RAISE EXCEPTION 'Adicione ao menos um item';
  END IF;
  IF _order_type = 'dine_in' THEN
    SELECT * INTO _table FROM public.dining_table
    WHERE id = _dining_table_id AND company_id = _company_id AND active = true
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Mesa inválida'; END IF;
    SELECT id INTO _session_id FROM public.dining_session
    WHERE table_id = _table.id AND status = 'open' FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public.dining_session (
        company_id, table_id, customer_name, guest_count, attendant_name, opened_by
      ) VALUES (
        _company_id, _table.id, nullif(trim(_customer_name), ''),
        greatest(coalesce(_guest_count, 1), 1), nullif(trim(_attendant_name), ''), auth.uid()
      ) RETURNING id INTO _session_id;
      UPDATE public.dining_table SET status = 'occupied' WHERE id = _table.id;
    END IF;
  END IF;
  FOR _line IN SELECT value FROM jsonb_array_elements(_lines)
  LOOP
    _qty := coalesce((_line->>'qty')::int, 0);
    IF _qty < 1 OR _qty > 50 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
    SELECT * INTO _item FROM public.menu_item
    WHERE id = (_line->>'menu_item_id')::uuid AND company_id = _company_id AND available = true;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item indisponível'; END IF;
    _subtotal := _subtotal + (_item.price * _qty);
  END LOOP;
  INSERT INTO public."order" (
    id, company_id, customer_name, customer_phone, type, status, payment_method,
    payment_status, subtotal, delivery_fee, discount, total, notes, eta_minutes,
    source, dining_table_id, dining_session_id, guest_count, attendant_name, service_label
  ) VALUES (
    _order_id, _company_id, coalesce(nullif(trim(_customer_name), ''),
      CASE WHEN _order_type = 'dine_in' THEN _table.name ELSE 'Cliente balcão' END),
    regexp_replace(coalesce(_customer_phone, ''), '\D', '', 'g'),
    _order_type, 'novo', nullif(_payment_method, ''), 'pendente', _subtotal, 0, 0,
    _subtotal, nullif(trim(_notes), ''), 30,
    CASE WHEN _order_type = 'dine_in' THEN 'salao' ELSE 'balcao' END,
    _dining_table_id, _session_id, greatest(coalesce(_guest_count, 1), 1),
    nullif(trim(_attendant_name), ''),
    CASE WHEN _order_type = 'dine_in' THEN _table.name ELSE 'Balcão' END
  );
  FOR _line IN SELECT value FROM jsonb_array_elements(_lines)
  LOOP
    _qty := (_line->>'qty')::int;
    SELECT * INTO _item FROM public.menu_item
    WHERE id = (_line->>'menu_item_id')::uuid AND company_id = _company_id AND available = true;
    INSERT INTO public.order_item (order_id, menu_item_id, name, qty, unit_price, total, extras, notes)
    VALUES (
      _order_id, _item.id, _item.name, _qty, _item.price, _item.price * _qty,
      '[]'::jsonb, nullif(trim(coalesce(_line->>'notes', '')), '')
    );
  END LOOP;
  RETURN _order_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_staff_order_v1(text, text, text, uuid, integer, text, text, text, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_staff_order_v1(text, text, text, uuid, integer, text, text, text, jsonb) TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_staff_order_v1(text, text, text, uuid, integer, text, text, text, jsonb) TO service_role;

DROP TRIGGER IF EXISTS trg_dining_area_updated ON public.dining_area;
CREATE TRIGGER trg_dining_area_updated BEFORE UPDATE ON public.dining_area FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_dining_table_updated ON public.dining_table;
CREATE TRIGGER trg_dining_table_updated BEFORE UPDATE ON public.dining_table FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_dining_session_updated ON public.dining_session;
CREATE TRIGGER trg_dining_session_updated BEFORE UPDATE ON public.dining_session FOR EACH ROW EXECUTE FUNCTION set_updated_at();
