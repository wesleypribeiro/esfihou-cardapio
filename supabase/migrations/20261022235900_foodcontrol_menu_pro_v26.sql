-- 20261022235900_foodcontrol_menu_pro_v26
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS publication_status text NOT NULL DEFAULT 'published'::text;

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

ALTER TABLE public.menu_item ADD COLUMN IF NOT EXISTS product_type text NOT NULL DEFAULT 'standard'::text;

DO $$ BEGIN ALTER TABLE public.menu_item ADD CONSTRAINT menu_item_product_type_check CHECK (product_type IN ('standard', 'pizza')) NOT VALID; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE public.menu_item ADD CONSTRAINT menu_item_publication_status_check CHECK (publication_status IN ('draft', 'published', 'archived')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE public.menu_item ADD CONSTRAINT menu_item_sort_order_check CHECK ((sort_order >= 0)); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.menu_option_group (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  description text,
  min_choices integer NOT NULL DEFAULT 0,
  max_choices integer NOT NULL DEFAULT 1,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_option_group_choices_check CHECK (((min_choices >= 0) AND ((max_choices >= 1) AND (max_choices <= 30)) AND (min_choices <= max_choices))),
  CONSTRAINT menu_option_group_description_check CHECK (((description IS NULL) OR (length(description) <= 240))),
  CONSTRAINT menu_option_group_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80))),
  CONSTRAINT menu_option_group_sort_check CHECK ((sort_order >= 0)),
  CONSTRAINT menu_option_group_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_option_group FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.menu_option_group FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_option_group TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.menu_option_group FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_option_group TO service_role;

GRANT SELECT (active, company_id, description, group_kind, id, max_choices, min_choices, name, pricing_strategy, sort_order) ON TABLE public.menu_option_group TO anon;

ALTER TABLE public.menu_option_group ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "menu_option_group_anon_select" ON public.menu_option_group;
CREATE POLICY "menu_option_group_anon_select" ON public.menu_option_group AS PERMISSIVE FOR SELECT TO anon
  USING (active AND (EXISTS ( SELECT 1
   FROM company company
  WHERE ((company.id = menu_option_group.company_id) AND (company.status = ANY (ARRAY['trial'::company_status, 'active'::company_status]))))));

DROP POLICY IF EXISTS "menu_option_group_tenant_all" ON public.menu_option_group;
CREATE POLICY "menu_option_group_tenant_all" ON public.menu_option_group AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.menu_option_value (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  group_id uuid REFERENCES public.menu_option_group(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  price_delta numeric NOT NULL DEFAULT 0,
  cost_delta numeric NOT NULL DEFAULT 0,
  max_qty integer NOT NULL DEFAULT 1,
  sku text,
  sort_order integer NOT NULL DEFAULT 0,
  available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_option_value_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 80))),
  CONSTRAINT menu_option_value_numbers_check CHECK (((price_delta >= (0)::numeric) AND (cost_delta >= (0)::numeric) AND ((max_qty >= 1) AND (max_qty <= 20)) AND (sort_order >= 0))),
  CONSTRAINT menu_option_value_sku_check CHECK (((sku IS NULL) OR (length(sku) <= 80))),
  CONSTRAINT menu_option_value_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_option_value FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.menu_option_value FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_option_value TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.menu_option_value FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_option_value TO service_role;

GRANT SELECT (available, group_id, id, max_qty, name, price_delta, sort_order) ON TABLE public.menu_option_value TO anon;

ALTER TABLE public.menu_option_value ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "menu_option_value_anon_select" ON public.menu_option_value;
CREATE POLICY "menu_option_value_anon_select" ON public.menu_option_value AS PERMISSIVE FOR SELECT TO anon
  USING (available AND (EXISTS ( SELECT 1
   FROM (menu_option_group option_group
     JOIN company company ON ((company.id = option_group.company_id)))
  WHERE ((option_group.id = menu_option_value.group_id) AND option_group.active AND (company.status = ANY (ARRAY['trial'::company_status, 'active'::company_status]))))));

DROP POLICY IF EXISTS "menu_option_value_tenant_all" ON public.menu_option_value;
CREATE POLICY "menu_option_value_tenant_all" ON public.menu_option_value AS PERMISSIVE FOR ALL TO public
  USING (EXISTS ( SELECT 1
   FROM menu_option_group option_group
  WHERE ((option_group.id = menu_option_value.group_id) AND ((option_group.company_id = current_company_id()) OR is_super_admin()))))
  WITH CHECK (EXISTS ( SELECT 1
   FROM menu_option_group option_group
  WHERE ((option_group.id = menu_option_value.group_id) AND ((option_group.company_id = current_company_id()) OR is_super_admin()))));

CREATE TABLE IF NOT EXISTS public.menu_item_option_group (
  menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE CASCADE NOT NULL,
  option_group_id uuid REFERENCES public.menu_option_group(id) ON DELETE CASCADE NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_item_option_group_sort_check CHECK ((sort_order >= 0)),
  CONSTRAINT menu_item_option_group_pkey PRIMARY KEY(menu_item_id, option_group_id)
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_item_option_group FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.menu_item_option_group FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_item_option_group TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.menu_item_option_group FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_item_option_group TO service_role;

GRANT SELECT (menu_item_id, option_group_id, sort_order) ON TABLE public.menu_item_option_group TO anon;

ALTER TABLE public.menu_item_option_group ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "menu_item_option_group_anon_select" ON public.menu_item_option_group;
CREATE POLICY "menu_item_option_group_anon_select" ON public.menu_item_option_group AS PERMISSIVE FOR SELECT TO anon
  USING (EXISTS ( SELECT 1
   FROM ((menu_item item
     JOIN menu_option_group option_group ON (((option_group.id = menu_item_option_group.option_group_id) AND (option_group.company_id = item.company_id))))
     JOIN company company ON ((company.id = item.company_id)))
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND item.available AND (item.publication_status = 'published'::text) AND option_group.active AND (company.status = ANY (ARRAY['trial'::company_status, 'active'::company_status])))));

DROP POLICY IF EXISTS "menu_item_option_group_tenant_all" ON public.menu_item_option_group;
CREATE POLICY "menu_item_option_group_tenant_all" ON public.menu_item_option_group AS PERMISSIVE FOR ALL TO public
  USING (EXISTS ( SELECT 1
   FROM menu_item item
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND ((item.company_id = current_company_id()) OR is_super_admin()))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM menu_item item
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND ((item.company_id = current_company_id()) OR is_super_admin())))) AND (EXISTS ( SELECT 1
   FROM (menu_item item
     JOIN menu_option_group option_group ON ((option_group.company_id = item.company_id)))
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND (option_group.id = menu_item_option_group.option_group_id)))));

CREATE INDEX IF NOT EXISTS idx_menu_item_option_group_item ON public.menu_item_option_group USING btree (menu_item_id, sort_order);

CREATE INDEX IF NOT EXISTS idx_menu_option_group_company ON public.menu_option_group USING btree (company_id, active, sort_order, name);

CREATE INDEX IF NOT EXISTS idx_menu_option_value_group ON public.menu_option_value USING btree (group_id, available, sort_order, name);

CREATE INDEX IF NOT EXISTS idx_menu_item_catalog_order ON public.menu_item USING btree (company_id, publication_status, category_id, sort_order, name);

CREATE OR REPLACE FUNCTION public.create_public_order_v4(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb)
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
  _options jsonb;
  _options_total numeric;
  _requested_extra_count int;
  _distinct_extra_count int;
  _matched_extra_count int;
  _requested_option_count int;
  _distinct_option_count int;
  _matched_option_count int;
  _invalid_group_count int;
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
  SELECT * INTO _company FROM public.company
  WHERE slug = lower(trim(_slug)) AND status IN ('trial', 'active');
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante indisponível'; END IF;

  IF _client_token IS NULL THEN RAISE EXCEPTION 'Identificador do pedido inválido'; END IF;
  SELECT id INTO _existing_order_id FROM public."order"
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
    IF EXISTS (SELECT 1 FROM public.delivery_zone WHERE company_id = _company.id AND active) THEN
      SELECT * INTO _zone FROM public.delivery_zone
      WHERE id = _delivery_zone_id AND company_id = _company.id AND active;
      IF NOT FOUND THEN RAISE EXCEPTION 'Escolha um bairro atendido'; END IF;
      _delivery_fee := greatest(coalesce(_zone.delivery_fee, _company.delivery_fee), 0);
      _effective_min_order := greatest(coalesce(_zone.min_order, _company.min_order), 0);
      _eta_minutes := _zone.eta_minutes;
      _customer_address := _customer_address || jsonb_build_object(
        'zone_id', _zone.id, 'zone_name', _zone.name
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
  ) THEN RAISE EXCEPTION 'O restaurante está fechado no horário escolhido'; END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) < 1
    OR jsonb_array_length(_lines) > 50 THEN RAISE EXCEPTION 'Carrinho inválido'; END IF;

  FOR _line IN SELECT value FROM jsonb_array_elements(_lines)
  LOOP
    _qty := coalesce((_line->>'qty')::int, 0);
    IF _qty < 1 OR _qty > 50 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
    IF length(coalesce(_line->>'notes', '')) > 500 THEN
      RAISE EXCEPTION 'A observação de um item excede o tamanho permitido';
    END IF;
    SELECT * INTO _item FROM public.menu_item
    WHERE id = (_line->>'menu_item_id')::uuid
      AND company_id = _company.id AND available AND publication_status = 'published' AND price >= 0
      AND (category_id IS NULL OR EXISTS (
        SELECT 1 FROM public.menu_category category
        WHERE category.id = menu_item.category_id
          AND category.company_id = menu_item.company_id AND category.active
      ));
    IF NOT FOUND THEN RAISE EXCEPTION 'Um item do carrinho não está mais disponível'; END IF;

    WITH requested AS (
      SELECT (value->>'id')::uuid id, coalesce((value->>'qty')::int, 0) qty
      FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
    ), matched AS (
      SELECT requested.id, requested.qty, extra.name, extra.price
      FROM requested JOIN public.menu_item_extra extra
        ON extra.id = requested.id AND extra.menu_item_id = _item.id
       AND extra.price >= 0 AND requested.qty BETWEEN 1 AND extra.max_qty
    )
    SELECT (SELECT count(*) FROM requested), (SELECT count(DISTINCT id) FROM requested),
      count(*), coalesce(sum(price * qty), 0),
      coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'kind', 'extra', 'name', name, 'price', price, 'qty', qty,
        'total', price * qty
      ) ORDER BY name) FILTER (WHERE id IS NOT NULL), '[]'::jsonb)
    INTO _requested_extra_count, _distinct_extra_count, _matched_extra_count,
      _extras_total, _extras FROM matched;
    IF _requested_extra_count <> _distinct_extra_count
      OR _requested_extra_count <> _matched_extra_count THEN
      RAISE EXCEPTION 'Um adicional do carrinho é inválido';
    END IF;

    WITH requested AS (
      SELECT (value->>'id')::uuid id, coalesce((value->>'qty')::int, 0) qty
      FROM jsonb_array_elements(coalesce(_line->'options', '[]'::jsonb))
    ), matched AS (
      SELECT requested.id, requested.qty, option_value.name,
        option_value.price_delta, option_value.group_id, option_group.name group_name
      FROM requested
      JOIN public.menu_option_value option_value
        ON option_value.id = requested.id AND option_value.available
       AND requested.qty BETWEEN 1 AND option_value.max_qty
      JOIN public.menu_option_group option_group
        ON option_group.id = option_value.group_id
       AND option_group.company_id = _company.id AND option_group.active
      JOIN public.menu_item_option_group assignment
        ON assignment.option_group_id = option_group.id AND assignment.menu_item_id = _item.id
    ), selection_by_group AS (
      SELECT group_id, sum(qty)::integer selected FROM matched GROUP BY group_id
    ), assigned AS (
      SELECT option_group.id, option_group.min_choices, option_group.max_choices,
        coalesce(selection_by_group.selected, 0) selected
      FROM public.menu_item_option_group assignment
      JOIN public.menu_option_group option_group
        ON option_group.id = assignment.option_group_id AND option_group.active
      LEFT JOIN selection_by_group ON selection_by_group.group_id = option_group.id
      WHERE assignment.menu_item_id = _item.id
    )
    SELECT (SELECT count(*) FROM requested), (SELECT count(DISTINCT id) FROM requested),
      (SELECT count(*) FROM matched),
      (SELECT count(*) FROM assigned WHERE selected < min_choices OR selected > max_choices),
      coalesce((SELECT sum(price_delta * qty) FROM matched), 0),
      coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'kind', 'option', 'group_id', group_id, 'group_name', group_name,
        'name', name, 'price', price_delta, 'qty', qty, 'total', price_delta * qty
      ) ORDER BY group_name, name) FROM matched), '[]'::jsonb)
    INTO _requested_option_count, _distinct_option_count, _matched_option_count,
      _invalid_group_count, _options_total, _options;
    IF _requested_option_count <> _distinct_option_count
      OR _requested_option_count <> _matched_option_count THEN
      RAISE EXCEPTION 'Uma personalização do carrinho é inválida';
    END IF;
    IF _invalid_group_count > 0 THEN
      RAISE EXCEPTION 'Escolha as opções obrigatórias do produto';
    END IF;

    _unit_price := _item.price + _extras_total + _options_total;
    _subtotal := _subtotal + (_unit_price * _qty);
  END LOOP;

  IF _subtotal < _effective_min_order THEN
    RAISE EXCEPTION 'O pedido mínimo é R$ %', to_char(_effective_min_order, 'FM999990D00');
  END IF;
  IF nullif(trim(coalesce(_coupon_code, '')), '') IS NOT NULL THEN
    SELECT * INTO _coupon FROM public.coupon
    WHERE company_id = _company.id AND lower(code) = lower(trim(_coupon_code))
      AND active AND (starts_at IS NULL OR starts_at <= now())
      AND (ends_at IS NULL OR ends_at >= now())
      AND (max_uses IS NULL OR uses_count < max_uses)
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cupom inválido ou expirado'; END IF;
    IF _subtotal < _coupon.min_order THEN
      RAISE EXCEPTION 'Este cupom exige pedido mínimo de R$ %',
        to_char(_coupon.min_order, 'FM999990D00');
    END IF;
    _discount := CASE
      WHEN _coupon.discount_type = 'percent'
        THEN round(_subtotal * least(_coupon.discount_value, 100) / 100, 2)
      ELSE least(_coupon.discount_value, _subtotal)
    END;
  END IF;

  _total := greatest(0, _subtotal + _delivery_fee - _discount);
  IF _payment_method = 'cash_on_delivery' AND _payment_change_for IS NOT NULL
    AND _payment_change_for < _total THEN
    RAISE EXCEPTION 'O valor para troco deve ser igual ou maior que o total';
  END IF;
  IF _payment_method <> 'cash_on_delivery' THEN _payment_change_for := NULL; END IF;

  BEGIN
    INSERT INTO public.customer (
      company_id, name, phone, address, total_orders, total_spent, last_order_at
    ) VALUES (
      _company.id, trim(_customer_name), _phone, _customer_address, 1, _total, now()
    ) ON CONFLICT (company_id, phone) DO UPDATE SET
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
        AND available AND publication_status = 'published' AND price >= 0;
      WITH requested AS (
        SELECT (value->>'id')::uuid id, coalesce((value->>'qty')::int, 0) qty
        FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
      ), matched AS (
        SELECT requested.id, requested.qty, extra.name, extra.price
        FROM requested JOIN public.menu_item_extra extra
          ON extra.id = requested.id AND extra.menu_item_id = _item.id
         AND requested.qty BETWEEN 1 AND extra.max_qty
      )
      SELECT count(*), coalesce(sum(price * qty), 0),
        coalesce(jsonb_agg(jsonb_build_object(
          'id', id, 'kind', 'extra', 'name', name, 'price', price, 'qty', qty,
          'total', price * qty
        ) ORDER BY name) FILTER (WHERE id IS NOT NULL), '[]'::jsonb)
      INTO _matched_extra_count, _extras_total, _extras FROM matched;

      WITH requested AS (
        SELECT (value->>'id')::uuid id, coalesce((value->>'qty')::int, 0) qty
        FROM jsonb_array_elements(coalesce(_line->'options', '[]'::jsonb))
      ), matched AS (
        SELECT requested.id, requested.qty, option_value.name,
          option_value.price_delta, option_value.group_id, option_group.name group_name
        FROM requested
        JOIN public.menu_option_value option_value
          ON option_value.id = requested.id AND option_value.available
        JOIN public.menu_option_group option_group
          ON option_group.id = option_value.group_id
         AND option_group.company_id = _company.id AND option_group.active
        JOIN public.menu_item_option_group assignment
          ON assignment.option_group_id = option_group.id AND assignment.menu_item_id = _item.id
      )
      SELECT count(*), coalesce(sum(price_delta * qty), 0),
        coalesce(jsonb_agg(jsonb_build_object(
          'id', id, 'kind', 'option', 'group_id', group_id, 'group_name', group_name,
          'name', name, 'price', price_delta, 'qty', qty, 'total', price_delta * qty
        ) ORDER BY group_name, name) FILTER (WHERE id IS NOT NULL), '[]'::jsonb)
      INTO _matched_option_count, _options_total, _options FROM matched;

      _unit_price := _item.price + _extras_total + _options_total;
      INSERT INTO public.order_item (
        order_id, menu_item_id, name, qty, unit_price, total, extras, notes
      ) VALUES (
        _order_id, _item.id, _item.name, _qty, _unit_price, _unit_price * _qty,
        coalesce(_extras, '[]'::jsonb) || coalesce(_options, '[]'::jsonb),
        nullif(trim(coalesce(_line->>'notes', '')), '')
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

REVOKE ALL ON FUNCTION public.create_public_order_v4(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_public_order_v4(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.create_staff_order_v2(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb)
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
  _qty integer;
  _subtotal numeric := 0;
  _unit_price numeric;
  _options_total numeric;
  _options jsonb;
  _requested_count integer;
  _distinct_count integer;
  _matched_count integer;
  _invalid_group_count integer;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF _order_type NOT IN ('dine_in', 'counter') THEN RAISE EXCEPTION 'Canal interno inválido'; END IF;
  IF jsonb_typeof(_lines) <> 'array' OR jsonb_array_length(_lines) < 1
    OR jsonb_array_length(_lines) > 50 THEN RAISE EXCEPTION 'Adicione ao menos um item'; END IF;
  IF _order_type = 'dine_in' THEN
    SELECT * INTO _table FROM public.dining_table
    WHERE id = _dining_table_id AND company_id = _company_id AND active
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
    _qty := coalesce((_line->>'qty')::integer, 0);
    IF _qty < 1 OR _qty > 50 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
    IF length(coalesce(_line->>'notes', '')) > 500 THEN
      RAISE EXCEPTION 'A observação de um item excede o tamanho permitido';
    END IF;
    SELECT * INTO _item FROM public.menu_item
    WHERE id = (_line->>'menu_item_id')::uuid AND company_id = _company_id
      AND available AND publication_status = 'published' AND price >= 0;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item indisponível'; END IF;

    WITH requested AS (
      SELECT (value->>'id')::uuid id, coalesce((value->>'qty')::integer, 0) qty
      FROM jsonb_array_elements(coalesce(_line->'options', '[]'::jsonb))
    ), matched AS (
      SELECT requested.id, requested.qty, option_value.name,
        option_value.price_delta, option_value.group_id, option_group.name group_name
      FROM requested
      JOIN public.menu_option_value option_value
        ON option_value.id = requested.id AND option_value.available
       AND requested.qty BETWEEN 1 AND option_value.max_qty
      JOIN public.menu_option_group option_group
        ON option_group.id = option_value.group_id
       AND option_group.company_id = _company_id AND option_group.active
      JOIN public.menu_item_option_group assignment
        ON assignment.option_group_id = option_group.id AND assignment.menu_item_id = _item.id
    ), selection_by_group AS (
      SELECT group_id, sum(qty)::integer selected FROM matched GROUP BY group_id
    ), assigned AS (
      SELECT option_group.id, option_group.min_choices, option_group.max_choices,
        coalesce(selection_by_group.selected, 0) selected
      FROM public.menu_item_option_group assignment
      JOIN public.menu_option_group option_group
        ON option_group.id = assignment.option_group_id AND option_group.active
      LEFT JOIN selection_by_group ON selection_by_group.group_id = option_group.id
      WHERE assignment.menu_item_id = _item.id
    )
    SELECT (SELECT count(*) FROM requested), (SELECT count(DISTINCT id) FROM requested),
      (SELECT count(*) FROM matched),
      (SELECT count(*) FROM assigned WHERE selected < min_choices OR selected > max_choices),
      coalesce((SELECT sum(price_delta * qty) FROM matched), 0),
      coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', id, 'kind', 'option', 'group_id', group_id, 'group_name', group_name,
        'name', name, 'price', price_delta, 'qty', qty, 'total', price_delta * qty
      ) ORDER BY group_name, name) FROM matched), '[]'::jsonb)
    INTO _requested_count, _distinct_count, _matched_count, _invalid_group_count,
      _options_total, _options;
    IF _requested_count <> _distinct_count OR _requested_count <> _matched_count THEN
      RAISE EXCEPTION 'Uma personalização do pedido é inválida';
    END IF;
    IF _invalid_group_count > 0 THEN RAISE EXCEPTION 'Escolha as opções obrigatórias do produto'; END IF;
    _subtotal := _subtotal + ((_item.price + _options_total) * _qty);
  END LOOP;

  INSERT INTO public."order" (
    id, company_id, customer_name, customer_phone, type, status, payment_method,
    payment_status, subtotal, delivery_fee, discount, total, notes, eta_minutes,
    source, dining_table_id, dining_session_id, guest_count, attendant_name, service_label
  ) VALUES (
    _order_id, _company_id,
    coalesce(nullif(trim(_customer_name), ''),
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
    _qty := (_line->>'qty')::integer;
    SELECT * INTO _item FROM public.menu_item
    WHERE id = (_line->>'menu_item_id')::uuid AND company_id = _company_id
      AND available AND publication_status = 'published';
    WITH requested AS (
      SELECT (value->>'id')::uuid id, coalesce((value->>'qty')::integer, 0) qty
      FROM jsonb_array_elements(coalesce(_line->'options', '[]'::jsonb))
    ), matched AS (
      SELECT requested.id, requested.qty, option_value.name,
        option_value.price_delta, option_value.group_id, option_group.name group_name
      FROM requested
      JOIN public.menu_option_value option_value
        ON option_value.id = requested.id AND option_value.available
      JOIN public.menu_option_group option_group
        ON option_group.id = option_value.group_id
       AND option_group.company_id = _company_id AND option_group.active
      JOIN public.menu_item_option_group assignment
        ON assignment.option_group_id = option_group.id AND assignment.menu_item_id = _item.id
    )
    SELECT coalesce(sum(price_delta * qty), 0),
      coalesce(jsonb_agg(jsonb_build_object(
        'id', id, 'kind', 'option', 'group_id', group_id, 'group_name', group_name,
        'name', name, 'price', price_delta, 'qty', qty, 'total', price_delta * qty
      ) ORDER BY group_name, name) FILTER (WHERE id IS NOT NULL), '[]'::jsonb)
    INTO _options_total, _options FROM matched;
    _unit_price := _item.price + _options_total;
    INSERT INTO public.order_item (order_id, menu_item_id, name, qty, unit_price, total, extras, notes)
    VALUES (
      _order_id, _item.id, _item.name, _qty, _unit_price, _unit_price * _qty,
      _options, nullif(trim(coalesce(_line->>'notes', '')), '')
    );
  END LOOP;
  RETURN _order_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_staff_order_v2(text, text, text, uuid, integer, text, text, text, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_staff_order_v2(text, text, text, uuid, integer, text, text, text, jsonb) TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_staff_order_v2(text, text, text, uuid, integer, text, text, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.save_menu_item_option_assignments_v1(_menu_item_id uuid, _group_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.menu_item
    WHERE id = _menu_item_id AND company_id = _company_id
  ) THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(coalesce(_group_ids, ARRAY[]::uuid[])) group_id
    LEFT JOIN public.menu_option_group option_group
      ON option_group.id = group_id AND option_group.company_id = _company_id
    WHERE option_group.id IS NULL
  ) THEN RAISE EXCEPTION 'Grupo de personalização inválido'; END IF;

  DELETE FROM public.menu_item_option_group WHERE menu_item_id = _menu_item_id;
  INSERT INTO public.menu_item_option_group (menu_item_id, option_group_id, sort_order)
  SELECT _menu_item_id, group_id, ordinality - 1
  FROM unnest(coalesce(_group_ids, ARRAY[]::uuid[])) WITH ORDINALITY AS chosen(group_id, ordinality)
  ON CONFLICT (menu_item_id, option_group_id) DO UPDATE
    SET sort_order = EXCLUDED.sort_order;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_menu_item_option_assignments_v1(uuid, uuid[]) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_menu_item_option_assignments_v1(uuid, uuid[]) TO authenticated;

GRANT EXECUTE ON FUNCTION public.save_menu_item_option_assignments_v1(uuid, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.save_menu_option_group_v1(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _values jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _company_id uuid := public.current_company_id();
  _saved_group_id uuid;
  _entry jsonb;
  _value_id uuid;
  _kept_ids uuid[] := ARRAY[]::uuid[];
  _position integer := 0;
  _price numeric;
  _cost numeric;
  _max_qty integer;
BEGIN
  IF auth.uid() IS NULL OR _company_id IS NULL THEN RAISE EXCEPTION 'Acesso negado'; END IF;
  IF length(trim(coalesce(_name, ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Informe um nome de grupo entre 2 e 80 caracteres';
  END IF;
  IF _min_choices < 0 OR _max_choices < 1 OR _max_choices > 30
    OR _min_choices > _max_choices THEN
    RAISE EXCEPTION 'Revise o mínimo e o máximo de escolhas';
  END IF;
  IF jsonb_typeof(_values) <> 'array' OR jsonb_array_length(_values) < 1
    OR jsonb_array_length(_values) > 50 THEN
    RAISE EXCEPTION 'Adicione entre 1 e 50 opções';
  END IF;

  IF _group_id IS NULL THEN
    INSERT INTO public.menu_option_group (
      company_id, name, description, min_choices, max_choices, active
    ) VALUES (
      _company_id, trim(_name), nullif(trim(coalesce(_description, '')), ''),
      _min_choices, _max_choices, coalesce(_active, true)
    ) RETURNING id INTO _saved_group_id;
  ELSE
    UPDATE public.menu_option_group SET
      name = trim(_name),
      description = nullif(trim(coalesce(_description, '')), ''),
      min_choices = _min_choices,
      max_choices = _max_choices,
      active = coalesce(_active, true)
    WHERE id = _group_id AND company_id = _company_id
    RETURNING id INTO _saved_group_id;
    IF _saved_group_id IS NULL THEN RAISE EXCEPTION 'Grupo não encontrado'; END IF;
  END IF;

  FOR _entry IN SELECT value FROM jsonb_array_elements(_values)
  LOOP
    IF length(trim(coalesce(_entry->>'name', ''))) NOT BETWEEN 1 AND 80 THEN
      RAISE EXCEPTION 'Informe o nome de todas as opções';
    END IF;
    _price := coalesce((_entry->>'price_delta')::numeric, 0);
    _cost := coalesce((_entry->>'cost_delta')::numeric, 0);
    _max_qty := coalesce((_entry->>'max_qty')::integer, 1);
    IF _price < 0 OR _cost < 0 OR _max_qty NOT BETWEEN 1 AND 20 THEN
      RAISE EXCEPTION 'Revise preço, custo e quantidade máxima das opções';
    END IF;
    _value_id := nullif(_entry->>'id', '')::uuid;
    IF _value_id IS NULL THEN
      INSERT INTO public.menu_option_value (
        group_id, name, price_delta, cost_delta, max_qty, sku, sort_order, available
      ) VALUES (
        _saved_group_id, trim(_entry->>'name'), _price, _cost, _max_qty,
        nullif(trim(coalesce(_entry->>'sku', '')), ''), _position,
        coalesce((_entry->>'available')::boolean, true)
      ) RETURNING id INTO _value_id;
    ELSE
      UPDATE public.menu_option_value SET
        name = trim(_entry->>'name'), price_delta = _price, cost_delta = _cost,
        max_qty = _max_qty, sku = nullif(trim(coalesce(_entry->>'sku', '')), ''),
        sort_order = _position, available = coalesce((_entry->>'available')::boolean, true)
      WHERE id = _value_id AND group_id = _saved_group_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Opção inválida para este grupo'; END IF;
    END IF;
    _kept_ids := array_append(_kept_ids, _value_id);
    _position := _position + 1;
  END LOOP;

  DELETE FROM public.menu_option_value
  WHERE group_id = _saved_group_id AND NOT (id = ANY(_kept_ids));
  RETURN _saved_group_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.save_menu_option_group_v1(uuid, text, text, integer, integer, boolean, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_menu_option_group_v1(uuid, text, text, integer, integer, boolean, jsonb) TO authenticated;

GRANT EXECUTE ON FUNCTION public.save_menu_option_group_v1(uuid, text, text, integer, integer, boolean, jsonb) TO service_role;

DROP TRIGGER IF EXISTS trg_menu_option_group_updated ON public.menu_option_group;
CREATE TRIGGER trg_menu_option_group_updated BEFORE UPDATE ON public.menu_option_group FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_menu_option_value_updated ON public.menu_option_value;
CREATE TRIGGER trg_menu_option_value_updated BEFORE UPDATE ON public.menu_option_value FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP POLICY IF EXISTS "tenant_assets_delete_own" ON storage.objects;
CREATE POLICY "tenant_assets_delete_own" ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = 'tenant-assets'::text) AND (is_super_admin() OR ((storage.foldername(name))[1] = (current_company_id())::text)));

DROP POLICY IF EXISTS "tenant_assets_insert_own" ON storage.objects;
CREATE POLICY "tenant_assets_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'tenant-assets'::text) AND (is_super_admin() OR ((storage.foldername(name))[1] = (current_company_id())::text)));

DROP POLICY IF EXISTS "tenant_assets_public_read" ON storage.objects;
CREATE POLICY "tenant_assets_public_read" ON storage.objects FOR SELECT TO public
  USING (bucket_id = 'tenant-assets'::text);

DROP POLICY IF EXISTS "tenant_assets_update_own" ON storage.objects;
CREATE POLICY "tenant_assets_update_own" ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'tenant-assets'::text) AND (is_super_admin() OR ((storage.foldername(name))[1] = (current_company_id())::text)));
