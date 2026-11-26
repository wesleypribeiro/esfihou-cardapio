-- Retrato do schema (copiado do Café da Ane, 24/11/2026), base do banco do Esfihou.
-- As migrações herdadas do FoodControl não rodam num banco vazio (ordem e sintaxe da reconstrução);
-- elas foram aplicadas com correções e este arquivo é o resultado. Use-o para recriar o banco.
--
-- PostgreSQL database dump
--

\restrict jtQgOrl32aQtJNNDJMBuDVhRfHnyWz4FuR9lDabr09usctGDJQacUpZczRLjfYn

-- Dumped from database version 17.12
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA public;


--
-- Name: SCHEMA public; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON SCHEMA public IS 'standard public schema';


--
-- Name: app_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.app_role AS ENUM (
    'super_admin',
    'admin',
    'garcom',
    'cozinha',
    'entregador',
    'caixa',
    'demo'
);


--
-- Name: company_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.company_status AS ENUM (
    'trial',
    'active',
    'inadimplente',
    'suspended',
    'inactive'
);


--
-- Name: order_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.order_status AS ENUM (
    'novo',
    'preparo',
    'pronto',
    'saiu',
    'entregue',
    'cancelado'
);


--
-- Name: plan_tier; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.plan_tier AS ENUM (
    'starter',
    'pro',
    'enterprise'
);


--
-- Name: adjust_inventory_v1(uuid, numeric, text, text, uuid, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.adjust_inventory_v1(_menu_item_id uuid, _new_quantity numeric, _reason text, _notes text DEFAULT NULL::text, _supplier_id uuid DEFAULT NULL::uuid, _unit_cost numeric DEFAULT NULL::numeric) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: apply_delivery_v27_pricing_v1(uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_delivery_v27_pricing_v1(_order_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _order public."order"%ROWTYPE; _item record; _line_discount numeric; _campaign record;
  _coupon public.coupon%ROWTYPE; _promotion_discount numeric := 0; _coupon_discount numeric := 0;
  _cashback numeric := 0; _old_total numeric; _new_subtotal numeric; _timezone text;
  _local_order_time timestamp;
BEGIN
  SELECT * INTO _order FROM public."order" WHERE id=_order_id FOR UPDATE;
  IF NOT FOUND OR _order.pricing_version >= 5 THEN RETURN _order_id; END IF;
  SELECT timezone INTO _timezone FROM public.company WHERE id=_order.company_id;
  _local_order_time := _order.created_at AT TIME ZONE coalesce(_timezone,'America/Sao_Paulo');
  _old_total := _order.total;
  FOR _item IN SELECT oi.id,oi.menu_item_id,oi.qty,oi.unit_price,mi.price,
      coalesce((SELECT sum((entry->>'total')::numeric) FROM jsonb_array_elements(oi.extras) entry WHERE entry->>'kind'='extra'),0) extra_total,
      coalesce((SELECT sum(CASE WHEN grouped.pricing_strategy='highest' THEN grouped.max_price ELSE grouped.sum_price END)
        FROM (SELECT mog.id,mog.pricing_strategy,sum((entry->>'total')::numeric) sum_price,
          max((entry->>'price')::numeric) max_price
          FROM jsonb_array_elements(oi.extras) entry
          JOIN public.menu_option_group mog ON mog.id=(entry->>'group_id')::uuid
          WHERE entry->>'kind'='option' GROUP BY mog.id,mog.pricing_strategy) grouped),0) option_total
    FROM public.order_item oi JOIN public.menu_item mi ON mi.id=oi.menu_item_id WHERE oi.order_id=_order_id
  LOOP
    SELECT * INTO _campaign FROM public.promotion_campaign campaign
    WHERE campaign.company_id=_order.company_id AND campaign.active
      AND campaign.promotion_type='scheduled_price' AND campaign.menu_item_id=_item.menu_item_id
      AND (campaign.starts_at IS NULL OR campaign.starts_at <= _order.created_at)
      AND (campaign.ends_at IS NULL OR campaign.ends_at >= _order.created_at)
      AND extract(dow from (_local_order_time - CASE
        WHEN campaign.daily_start > campaign.daily_end AND _local_order_time::time <= campaign.daily_end
        THEN interval '1 day' ELSE interval '0' END))::smallint=ANY(campaign.weekdays)
      AND (campaign.daily_start IS NULL OR campaign.daily_end IS NULL
        OR (campaign.daily_start < campaign.daily_end AND _local_order_time::time BETWEEN campaign.daily_start AND campaign.daily_end)
        OR (campaign.daily_start > campaign.daily_end AND (_local_order_time::time >= campaign.daily_start OR _local_order_time::time <= campaign.daily_end)))
    ORDER BY campaign.promotional_price LIMIT 1;
    UPDATE public.order_item SET
      unit_price=coalesce(_campaign.promotional_price,_item.price)+_item.extra_total+_item.option_total,
      total=(coalesce(_campaign.promotional_price,_item.price)+_item.extra_total+_item.option_total)*_item.qty
    WHERE id=_item.id;
  END LOOP;
  SELECT coalesce(sum(total),0) INTO _new_subtotal FROM public.order_item WHERE order_id=_order_id;
  FOR _campaign IN SELECT * FROM public.promotion_campaign campaign
    WHERE campaign.company_id=_order.company_id AND campaign.active
      AND campaign.promotion_type='buy_x_get_y'
      AND (campaign.starts_at IS NULL OR campaign.starts_at <= _order.created_at)
      AND (campaign.ends_at IS NULL OR campaign.ends_at >= _order.created_at)
      AND extract(dow from (_local_order_time - CASE
        WHEN campaign.daily_start > campaign.daily_end AND _local_order_time::time <= campaign.daily_end
        THEN interval '1 day' ELSE interval '0' END))::smallint=ANY(campaign.weekdays)
      AND (campaign.daily_start IS NULL OR campaign.daily_end IS NULL
        OR (campaign.daily_start < campaign.daily_end AND _local_order_time::time BETWEEN campaign.daily_start AND campaign.daily_end)
        OR (campaign.daily_start > campaign.daily_end AND (_local_order_time::time >= campaign.daily_start OR _local_order_time::time <= campaign.daily_end)))
  LOOP
    IF (SELECT coalesce(sum(qty),0) FROM public.order_item WHERE order_id=_order_id AND menu_item_id=_campaign.menu_item_id) >= _campaign.buy_quantity THEN
      SELECT least(coalesce(sum(qty),0),_campaign.reward_quantity)*coalesce(min(unit_price),0)
        INTO _line_discount FROM public.order_item WHERE order_id=_order_id AND menu_item_id=_campaign.reward_menu_item_id;
      _promotion_discount := _promotion_discount + coalesce(_line_discount,0);
    END IF;
  END LOOP;
  SELECT coalesce(max(round(_new_subtotal*campaign.cashback_percent/100,2)),0) INTO _cashback
  FROM public.promotion_campaign campaign
  WHERE campaign.company_id=_order.company_id AND campaign.active AND campaign.promotion_type='cashback'
    AND (campaign.starts_at IS NULL OR campaign.starts_at <= _order.created_at)
    AND (campaign.ends_at IS NULL OR campaign.ends_at >= _order.created_at)
    AND extract(dow from (_local_order_time - CASE
      WHEN campaign.daily_start > campaign.daily_end AND _local_order_time::time <= campaign.daily_end
      THEN interval '1 day' ELSE interval '0' END))::smallint=ANY(campaign.weekdays)
    AND (campaign.daily_start IS NULL OR campaign.daily_end IS NULL
      OR (campaign.daily_start < campaign.daily_end AND _local_order_time::time BETWEEN campaign.daily_start AND campaign.daily_end)
      OR (campaign.daily_start > campaign.daily_end AND (_local_order_time::time >= campaign.daily_start OR _local_order_time::time <= campaign.daily_end)));
  IF _order.coupon_code IS NOT NULL THEN
    SELECT * INTO _coupon FROM public.coupon
    WHERE company_id=_order.company_id AND upper(code)=upper(_order.coupon_code);
    IF FOUND THEN
      _coupon_discount := CASE WHEN _coupon.discount_type='percent'
        THEN round(_new_subtotal*least(_coupon.discount_value,100)/100,2)
        ELSE least(_coupon.discount_value,_new_subtotal) END;
    END IF;
  END IF;
  UPDATE public."order" SET subtotal=_new_subtotal,promotion_discount=_promotion_discount,
    discount=least(_new_subtotal+delivery_fee,_coupon_discount+_promotion_discount),
    total=greatest(0,_new_subtotal+delivery_fee-least(_new_subtotal+delivery_fee,_coupon_discount+_promotion_discount)),
    cashback_earned=_cashback,pricing_version=5 WHERE id=_order_id;
  UPDATE public.customer SET total_spent=greatest(0,total_spent+((SELECT total FROM public."order" WHERE id=_order_id)-_old_total))
    WHERE id=_order.customer_id;
  RETURN _order_id;
END $$;


--
-- Name: apply_order_inventory_delta_v1(uuid, uuid, numeric, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.apply_order_inventory_delta_v1(_company_id uuid, _menu_item_id uuid, _delta numeric, _reason text, _notes text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _item public.menu_item%ROWTYPE;
  _new_quantity numeric;
BEGIN
  IF _menu_item_id IS NULL OR coalesce(_delta, 0) = 0 THEN RETURN; END IF;

  SELECT * INTO _item
  FROM public.menu_item
  WHERE id = _menu_item_id AND company_id = _company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    -- A product deleted after the sale cannot block a legitimate cancellation.
    -- Missing products still abort new reservations so stock cannot be bypassed.
    IF _delta > 0 THEN RETURN; END IF;
    RAISE EXCEPTION 'Produto inválido para este pedido';
  END IF;
  IF NOT _item.track_stock THEN RETURN; END IF;

  _new_quantity := _item.stock_quantity + _delta;
  IF _new_quantity < 0 THEN
    RAISE EXCEPTION 'Estoque insuficiente para %', _item.name;
  END IF;

  UPDATE public.menu_item SET stock_quantity = _new_quantity WHERE id = _item.id;
  INSERT INTO public.inventory_movement (
    company_id, menu_item_id, movement_type, quantity,
    previous_quantity, new_quantity, unit_cost, reason, notes
  ) VALUES (
    _company_id, _item.id, CASE WHEN _delta > 0 THEN 'entry' ELSE 'exit' END, _delta,
    _item.stock_quantity, _new_quantity, _item.cost_price, _reason, _notes
  );
END;
$$;


--
-- Name: attach_internal_order_customer_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.attach_internal_order_customer_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _phone text := regexp_replace(coalesce(NEW.customer_phone, ''), '\D', '', 'g');
BEGIN
  IF NEW.customer_id IS NOT NULL OR _phone = '' THEN RETURN NEW; END IF;

  INSERT INTO public.customer (
    company_id, name, phone, address, total_orders, total_spent, last_order_at
  ) VALUES (
    NEW.company_id, NEW.customer_name, _phone, NEW.customer_address, 1, NEW.total, now()
  ) ON CONFLICT (company_id, phone) DO UPDATE SET
    name = EXCLUDED.name,
    address = coalesce(EXCLUDED.address, public.customer.address),
    total_orders = public.customer.total_orders + 1,
    total_spent = public.customer.total_spent + NEW.total,
    last_order_at = now()
  RETURNING id INTO NEW.customer_id;

  NEW.customer_phone := _phone;
  RETURN NEW;
END;
$$;


--
-- Name: bootstrap_super_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bootstrap_super_admin() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.email IS NULL OR btrim(NEW.email) = '' THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.app_config (singleton, super_admin_emails)
  VALUES (true, ARRAY[lower(btrim(NEW.email))])
  ON CONFLICT (singleton) DO UPDATE
  SET
    super_admin_emails = CASE
      WHEN cardinality(coalesce(public.app_config.super_admin_emails, '{}'::text[])) = 0
        THEN EXCLUDED.super_admin_emails
      ELSE public.app_config.super_admin_emails
    END,
    updated_at = CASE
      WHEN cardinality(coalesce(public.app_config.super_admin_emails, '{}'::text[])) = 0
        THEN now()
      ELSE public.app_config.updated_at
    END;

  RETURN NEW;
END;
$$;


--
-- Name: close_cash_session_v1(uuid, numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_cash_session_v1(_cash_session_id uuid, _counted_amount numeric, _notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: close_dining_session_v1(uuid, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.close_dining_session_v1(_session_id uuid, _payment_method text, _payment_notes text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: consume_public_rate_limit_v1(text, text, integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.consume_public_rate_limit_v1(_scope text, _key_hash text, _limit integer, _window_seconds integer) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  _hits integer;
BEGIN
  IF char_length(trim(coalesce(_scope, ''))) NOT BETWEEN 2 AND 80
    OR coalesce(_key_hash, '') !~ '^[0-9a-f]{64}$'
    OR _limit NOT BETWEEN 1 AND 10000
    OR _window_seconds NOT BETWEEN 1 AND 86400 THEN
    RETURN false;
  END IF;

  INSERT INTO public.public_api_rate_limit(scope,key_hash,window_started_at,hits)
  VALUES(trim(_scope),_key_hash,now(),1)
  ON CONFLICT(scope,key_hash) DO UPDATE SET
    window_started_at = CASE
      WHEN public.public_api_rate_limit.window_started_at <= now() - make_interval(secs => _window_seconds)
        THEN now()
      ELSE public.public_api_rate_limit.window_started_at
    END,
    hits = CASE
      WHEN public.public_api_rate_limit.window_started_at <= now() - make_interval(secs => _window_seconds)
        THEN 1
      ELSE public.public_api_rate_limit.hits + 1
    END
  RETURNING hits INTO _hits;

  RETURN _hits <= _limit;
END
$_$;


--
-- Name: create_own_company_v1(text, text, text, text, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_own_company_v1(_name text, _desired_slug text, _phone text DEFAULT NULL::text, _cnpj text DEFAULT NULL::text, _primary_color text DEFAULT '#EF4444'::text, _logo_url text DEFAULT NULL::text) RETURNS TABLE(id uuid, slug text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'auth'
    AS $_$
DECLARE
  _user auth.users%ROWTYPE;
  _base_slug text;
  _slug text;
  _suffix integer := 1;
  _company_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;
  IF EXISTS (SELECT 1 FROM public.company_user WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Sua conta já está vinculada a um restaurante';
  END IF;
  IF char_length(trim(coalesce(_name, ''))) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Informe um nome válido para o restaurante';
  END IF;

  _base_slug := lower(trim(coalesce(_desired_slug, '')));
  IF _base_slug !~ '^[a-z0-9][a-z0-9-]{1,79}$' THEN
    RAISE EXCEPTION 'O link do restaurante é inválido';
  END IF;
  IF _phone IS NOT NULL AND _phone !~ '^[0-9]{10,11}$' THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD';
  END IF;
  IF _cnpj IS NOT NULL AND _cnpj !~ '^[0-9]{14}$' THEN
    RAISE EXCEPTION 'Informe um CNPJ válido';
  END IF;
  IF coalesce(_primary_color, '') !~ '^#[0-9A-Fa-f]{6}$' THEN
    RAISE EXCEPTION 'Informe uma cor válida';
  END IF;
  IF _logo_url IS NOT NULL AND char_length(_logo_url) > 2048 THEN
    RAISE EXCEPTION 'A URL do logo é muito longa';
  END IF;

  SELECT * INTO _user FROM auth.users WHERE auth.users.id = auth.uid();
  IF NOT FOUND OR _user.email IS NULL THEN
    RAISE EXCEPTION 'Conta autenticada inválida';
  END IF;

  _slug := _base_slug;
  PERFORM pg_advisory_xact_lock(hashtext(_base_slug));
  WHILE EXISTS (SELECT 1 FROM public.company company WHERE company.slug = _slug) LOOP
    _slug := left(_base_slug, 74) || '-' || _suffix::text;
    _suffix := _suffix + 1;
    IF _suffix > 99999 THEN
      RAISE EXCEPTION 'Não foi possível gerar um link disponível';
    END IF;
  END LOOP;

  INSERT INTO public.company(name, slug, telefone, cnpj, cor_primaria, logo_url)
  VALUES (
    trim(_name), _slug, nullif(_phone, ''), nullif(_cnpj, ''),
    upper(_primary_color), nullif(trim(coalesce(_logo_url, '')), '')
  )
  RETURNING company.id INTO _company_id;

  INSERT INTO public.company_user(company_id, user_id, email, nome, role, ativo)
  VALUES (
    _company_id,
    auth.uid(),
    lower(_user.email),
    nullif(trim(coalesce(_user.raw_user_meta_data->>'full_name', '')), ''),
    'admin',
    true
  );

  RETURN QUERY SELECT _company_id, _slug;
END
$_$;


--
-- Name: create_public_order_v2(text, text, text, text, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_public_order_v2(_slug text, _customer_name text, _customer_phone text, _customer_address text, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  _company public.company%ROWTYPE;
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
  _discount numeric := 0;
  _total numeric;
  _phone text := regexp_replace(coalesce(_customer_phone, ''), '\D', '', 'g');
  _coupon public.coupon%ROWTYPE;
BEGIN
  SELECT * INTO _company
  FROM public.company
  WHERE slug = lower(trim(_slug)) AND status IN ('trial', 'active');
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante indisponível'; END IF;

  IF _client_token IS NULL THEN
    RAISE EXCEPTION 'Identificador do pedido inválido';
  END IF;
  SELECT id INTO _existing_order_id
  FROM public."order"
  WHERE company_id = _company.id AND client_token = _client_token;
  IF FOUND THEN RETURN _existing_order_id; END IF;

  IF length(trim(coalesce(_slug, ''))) < 1 OR length(trim(_slug)) > 120 THEN
    RAISE EXCEPTION 'Restaurante inválido';
  END IF;
  IF length(trim(coalesce(_customer_name, ''))) < 2 OR length(trim(_customer_name)) > 120 THEN
    RAISE EXCEPTION 'Informe seu nome';
  END IF;
  IF length(_phone) < 10 OR length(_phone) > 15 THEN
    RAISE EXCEPTION 'Informe um telefone válido';
  END IF;
  IF _order_type NOT IN ('delivery', 'pickup') THEN
    RAISE EXCEPTION 'Tipo de pedido inválido';
  END IF;
  IF _order_type = 'delivery' AND length(trim(coalesce(_customer_address, ''))) < 5 THEN
    RAISE EXCEPTION 'Informe o endereço de entrega';
  END IF;
  IF length(coalesce(_customer_address, '')) > 500 OR length(coalesce(_notes, '')) > 800 THEN
    RAISE EXCEPTION 'Os dados do pedido excedem o tamanho permitido';
  END IF;
  IF length(coalesce(_coupon_code, '')) > 40 THEN
    RAISE EXCEPTION 'Cupom inválido';
  END IF;
  IF _payment_method NOT IN ('cash_on_delivery', 'card_on_delivery') THEN
    RAISE EXCEPTION 'Escolha dinheiro ou cartão na entrega';
  END IF;
  IF _scheduled_for IS NOT NULL AND
    (_scheduled_for < now() + interval '30 minutes' OR _scheduled_for > now() + interval '7 days') THEN
    RAISE EXCEPTION 'Agende entre 30 minutos e 7 dias a partir de agora';
  END IF;
  IF NOT public.restaurant_open_at(
    _company.business_hours,
    coalesce(_scheduled_for, now()),
    _company.timezone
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
      AND company_id = _company.id
      AND available = true
      AND price >= 0
      AND (
        category_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.menu_category AS category
          WHERE category.id = menu_item.category_id
            AND category.company_id = menu_item.company_id
            AND category.active = true
        )
      );
    IF NOT FOUND THEN RAISE EXCEPTION 'Um item do carrinho não está mais disponível'; END IF;

    WITH requested AS (
      SELECT (value->>'id')::uuid AS id, coalesce((value->>'qty')::int, 0) AS qty
      FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
    ), matched AS (
      SELECT requested.id, requested.qty, extra.name, extra.price
      FROM requested
      JOIN public.menu_item_extra AS extra
        ON extra.id = requested.id
       AND extra.menu_item_id = _item.id
       AND extra.price >= 0
       AND requested.qty BETWEEN 1 AND extra.max_qty
    )
    SELECT
      (SELECT count(*) FROM requested),
      (SELECT count(DISTINCT id) FROM requested),
      count(*),
      coalesce(sum(price * qty), 0),
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', id,
            'name', name,
            'price', price,
            'qty', qty,
            'total', price * qty
          ) ORDER BY name
        ) FILTER (WHERE id IS NOT NULL),
        '[]'::jsonb
      )
    INTO
      _requested_extra_count,
      _distinct_extra_count,
      _matched_extra_count,
      _extras_total,
      _extras
    FROM matched;

    IF _requested_extra_count <> _distinct_extra_count OR
       _requested_extra_count <> _matched_extra_count THEN
      RAISE EXCEPTION 'Um adicional do carrinho é inválido';
    END IF;

    _unit_price := _item.price + _extras_total;
    _subtotal := _subtotal + (_unit_price * _qty);
  END LOOP;

  IF _subtotal < greatest(_company.min_order, 0) THEN
    RAISE EXCEPTION 'O pedido mínimo é R$ %', to_char(greatest(_company.min_order, 0), 'FM999990D00');
  END IF;
  _delivery_fee := CASE WHEN _order_type = 'delivery' THEN greatest(_company.delivery_fee, 0) ELSE 0 END;

  IF nullif(trim(coalesce(_coupon_code, '')), '') IS NOT NULL THEN
    SELECT * INTO _coupon
    FROM public.coupon
    WHERE company_id = _company.id
      AND lower(code) = lower(trim(_coupon_code))
      AND active = true
      AND (starts_at IS NULL OR starts_at <= now())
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

  -- This block is a subtransaction. If two retries race with the same token,
  -- every customer/coupon side effect from the losing request is rolled back.
  BEGIN
    INSERT INTO public.customer (
      company_id, name, phone, address, total_orders, total_spent, last_order_at
    ) VALUES (
      _company.id, trim(_customer_name), _phone,
      jsonb_build_object('line', nullif(trim(coalesce(_customer_address, '')), '')),
      1, _total, now()
    )
    ON CONFLICT (company_id, phone) DO UPDATE SET
      name = EXCLUDED.name,
      address = EXCLUDED.address,
      total_orders = public.customer.total_orders + 1,
      total_spent = public.customer.total_spent + _total,
      last_order_at = now()
    RETURNING id INTO _customer_id;

    INSERT INTO public."order" (
      id, company_id, customer_id, customer_name, customer_phone, customer_address,
      type, status, payment_method, payment_status, subtotal, delivery_fee, discount,
      total, notes, eta_minutes, source, scheduled_for, payment_change_for, coupon_code,
      client_token
    ) VALUES (
      _order_id, _company.id, _customer_id, trim(_customer_name), _phone,
      jsonb_build_object('line', nullif(trim(coalesce(_customer_address, '')), '')),
      _order_type, 'novo', _payment_method, 'pendente', _subtotal, _delivery_fee, _discount,
      _total, nullif(trim(coalesce(_notes, '')), ''),
      CASE WHEN _scheduled_for IS NULL THEN 45 ELSE NULL END,
      'cardapio', _scheduled_for, _payment_change_for,
      CASE WHEN _coupon.id IS NULL THEN NULL ELSE upper(_coupon.code) END,
      _client_token
    );

    FOR _line IN SELECT value FROM jsonb_array_elements(_lines)
    LOOP
      _qty := (_line->>'qty')::int;
      SELECT * INTO _item
      FROM public.menu_item
      WHERE id = (_line->>'menu_item_id')::uuid
        AND company_id = _company.id
        AND available = true
        AND price >= 0
        AND (
          category_id IS NULL
          OR EXISTS (
            SELECT 1 FROM public.menu_category AS category
            WHERE category.id = menu_item.category_id
              AND category.company_id = menu_item.company_id
              AND category.active = true
          )
        );
      IF NOT FOUND THEN RAISE EXCEPTION 'Um item do carrinho não está mais disponível'; END IF;

      WITH requested AS (
        SELECT (value->>'id')::uuid AS id, coalesce((value->>'qty')::int, 0) AS qty
        FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
      ), matched AS (
        SELECT requested.id, requested.qty, extra.name, extra.price
        FROM requested
        JOIN public.menu_item_extra AS extra
          ON extra.id = requested.id
         AND extra.menu_item_id = _item.id
         AND extra.price >= 0
         AND requested.qty BETWEEN 1 AND extra.max_qty
      )
      SELECT
        count(*),
        coalesce(sum(price * qty), 0),
        coalesce(
          jsonb_agg(
            jsonb_build_object(
              'id', id,
              'name', name,
              'price', price,
              'qty', qty,
              'total', price * qty
            ) ORDER BY name
          ) FILTER (WHERE id IS NOT NULL),
          '[]'::jsonb
        )
      INTO _matched_extra_count, _extras_total, _extras
      FROM matched;
      IF _matched_extra_count <> (
        SELECT count(*)
        FROM jsonb_array_elements(coalesce(_line->'extras', '[]'::jsonb))
      ) THEN
        RAISE EXCEPTION 'Um adicional do carrinho não está mais disponível';
      END IF;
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
    SELECT id INTO _existing_order_id
    FROM public."order"
    WHERE company_id = _company.id AND client_token = _client_token;
    IF FOUND THEN RETURN _existing_order_id; END IF;
    RAISE;
  END;

  RETURN _order_id;
END;
$_$;


--
-- Name: create_public_order_v3(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_public_order_v3(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
$_$;


--
-- Name: create_public_order_v4(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_public_order_v4(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
$_$;


--
-- Name: create_public_order_v5(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb, text, numeric, numeric, numeric, boolean, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_public_order_v5(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
DECLARE
  _order_id uuid; _order public."order"%ROWTYPE; _company public.company%ROWTYPE;
  _zone public.delivery_zone%ROWTYPE; _coupon public.coupon%ROWTYPE;
  _effective_min_order numeric; _wallet_balance numeric := 0; _cashback_redemption numeric := 0;
BEGIN
  IF _source NOT IN ('cardapio','whatsapp') THEN RAISE EXCEPTION 'Origem do pedido inválida'; END IF;
  IF (_delivery_latitude IS NULL) <> (_delivery_longitude IS NULL) THEN
    RAISE EXCEPTION 'Localização de entrega inválida';
  END IF;
  _order_id := public.create_public_order_v4(
    _slug,_customer_name,_customer_phone,_customer_address,_delivery_zone_id,_order_type,
    _payment_method,_payment_change_for,_scheduled_for,_notes,_coupon_code,_client_token,_lines
  );
  PERFORM public.apply_delivery_v27_pricing_v1(_order_id);
  SELECT * INTO _order FROM public."order" WHERE id=_order_id FOR UPDATE;
  SELECT * INTO _company FROM public.company WHERE id=_order.company_id;
  IF _order.delivery_zone_id IS NOT NULL THEN
    SELECT * INTO _zone FROM public.delivery_zone
    WHERE id=_order.delivery_zone_id AND company_id=_order.company_id;
  END IF;
  _effective_min_order := greatest(coalesce(_zone.min_order,_company.min_order),0);
  IF _order.subtotal < _effective_min_order THEN
    RAISE EXCEPTION 'O pedido mínimo é R$ %',to_char(_effective_min_order,'FM999990D00');
  END IF;
  IF _order.coupon_code IS NOT NULL THEN
    SELECT * INTO _coupon FROM public.coupon
    WHERE company_id=_order.company_id AND upper(code)=upper(_order.coupon_code);
    IF FOUND AND _order.subtotal < _coupon.min_order THEN
      RAISE EXCEPTION 'Este cupom exige pedido mínimo de R$ %',to_char(_coupon.min_order,'FM999990D00');
    END IF;
  END IF;
  IF coalesce(_use_cashback,false) AND _order.customer_id IS NOT NULL
    AND _order.cashback_redeemed=0 THEN
    PERFORM 1 FROM public.customer WHERE id=_order.customer_id FOR UPDATE;
    SELECT greatest(coalesce(sum(amount),0),0) INTO _wallet_balance
    FROM public.customer_wallet_ledger
    WHERE company_id=_order.company_id AND customer_id=_order.customer_id;
    _cashback_redemption := least(_wallet_balance,_order.total);
    IF _cashback_redemption > 0 THEN
      UPDATE public."order" SET
        discount=discount+_cashback_redemption,total=total-_cashback_redemption,
        cashback_redeemed=_cashback_redemption
      WHERE id=_order_id;
      INSERT INTO public.customer_wallet_ledger(
        company_id,customer_id,order_id,amount,entry_type,description
      ) VALUES(
        _order.company_id,_order.customer_id,_order_id,-_cashback_redemption,
        'cashback_redeemed','Cashback usado no pedido'
      ) ON CONFLICT(order_id,entry_type) DO NOTHING;
      UPDATE public.customer SET total_spent=greatest(0,total_spent-_cashback_redemption)
      WHERE id=_order.customer_id;
      SELECT * INTO _order FROM public."order" WHERE id=_order_id;
    END IF;
  END IF;
  IF _order.payment_method='cash_on_delivery' AND _order.payment_change_for IS NOT NULL
    AND _order.payment_change_for < _order.total THEN
    RAISE EXCEPTION 'O valor para troco deve ser igual ou maior que o total';
  END IF;
  UPDATE public."order" SET source=_source,
    delivery_latitude=CASE WHEN type='delivery' THEN _delivery_latitude ELSE NULL END,
    delivery_longitude=CASE WHEN type='delivery' THEN _delivery_longitude ELSE NULL END,
    delivery_distance_km=CASE WHEN type='delivery' THEN _delivery_distance_km ELSE NULL END,
    whatsapp_opt_in=coalesce(_whatsapp_opt_in,false),
    whatsapp_opt_in_at=CASE WHEN coalesce(_whatsapp_opt_in,false) THEN coalesce(whatsapp_opt_in_at,now()) ELSE NULL END
  WHERE id=_order_id;
  UPDATE public.abandoned_cart SET status='converted',converted_order_id=_order_id
  WHERE company_id=_order.company_id AND client_token=_client_token AND status IN ('active','recovered');
  IF coalesce(_whatsapp_opt_in,false) THEN
    INSERT INTO public.whatsapp_contact_state(
      company_id,phone_number,contact_name,opted_out,transactional_opt_in,conversation_status
    ) VALUES(
      _order.company_id,_order.customer_phone,_order.customer_name,false,true,'open'
    ) ON CONFLICT(company_id,phone_number) DO UPDATE SET
      contact_name=excluded.contact_name,opted_out=false,transactional_opt_in=true,
      conversation_status='open';
  END IF;
  RETURN _order_id;
END $_$;


--
-- Name: create_public_order_v6(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb, text, numeric, numeric, numeric, boolean, boolean); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_public_order_v6(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _order_id uuid;
  _company public.company%ROWTYPE;
  _order_count integer;
  _month_start timestamp;
  _month_end timestamp;
BEGIN
  _order_id := public.create_public_order_v5(
    _slug,_customer_name,_customer_phone,_customer_address,_delivery_zone_id,_order_type,
    _payment_method,_payment_change_for,_scheduled_for,_notes,_coupon_code,_client_token,_lines,
    _source,_delivery_latitude,_delivery_longitude,_delivery_distance_km,
    _whatsapp_opt_in,_use_cashback
  );

  SELECT company.* INTO _company
  FROM public."order" order_row
  JOIN public.company company ON company.id = order_row.company_id
  WHERE order_row.id = _order_id
  FOR UPDATE OF company;

  IF NOT _company.orders_unlimited AND NOT _company.overage_allowed THEN
    _month_start := date_trunc('month', now() AT TIME ZONE _company.timezone);
    _month_end := _month_start + interval '1 month';
    SELECT count(*)::integer INTO _order_count
    FROM public."order" order_row
    WHERE order_row.company_id = _company.id
      AND order_row.status <> 'cancelado'
      AND (order_row.created_at AT TIME ZONE _company.timezone) >= _month_start
      AND (order_row.created_at AT TIME ZONE _company.timezone) < _month_end;
    IF _order_count > _company.monthly_order_limit THEN
      RAISE EXCEPTION 'Limite mensal de pedidos atingido';
    END IF;
  END IF;

  RETURN _order_id;
END
$$;


--
-- Name: create_public_table_order_v1(text, uuid, text, text, text, text, uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_public_table_order_v1(_slug text, _qr_token uuid, _customer_name text, _customer_phone text, _payment_method text, _notes text, _client_token uuid, _lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _company public.company%ROWTYPE;
  _table public.dining_table%ROWTYPE;
  _order_id uuid;
BEGIN
  SELECT * INTO _company FROM public.company WHERE slug = _slug;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante não encontrado'; END IF;

  SELECT * INTO _table
  FROM public.dining_table
  WHERE qr_token = _qr_token AND company_id = _company.id AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Mesa inválida'; END IF;

  _order_id := public.create_public_order_v6(
    _slug, _customer_name, _customer_phone, NULL, NULL, 'pickup',
    _payment_method, NULL, NULL, _notes, NULL, _client_token, _lines,
    'cardapio', NULL, NULL, NULL, false, false
  );

  UPDATE public."order"
  SET type = 'dine_in',
      source = 'salao',
      dining_table_id = _table.id,
      service_label = _table.name,
      delivery_fee = 0
  WHERE id = _order_id AND company_id = _company.id;

  RETURN _order_id;
END;
$$;


--
-- Name: create_staff_order_v1(text, text, text, uuid, integer, text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_staff_order_v1(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: create_staff_order_v2(text, text, text, uuid, integer, text, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.create_staff_order_v2(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: credit_order_cashback_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.credit_order_cashback_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status='entregue' AND OLD.status IS DISTINCT FROM 'entregue'
    AND NEW.cashback_earned > 0 AND NEW.customer_id IS NOT NULL THEN
    INSERT INTO public.customer_wallet_ledger(company_id,customer_id,order_id,amount,entry_type,description)
    VALUES(NEW.company_id,NEW.customer_id,NEW.id,NEW.cashback_earned,'cashback_earned','Cashback do pedido entregue')
    ON CONFLICT(order_id,entry_type) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;


--
-- Name: current_company_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_company_id() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT company_id FROM public.company_user WHERE user_id = auth.uid() AND ativo ORDER BY created_at LIMIT 1
$$;


--
-- Name: current_company_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_company_role() RETURNS public.app_role
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT role
  FROM public.company_user
  WHERE user_id = auth.uid() AND ativo
  ORDER BY created_at
  LIMIT 1
$$;


--
-- Name: delivery_distance_km_v1(numeric, numeric, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric) RETURNS numeric
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT round((6371 * 2 * asin(sqrt(
    power(sin(radians((_lat2 - _lat1)::double precision) / 2), 2) +
    cos(radians(_lat1::double precision)) * cos(radians(_lat2::double precision)) *
    power(sin(radians((_lng2 - _lng1)::double precision) / 2), 2)
  )))::numeric, 2)
$$;


--
-- Name: get_public_table_v1(text, uuid); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.get_public_table_v1(_slug text, _qr_token uuid) RETURNS TABLE(name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT t.name
  FROM public.dining_table t
  JOIN public.company c ON c.id = t.company_id
  WHERE c.slug = _slug AND t.qr_token = _qr_token AND t.active;
$$;


--
-- Name: handle_new_user(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.handle_new_user() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data->>'full_name')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END; $$;


--
-- Name: has_role(uuid, public.app_role); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;


--
-- Name: is_super_admin(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.is_super_admin() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.app_config c, auth.users u
    WHERE u.id = auth.uid() AND lower(u.email) = ANY(SELECT lower(unnest(c.super_admin_emails)))
  )
$$;


--
-- Name: open_cash_session_v1(numeric, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.open_cash_session_v1(_opening_amount numeric, _notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: protect_last_company_admin_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.protect_last_company_admin_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  -- Let a deliberate company deletion cascade without orphaning the operation.
  IF TG_OP = 'DELETE'
    AND NOT EXISTS (SELECT 1 FROM public.company WHERE id = OLD.company_id) THEN
    RETURN OLD;
  END IF;
  IF OLD.role = 'admin' AND OLD.ativo
    AND (TG_OP = 'DELETE' OR NEW.role <> 'admin' OR NOT NEW.ativo) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.company_user other
      WHERE other.company_id = OLD.company_id
        AND other.id <> OLD.id
        AND other.role = 'admin'
        AND other.ativo
    ) THEN
      RAISE EXCEPTION 'O restaurante precisa manter ao menos um administrador ativo';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END
$$;


--
-- Name: quote_delivery_radius_v1(text, numeric, numeric); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.quote_delivery_radius_v1(_slug text, _latitude numeric, _longitude numeric) RETURNS TABLE(zone_id uuid, zone_name text, delivery_fee numeric, min_order numeric, eta_minutes integer, distance_km numeric)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT zone.id, zone.name, coalesce(zone.delivery_fee, company.delivery_fee),
    coalesce(zone.min_order, company.min_order), zone.eta_minutes,
    public.delivery_distance_km_v1(zone.center_latitude, zone.center_longitude, _latitude, _longitude)
  FROM public.company company
  JOIN public.delivery_zone zone ON zone.company_id = company.id
  WHERE company.slug = lower(trim(_slug)) AND company.status IN ('trial','active')
    AND zone.active AND zone.zone_type = 'radius'
    AND _latitude BETWEEN -90 AND 90 AND _longitude BETWEEN -180 AND 180
    AND public.delivery_distance_km_v1(
      zone.center_latitude, zone.center_longitude, _latitude, _longitude
    ) <= zone.radius_km
  ORDER BY zone.radius_km, zone.sort_order, zone.name
  LIMIT 1
$$;


--
-- Name: register_cash_movement_v1(uuid, text, text, numeric, text, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.register_cash_movement_v1(_cash_session_id uuid, _movement_type text, _direction text, _amount numeric, _description text, _payment_method text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: replace_unmapped_ifood_order_items_v1(uuid, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.replace_unmapped_ifood_order_items_v1(_order_id uuid, _items jsonb) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _company_id uuid;
  _source text;
  _item jsonb;
BEGIN
  SELECT company_id, source INTO _company_id, _source
  FROM public."order" WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND OR _source <> 'ifood' THEN
    RAISE EXCEPTION 'Pedido iFood não encontrado';
  END IF;
  IF auth.role() <> 'service_role'
     AND _company_id <> public.current_company_id()
     AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso negado';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_item
    WHERE order_id = _order_id AND menu_item_id IS NOT NULL
  ) THEN
    RETURN false;
  END IF;

  DELETE FROM public.order_item WHERE order_id = _order_id;
  FOR _item IN SELECT value FROM jsonb_array_elements(coalesce(_items, '[]'::jsonb)) LOOP
    INSERT INTO public.order_item (
      order_id, menu_item_id, name, qty, unit_price, total, extras, notes
    ) VALUES (
      _order_id,
      NULL,
      left(coalesce(nullif(trim(_item->>'name'), ''), 'Item iFood'), 160),
      greatest(1, least(50, coalesce((_item->>'qty')::numeric, 1))),
      greatest(0, coalesce((_item->>'unitPrice')::numeric, 0)),
      greatest(0, coalesce((_item->>'total')::numeric, 0)),
      coalesce(_item->'extras', '[]'::jsonb),
      nullif(left(trim(coalesce(_item->>'notes', '')), 500), '')
    );
  END LOOP;
  RETURN true;
END $$;


--
-- Name: reserve_order_item_inventory_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.reserve_order_item_inventory_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _item public.menu_item%ROWTYPE;
  _company_id uuid;
  _component jsonb;
BEGIN
  IF NEW.menu_item_id IS NULL OR coalesce(NEW.qty, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT company_id INTO _company_id
  FROM public."order"
  WHERE id = NEW.order_id;

  SELECT * INTO _item
  FROM public.menu_item
  WHERE id = NEW.menu_item_id AND company_id = _company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto inválido para este pedido'; END IF;

  IF _item.is_combo THEN
    FOR _component IN SELECT value FROM jsonb_array_elements(_item.combo_components)
    LOOP
      PERFORM public.apply_order_inventory_delta_v1(
        _company_id, (_component->>'id')::uuid, -NEW.qty,
        'Venda do pedido #' || upper(left(NEW.order_id::text, 8)),
        'Baixa automática do combo ' || _item.name || '.'
      );
    END LOOP;
  ELSE
    PERFORM public.apply_order_inventory_delta_v1(
      _company_id, _item.id, -NEW.qty,
      'Venda do pedido #' || upper(left(NEW.order_id::text, 8)),
      'Baixa automática ao confirmar o pedido.'
    );
  END IF;

  UPDATE public."order"
  SET inventory_reserved_at = coalesce(inventory_reserved_at, now())
  WHERE id = NEW.order_id;

  RETURN NEW;
END;
$$;


--
-- Name: restaurant_open_at(jsonb, timestamp with time zone, text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.restaurant_open_at(_hours jsonb, _moment timestamp with time zone, _timezone text) RETURNS boolean
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public'
    AS $_$
DECLARE
  _keys text[] := ARRAY['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  _local timestamp;
  _current_day int;
  _current_minute int;
  _offset int;
  _source_day int;
  _period text;
  _opens int;
  _closes int;
  _start_hour int;
  _start_minute int;
  _end_hour int;
  _end_minute int;
BEGIN
  IF _hours IS NULL OR _hours = '{}'::jsonb THEN RETURN true; END IF;
  _local := _moment AT TIME ZONE coalesce(nullif(_timezone, ''), 'America/Sao_Paulo');
  _current_day := extract(dow FROM _local)::int;
  _current_minute := extract(hour FROM _local)::int * 60 + extract(minute FROM _local)::int;

  FOR _offset IN 0..1 LOOP
    _source_day := (_current_day + 7 - _offset) % 7;
    _period := trim(coalesce(_hours->>_keys[_source_day + 1], ''));
    IF _period !~ '^\d{2}:\d{2}-\d{2}:\d{2}$' THEN CONTINUE; END IF;

    _start_hour := split_part(split_part(_period, '-', 1), ':', 1)::int;
    _start_minute := split_part(split_part(_period, '-', 1), ':', 2)::int;
    _end_hour := split_part(split_part(_period, '-', 2), ':', 1)::int;
    _end_minute := split_part(split_part(_period, '-', 2), ':', 2)::int;
    IF _start_hour > 23 OR _end_hour > 23 OR _start_minute > 59 OR _end_minute > 59 THEN
      CONTINUE;
    END IF;
    _opens := _start_hour * 60 + _start_minute;
    _closes := _end_hour * 60 + _end_minute;

    IF _offset = 0 AND (
      (_closes >= _opens AND _current_minute BETWEEN _opens AND _closes)
      OR (_closes < _opens AND _current_minute >= _opens)
    ) THEN RETURN true; END IF;
    IF _offset = 1 AND _closes < _opens AND _current_minute <= _closes THEN
      RETURN true;
    END IF;
  END LOOP;
  RETURN false;
EXCEPTION WHEN invalid_parameter_value THEN
  RETURN false;
END;
$_$;


--
-- Name: restore_cancelled_order_inventory_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.restore_cancelled_order_inventory_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _line record;
  _component jsonb;
BEGIN
  IF NEW.status <> 'cancelado' OR OLD.status = 'cancelado'
    OR OLD.inventory_reserved_at IS NULL THEN
    RETURN NEW;
  END IF;

  FOR _line IN
    SELECT oi.menu_item_id, oi.qty, mi.name, mi.is_combo, mi.combo_components
    FROM public.order_item oi
    JOIN public.menu_item mi ON mi.id = oi.menu_item_id
    WHERE oi.order_id = NEW.id
  LOOP
    IF _line.is_combo THEN
      FOR _component IN SELECT value FROM jsonb_array_elements(_line.combo_components)
      LOOP
        PERFORM public.apply_order_inventory_delta_v1(
          NEW.company_id, (_component->>'id')::uuid, _line.qty,
          'Cancelamento do pedido #' || upper(left(NEW.id::text, 8)),
          'Reposição automática do combo ' || _line.name || '.'
        );
      END LOOP;
    ELSE
      PERFORM public.apply_order_inventory_delta_v1(
        NEW.company_id, _line.menu_item_id, _line.qty,
        'Cancelamento do pedido #' || upper(left(NEW.id::text, 8)),
        'Reposição automática após cancelamento.'
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;


--
-- Name: rollback_cancelled_order_customer_metrics_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.rollback_cancelled_order_customer_metrics_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.status <> 'cancelado' OR OLD.status = 'cancelado' OR NEW.customer_id IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.customer AS customer
  SET
    total_orders = greatest(0, customer.total_orders - 1),
    total_spent = greatest(0, customer.total_spent - OLD.total),
    last_order_at = (
      SELECT max(existing_order.created_at)
      FROM public."order" AS existing_order
      WHERE existing_order.customer_id = NEW.customer_id
        AND existing_order.id <> NEW.id
        AND existing_order.status <> 'cancelado'
    )
  WHERE customer.id = NEW.customer_id
    AND customer.company_id = NEW.company_id;

  RETURN NEW;
END;
$$;


--
-- Name: sales_intelligence_v1(date, date); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sales_intelligence_v1(_date_from date, _date_to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _company_id uuid := public.current_company_id();
  _timezone text;
  _days integer;
  _from_ts timestamptz;
  _to_ts timestamptz;
  _previous_from_ts timestamptz;
  _previous_to_ts timestamptz;
  _result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória';
  END IF;

  IF _company_id IS NULL THEN
    RAISE EXCEPTION 'Restaurante não encontrado para o usuário atual';
  END IF;

  IF _date_from IS NULL OR _date_to IS NULL OR _date_from > _date_to THEN
    RAISE EXCEPTION 'Período inválido';
  END IF;

  _days := (_date_to - _date_from) + 1;
  IF _days > 366 THEN
    RAISE EXCEPTION 'O período máximo é de 366 dias';
  END IF;

  SELECT coalesce(c.timezone, 'America/Sao_Paulo')
    INTO _timezone
  FROM public.company c
  WHERE c.id = _company_id;

  _from_ts := _date_from::timestamp AT TIME ZONE _timezone;
  _to_ts := (_date_to + 1)::timestamp AT TIME ZONE _timezone;
  _previous_to_ts := _from_ts;
  _previous_from_ts := _from_ts - make_interval(days => _days);

  WITH
  current_orders AS MATERIALIZED (
    SELECT o.*
    FROM public."order" o
    WHERE o.company_id = _company_id
      AND o.created_at >= _from_ts
      AND o.created_at < _to_ts
  ),
  valid_orders AS MATERIALIZED (
    SELECT * FROM current_orders WHERE status <> 'cancelado'
  ),
  previous_orders AS MATERIALIZED (
    SELECT o.*
    FROM public."order" o
    WHERE o.company_id = _company_id
      AND o.created_at >= _previous_from_ts
      AND o.created_at < _previous_to_ts
      AND o.status <> 'cancelado'
  ),
  current_item_rows AS MATERIALIZED (
    SELECT
      oi.menu_item_id,
      coalesce(mi.name, oi.name) AS name,
      oi.qty::numeric AS qty,
      oi.total::numeric AS revenue,
      (oi.qty * coalesce(mi.cost_price, 0))::numeric AS estimated_cost,
      coalesce(mi.price, oi.unit_price)::numeric AS current_price,
      coalesce(mi.cost_price, 0)::numeric AS unit_cost,
      coalesce(mi.track_stock, false) AS track_stock,
      coalesce(mi.stock_quantity, 0)::numeric AS stock_quantity,
      coalesce(mi.low_stock_threshold, 0)::numeric AS low_stock_threshold
    FROM valid_orders o
    JOIN public.order_item oi ON oi.order_id = o.id
    LEFT JOIN public.menu_item mi
      ON mi.id = oi.menu_item_id AND mi.company_id = _company_id
  ),
  cost_summary AS (
    SELECT coalesce(sum(estimated_cost), 0)::numeric AS estimated_cost
    FROM current_item_rows
  ),
  summary AS (
    SELECT
      coalesce(sum(total), 0)::numeric AS revenue,
      coalesce(sum(subtotal + delivery_fee), 0)::numeric AS gross_revenue,
      count(*)::integer AS orders,
      coalesce(avg(total), 0)::numeric AS average_ticket,
      coalesce(sum(discount), 0)::numeric AS discounts,
      coalesce(sum(delivery_fee), 0)::numeric AS delivery_fees
    FROM valid_orders
  ),
  cancellations AS (
    SELECT count(*)::integer AS cancellations
    FROM current_orders
    WHERE status = 'cancelado'
  ),
  previous_summary AS (
    SELECT
      coalesce(sum(total), 0)::numeric AS revenue,
      count(*)::integer AS orders,
      coalesce(avg(total), 0)::numeric AS average_ticket
    FROM previous_orders
  ),
  current_customers AS MATERIALIZED (
    SELECT
      coalesce(customer_id::text, nullif(regexp_replace(customer_phone, '[^0-9]', '', 'g'), '')) AS customer_key,
      max(customer_name) AS name,
      max(customer_phone) AS phone,
      count(*)::integer AS orders,
      sum(total)::numeric AS revenue,
      max(created_at) AS last_order_at
    FROM valid_orders
    WHERE customer_id IS NOT NULL OR nullif(regexp_replace(customer_phone, '[^0-9]', '', 'g'), '') IS NOT NULL
    GROUP BY coalesce(customer_id::text, nullif(regexp_replace(customer_phone, '[^0-9]', '', 'g'), ''))
  ),
  customer_metrics AS (
    SELECT
      count(*)::integer AS active_customers,
      count(*) FILTER (
        WHERE NOT EXISTS (
          SELECT 1
          FROM public."order" historic
          WHERE historic.company_id = _company_id
            AND historic.status <> 'cancelado'
            AND historic.created_at < _from_ts
            AND coalesce(
              historic.customer_id::text,
              nullif(regexp_replace(historic.customer_phone, '[^0-9]', '', 'g'), '')
            ) = current_customers.customer_key
        )
      )::integer AS new_customers,
      count(*) FILTER (
        WHERE orders > 1 OR EXISTS (
          SELECT 1
          FROM public."order" historic
          WHERE historic.company_id = _company_id
            AND historic.status <> 'cancelado'
            AND historic.created_at < _from_ts
            AND coalesce(
              historic.customer_id::text,
              nullif(regexp_replace(historic.customer_phone, '[^0-9]', '', 'g'), '')
            ) = current_customers.customer_key
        )
      )::integer AS returning_customers
    FROM current_customers
  ),
  daily AS (
    SELECT
      d::date AS day,
      count(o.id) FILTER (WHERE o.status <> 'cancelado')::integer AS orders,
      coalesce(sum(o.total) FILTER (WHERE o.status <> 'cancelado'), 0)::numeric AS revenue,
      coalesce(avg(o.total) FILTER (WHERE o.status <> 'cancelado'), 0)::numeric AS average_ticket,
      count(o.id) FILTER (WHERE o.status = 'cancelado')::integer AS cancellations
    FROM generate_series(_date_from, _date_to, interval '1 day') d
    LEFT JOIN current_orders o
      ON (timezone(_timezone, o.created_at))::date = d::date
    GROUP BY d
    ORDER BY d
  ),
  products AS (
    SELECT
      menu_item_id,
      max(name) AS name,
      sum(qty)::numeric AS quantity,
      sum(revenue)::numeric AS revenue,
      sum(estimated_cost)::numeric AS estimated_cost,
      (sum(revenue) - sum(estimated_cost))::numeric AS margin,
      CASE WHEN sum(revenue) > 0
        THEN round(((sum(revenue) - sum(estimated_cost)) / sum(revenue)) * 100, 1)
        ELSE 0
      END::numeric AS margin_percent,
      max(current_price)::numeric AS current_price,
      max(unit_cost)::numeric AS unit_cost,
      bool_or(track_stock) AS track_stock,
      max(stock_quantity)::numeric AS stock_quantity,
      max(low_stock_threshold)::numeric AS low_stock_threshold,
      CASE WHEN sum(qty) > 0 AND bool_or(track_stock)
        THEN round(max(stock_quantity) / (sum(qty) / greatest(_days, 1)), 1)
        ELSE NULL
      END::numeric AS stock_coverage_days
    FROM current_item_rows
    GROUP BY menu_item_id
    ORDER BY revenue DESC, quantity DESC
    LIMIT 50
  ),
  channels AS (
    SELECT
      type AS key,
      count(*)::integer AS orders,
      sum(total)::numeric AS revenue,
      avg(total)::numeric AS average_ticket
    FROM valid_orders
    GROUP BY type
    ORDER BY revenue DESC
  ),
  payments AS (
    SELECT
      coalesce(nullif(payment_method, ''), 'Não informado') AS key,
      count(*)::integer AS orders,
      sum(total)::numeric AS revenue
    FROM valid_orders
    GROUP BY coalesce(nullif(payment_method, ''), 'Não informado')
    ORDER BY revenue DESC
  ),
  heatmap AS (
    SELECT
      extract(isodow FROM timezone(_timezone, created_at))::integer AS weekday,
      extract(hour FROM timezone(_timezone, created_at))::integer AS hour,
      count(*)::integer AS orders,
      sum(total)::numeric AS revenue
    FROM valid_orders
    GROUP BY 1, 2
    ORDER BY 1, 2
  ),
  operations AS (
    SELECT
      round(avg(extract(epoch FROM (ready_at - preparation_started_at)) / 60)
        FILTER (WHERE ready_at >= preparation_started_at), 1)::numeric AS average_prep_minutes,
      round(avg(extract(epoch FROM (delivered_at - created_at)) / 60)
        FILTER (WHERE delivered_at >= created_at), 1)::numeric AS average_fulfillment_minutes,
      count(*) FILTER (WHERE delivered_at IS NOT NULL)::integer AS delivered_orders,
      count(*) FILTER (
        WHERE delivered_at IS NOT NULL
          AND eta_minutes IS NOT NULL
          AND delivered_at <= created_at + make_interval(mins => eta_minutes)
      )::integer AS on_time_orders
    FROM valid_orders
  ),
  stock AS (
    SELECT
      count(*) FILTER (WHERE track_stock)::integer AS tracked_items,
      count(*) FILTER (
        WHERE track_stock AND stock_quantity <= low_stock_threshold
      )::integer AS low_stock_items,
      coalesce(sum(stock_quantity * cost_price) FILTER (WHERE track_stock), 0)::numeric AS inventory_value
    FROM public.menu_item
    WHERE company_id = _company_id
  )
  SELECT jsonb_build_object(
    'period', jsonb_build_object(
      'from', _date_from,
      'to', _date_to,
      'days', _days,
      'timezone', _timezone
    ),
    'summary', (
      SELECT jsonb_build_object(
        'revenue', s.revenue,
        'gross_revenue', s.gross_revenue,
        'orders', s.orders,
        'average_ticket', s.average_ticket,
        'discounts', s.discounts,
        'delivery_fees', s.delivery_fees,
        'estimated_cost', cs.estimated_cost,
        'margin', s.revenue - cs.estimated_cost,
        'margin_percent', CASE WHEN s.revenue > 0
          THEN round(((s.revenue - cs.estimated_cost) / s.revenue) * 100, 1)
          ELSE 0 END,
        'cancellations', c.cancellations,
        'cancellation_rate', CASE WHEN (s.orders + c.cancellations) > 0
          THEN round((c.cancellations::numeric / (s.orders + c.cancellations)) * 100, 1)
          ELSE 0 END,
        'active_customers', cm.active_customers,
        'new_customers', cm.new_customers,
        'returning_customers', cm.returning_customers,
        'repeat_rate', CASE WHEN cm.active_customers > 0
          THEN round((cm.returning_customers::numeric / cm.active_customers) * 100, 1)
          ELSE 0 END
      )
      FROM summary s
      CROSS JOIN cost_summary cs
      CROSS JOIN cancellations c
      CROSS JOIN customer_metrics cm
    ),
    'previous', (
      SELECT jsonb_build_object(
        'revenue', revenue,
        'orders', orders,
        'average_ticket', average_ticket
      ) FROM previous_summary
    ),
    'deltas', (
      SELECT jsonb_build_object(
        'revenue', CASE WHEN p.revenue > 0 THEN round(((s.revenue - p.revenue) / p.revenue) * 100, 1) ELSE NULL END,
        'orders', CASE WHEN p.orders > 0 THEN round(((s.orders - p.orders)::numeric / p.orders) * 100, 1) ELSE NULL END,
        'average_ticket', CASE WHEN p.average_ticket > 0 THEN round(((s.average_ticket - p.average_ticket) / p.average_ticket) * 100, 1) ELSE NULL END
      )
      FROM summary s CROSS JOIN previous_summary p
    ),
    'daily', coalesce((SELECT jsonb_agg(to_jsonb(daily)) FROM daily), '[]'::jsonb),
    'products', coalesce((SELECT jsonb_agg(to_jsonb(products)) FROM products), '[]'::jsonb),
    'channels', coalesce((SELECT jsonb_agg(to_jsonb(channels)) FROM channels), '[]'::jsonb),
    'payments', coalesce((SELECT jsonb_agg(to_jsonb(payments)) FROM payments), '[]'::jsonb),
    'heatmap', coalesce((SELECT jsonb_agg(to_jsonb(heatmap)) FROM heatmap), '[]'::jsonb),
    'top_customers', coalesce((
      SELECT jsonb_agg(to_jsonb(ranked))
      FROM (
        SELECT name, phone, orders, revenue, last_order_at
        FROM current_customers
        ORDER BY revenue DESC, orders DESC
        LIMIT 10
      ) ranked
    ), '[]'::jsonb),
    'operations', (SELECT to_jsonb(operations) FROM operations),
    'stock', (SELECT to_jsonb(stock) FROM stock)
  ) INTO _result;

  RETURN _result;
END;
$$;


--
-- Name: save_menu_item_option_assignments_v1(uuid, uuid[]); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_menu_item_option_assignments_v1(_menu_item_id uuid, _group_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: save_menu_option_group_v1(uuid, text, text, integer, integer, boolean, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_menu_option_group_v1(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _values jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;


--
-- Name: save_menu_option_group_v2(uuid, text, text, integer, integer, boolean, text, text, jsonb); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.save_menu_option_group_v2(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _group_kind text, _pricing_strategy text, _values jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _company_id uuid := public.current_company_id(); _id uuid; _value jsonb;
BEGIN
  IF _company_id IS NULL AND NOT public.is_super_admin() THEN RAISE EXCEPTION 'Restaurante não encontrado'; END IF;
  IF _group_kind NOT IN ('standard','pizza_size','pizza_flavor','pizza_crust')
    OR _pricing_strategy NOT IN ('sum','highest') THEN RAISE EXCEPTION 'Configuração de preço inválida'; END IF;
  IF _group_kind <> 'pizza_flavor' AND _pricing_strategy = 'highest' THEN
    RAISE EXCEPTION 'Maior valor é exclusivo do grupo de sabores';
  END IF;
  IF _pricing_strategy = 'highest' AND _max_choices < 2 THEN
    RAISE EXCEPTION 'Meio a meio precisa permitir pelo menos dois sabores';
  END IF;
  IF _group_id IS NULL THEN
    INSERT INTO public.menu_option_group(company_id,name,description,min_choices,max_choices,active,group_kind,pricing_strategy)
    VALUES (_company_id,trim(_name),nullif(trim(coalesce(_description,'')),''),_min_choices,_max_choices,_active,_group_kind,_pricing_strategy)
    RETURNING id INTO _id;
  ELSE
    UPDATE public.menu_option_group SET name=trim(_name), description=nullif(trim(coalesce(_description,'')),''),
      min_choices=_min_choices,max_choices=_max_choices,active=_active,group_kind=_group_kind,
      pricing_strategy=_pricing_strategy
    WHERE id=_group_id AND (company_id=_company_id OR public.is_super_admin()) RETURNING id INTO _id;
    IF _id IS NULL THEN RAISE EXCEPTION 'Grupo não encontrado'; END IF;
    DELETE FROM public.menu_option_value WHERE group_id=_id;
  END IF;
  FOR _value IN SELECT value FROM jsonb_array_elements(_values) LOOP
    INSERT INTO public.menu_option_value(group_id,name,price_delta,cost_delta,max_qty,sku,available,sort_order)
    VALUES (_id,trim(_value->>'name'),coalesce((_value->>'price_delta')::numeric,0),
      coalesce((_value->>'cost_delta')::numeric,0),coalesce((_value->>'max_qty')::integer,1),
      nullif(trim(coalesce(_value->>'sku','')),''),coalesce((_value->>'available')::boolean,true),
      coalesce((_value->>'sort_order')::integer,0));
  END LOOP;
  RETURN _id;
END $$;


--
-- Name: set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;


--
-- Name: sync_order_financials_v1(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.sync_order_financials_v1() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  _settled_at timestamptz;
  _company_timezone text;
  _cash_session_id uuid;
  _order_code text;
BEGIN
  IF NEW.status = 'entregue' AND (
    TG_OP = 'INSERT'
    OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.total IS DISTINCT FROM NEW.total
    OR OLD.delivered_at IS DISTINCT FROM NEW.delivered_at
    OR OLD.payment_method IS DISTINCT FROM NEW.payment_method
  ) THEN
    _settled_at := coalesce(NEW.delivered_at, now());
    _order_code := upper(left(replace(NEW.id::text, '-', ''), 8));

    SELECT nullif(company.timezone, '')
      INTO _company_timezone
    FROM public.company AS company
    WHERE company.id = NEW.company_id;

    INSERT INTO public.financial_entry (
      company_id, type, category, description, amount, date, status,
      reference_order_id, paid_at, payment_method, notes
    ) VALUES (
      NEW.company_id, 'entrada', 'Vendas', 'Pedido #' || _order_code, NEW.total,
      (_settled_at AT TIME ZONE coalesce(_company_timezone, 'America/Sao_Paulo'))::date,
      'confirmado', NEW.id, _settled_at, NEW.payment_method,
      'Lançamento automático ao concluir o pedido.'
    )
    ON CONFLICT (reference_order_id) WHERE reference_order_id IS NOT NULL
    DO UPDATE SET
      amount = EXCLUDED.amount, date = EXCLUDED.date, status = 'confirmado',
      paid_at = EXCLUDED.paid_at, payment_method = EXCLUDED.payment_method,
      description = EXCLUDED.description, notes = EXCLUDED.notes;

    SELECT session.id
      INTO _cash_session_id
    FROM public.cash_session AS session
    WHERE session.company_id = NEW.company_id AND session.status = 'open'
    ORDER BY session.opened_at DESC
    LIMIT 1;

    IF _cash_session_id IS NOT NULL THEN
      INSERT INTO public.cash_movement (
        company_id, cash_session_id, movement_type, direction, amount,
        description, payment_method, reference_order_id
      ) VALUES (
        NEW.company_id, _cash_session_id, 'sale', 'in', NEW.total,
        'Pedido #' || _order_code, NEW.payment_method, NEW.id
      )
      ON CONFLICT (reference_order_id)
        WHERE reference_order_id IS NOT NULL AND movement_type = 'sale'
      DO UPDATE SET
        amount = EXCLUDED.amount,
        payment_method = EXCLUDED.payment_method,
        description = EXCLUDED.description;
    END IF;
  ELSIF NEW.status = 'cancelado' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    DELETE FROM public.financial_entry WHERE reference_order_id = NEW.id;
    DELETE FROM public.cash_movement
    WHERE reference_order_id = NEW.id AND movement_type = 'sale';
  END IF;
  RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: abandoned_cart; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.abandoned_cart (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    public_token uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_name text NOT NULL,
    phone_number text NOT NULL,
    cart jsonb NOT NULL,
    subtotal numeric NOT NULL,
    status text DEFAULT 'active'::text NOT NULL,
    recovery_due_at timestamp with time zone NOT NULL,
    recovery_attempts integer DEFAULT 0 NOT NULL,
    last_recovery_at timestamp with time zone,
    expires_at timestamp with time zone DEFAULT (now() + '72:00:00'::interval) NOT NULL,
    converted_order_id uuid,
    client_token uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT abandoned_cart_cart_check CHECK (((jsonb_typeof(cart) = 'array'::text) AND ((jsonb_array_length(cart) >= 1) AND (jsonb_array_length(cart) <= 50)))),
    CONSTRAINT abandoned_cart_phone_number_check CHECK ((phone_number ~ '^[0-9]{10,16}$'::text)),
    CONSTRAINT abandoned_cart_recovery_attempts_check CHECK (((recovery_attempts >= 0) AND (recovery_attempts <= 10))),
    CONSTRAINT abandoned_cart_status_check CHECK ((status = ANY (ARRAY['active'::text, 'recovered'::text, 'converted'::text, 'expired'::text, 'opted_out'::text]))),
    CONSTRAINT abandoned_cart_subtotal_check CHECK ((subtotal >= (0)::numeric))
);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN id SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN company_id SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN public_token SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN customer_name SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN phone_number SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN cart SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN subtotal SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN status SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN recovery_due_at SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN recovery_attempts SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN last_recovery_at SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN expires_at SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN converted_order_id SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN client_token SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN created_at SET (pg_attver=173286376);
ALTER TABLE ONLY public.abandoned_cart ALTER COLUMN updated_at SET (pg_attver=173286376);


--
-- Name: app_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.app_config (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    singleton boolean DEFAULT true NOT NULL,
    app_name text DEFAULT 'FoodControl AI'::text,
    super_admin_emails text[] DEFAULT '{}'::text[] NOT NULL,
    system_settings jsonb DEFAULT '{}'::jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ai_ordering_enabled boolean DEFAULT false NOT NULL,
    ai_ordering_model text DEFAULT 'gpt-5-mini'::text NOT NULL,
    ai_ordering_prompt text DEFAULT 'Atenda com objetividade, confirme cada item e nunca invente produtos, preços, taxas ou prazo.'::text NOT NULL,
    ai_ordering_max_turns integer DEFAULT 12 NOT NULL
);
ALTER TABLE ONLY public.app_config ALTER COLUMN id SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN singleton SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN app_name SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN super_admin_emails SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN system_settings SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN created_at SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN updated_at SET (pg_attver=171641168);
ALTER TABLE ONLY public.app_config ALTER COLUMN ai_ordering_enabled SET (pg_attver=173237944);
ALTER TABLE ONLY public.app_config ALTER COLUMN ai_ordering_model SET (pg_attver=173240464);
ALTER TABLE ONLY public.app_config ALTER COLUMN ai_ordering_prompt SET (pg_attver=173243008);
ALTER TABLE ONLY public.app_config ALTER COLUMN ai_ordering_max_turns SET (pg_attver=173246040);


--
-- Name: cash_movement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_movement (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    cash_session_id uuid NOT NULL,
    movement_type text NOT NULL,
    direction text NOT NULL,
    amount numeric NOT NULL,
    description text NOT NULL,
    payment_method text,
    reference_order_id uuid,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cash_movement_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT cash_movement_description_check CHECK (((char_length(description) >= 2) AND (char_length(description) <= 240))),
    CONSTRAINT cash_movement_direction_check CHECK ((direction = ANY (ARRAY['in'::text, 'out'::text]))),
    CONSTRAINT cash_movement_movement_type_check CHECK ((movement_type = ANY (ARRAY['sale'::text, 'supply'::text, 'withdrawal'::text, 'expense'::text, 'refund'::text, 'adjustment'::text])))
);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN id SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN company_id SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN cash_session_id SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN movement_type SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN direction SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN amount SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN description SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN payment_method SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN reference_order_id SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN created_by SET (pg_attver=172526064);
ALTER TABLE ONLY public.cash_movement ALTER COLUMN created_at SET (pg_attver=172526064);


--
-- Name: cash_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cash_session (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    opened_by uuid,
    closed_by uuid,
    status text DEFAULT 'open'::text NOT NULL,
    opening_amount numeric DEFAULT 0 NOT NULL,
    expected_amount numeric,
    counted_amount numeric,
    discrepancy numeric,
    opening_notes text,
    closing_notes text,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cash_session_closing_notes_check CHECK (((closing_notes IS NULL) OR (char_length(closing_notes) <= 1000))),
    CONSTRAINT cash_session_counted_amount_check CHECK (((counted_amount IS NULL) OR (counted_amount >= (0)::numeric))),
    CONSTRAINT cash_session_expected_amount_check CHECK (((expected_amount IS NULL) OR (expected_amount >= (0)::numeric))),
    CONSTRAINT cash_session_opening_amount_check CHECK ((opening_amount >= (0)::numeric)),
    CONSTRAINT cash_session_opening_notes_check CHECK (((opening_notes IS NULL) OR (char_length(opening_notes) <= 1000))),
    CONSTRAINT cash_session_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text])))
);
ALTER TABLE ONLY public.cash_session ALTER COLUMN id SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN company_id SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN opened_by SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN closed_by SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN status SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN opening_amount SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN expected_amount SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN counted_amount SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN discrepancy SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN opening_notes SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN closing_notes SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN opened_at SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN closed_at SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN created_at SET (pg_attver=169249824);
ALTER TABLE ONLY public.cash_session ALTER COLUMN updated_at SET (pg_attver=169249824);


--
-- Name: company; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    cnpj text,
    email text,
    telefone text,
    whatsapp text,
    endereco jsonb,
    logo_url text,
    cor_primaria text DEFAULT '#EF4444'::text NOT NULL,
    status public.company_status DEFAULT 'trial'::public.company_status NOT NULL,
    plano public.plan_tier DEFAULT 'starter'::public.plan_tier NOT NULL,
    valor_mensal numeric DEFAULT 59 NOT NULL,
    trial_ate timestamp with time zone DEFAULT (now() + '14 days'::interval) NOT NULL,
    ultimo_acesso timestamp with time zone,
    business_hours jsonb DEFAULT '{}'::jsonb,
    delivery_fee numeric DEFAULT 0 NOT NULL,
    min_order numeric DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    timezone text DEFAULT 'America/Sao_Paulo'::text NOT NULL,
    menu_banner_text text,
    menu_banner_url text,
    satisfaction_enabled boolean DEFAULT true NOT NULL,
    cor_secundaria text DEFAULT '#18181B'::text NOT NULL,
    cor_destaque text DEFAULT '#F59E0B'::text NOT NULL,
    descricao_curta text,
    payment_methods jsonb DEFAULT '{"cash": true, "debit_card": true, "credit_card": true, "pix_at_counter": false}'::jsonb NOT NULL,
    service_modes jsonb DEFAULT '{"pickup": true, "counter": true, "dine_in": true, "delivery": true}'::jsonb NOT NULL,
    operation_settings jsonb DEFAULT '{"default_prep_minutes": 30, "require_table_guests": false, "accept_scheduled_orders": true}'::jsonb NOT NULL,
    billing_cycle text DEFAULT 'monthly'::text NOT NULL,
    monthly_order_limit integer DEFAULT 150 NOT NULL,
    orders_unlimited boolean DEFAULT false NOT NULL,
    billing_day integer DEFAULT 1 NOT NULL,
    overage_allowed boolean DEFAULT true NOT NULL,
    plan_notes text,
    CONSTRAINT company_billing_cycle_check CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text]))),
    CONSTRAINT company_billing_day_check CHECK (((billing_day >= 1) AND (billing_day <= 28))),
    CONSTRAINT company_brand_colors_check CHECK (((cor_primaria ~ '^#[0-9A-Fa-f]{6}$'::text) AND (cor_secundaria ~ '^#[0-9A-Fa-f]{6}$'::text) AND (cor_destaque ~ '^#[0-9A-Fa-f]{6}$'::text))),
    CONSTRAINT company_menu_banner_text_check CHECK (((menu_banner_text IS NULL) OR ((char_length(TRIM(BOTH FROM menu_banner_text)) >= 2) AND (char_length(TRIM(BOTH FROM menu_banner_text)) <= 140)))),
    CONSTRAINT company_menu_banner_url_check CHECK (((menu_banner_url IS NULL) OR (char_length(menu_banner_url) <= 1000))),
    CONSTRAINT company_monthly_order_limit_check CHECK (((monthly_order_limit >= 1) AND (monthly_order_limit <= 1000000))),
    CONSTRAINT company_order_values_check CHECK (((delivery_fee >= (0)::numeric) AND (min_order >= (0)::numeric))),
    CONSTRAINT company_plan_notes_check CHECK (((plan_notes IS NULL) OR (char_length(plan_notes) <= 1000))),
    CONSTRAINT company_short_description_check CHECK (((descricao_curta IS NULL) OR ((char_length(TRIM(BOTH FROM descricao_curta)) >= 2) AND (char_length(TRIM(BOTH FROM descricao_curta)) <= 180))))
);
ALTER TABLE ONLY public.company ALTER COLUMN id SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN name SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN slug SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN cnpj SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN email SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN telefone SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN whatsapp SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN endereco SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN logo_url SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN cor_primaria SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN status SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN plano SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN valor_mensal SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN trial_ate SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN ultimo_acesso SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN business_hours SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN delivery_fee SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN min_order SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN created_at SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN updated_at SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN timezone SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN menu_banner_text SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN menu_banner_url SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN satisfaction_enabled SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN cor_secundaria SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN cor_destaque SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN descricao_curta SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN payment_methods SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN service_modes SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN operation_settings SET (pg_attver=167810168);
ALTER TABLE ONLY public.company ALTER COLUMN billing_cycle SET (pg_attver=169076304);
ALTER TABLE ONLY public.company ALTER COLUMN monthly_order_limit SET (pg_attver=169078832);
ALTER TABLE ONLY public.company ALTER COLUMN orders_unlimited SET (pg_attver=169081328);
ALTER TABLE ONLY public.company ALTER COLUMN billing_day SET (pg_attver=169083848);
ALTER TABLE ONLY public.company ALTER COLUMN overage_allowed SET (pg_attver=169086336);
ALTER TABLE ONLY public.company ALTER COLUMN plan_notes SET (pg_attver=169088832);


--
-- Name: company_user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.company_user (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    user_id uuid NOT NULL,
    email text NOT NULL,
    nome text,
    role public.app_role DEFAULT 'admin'::public.app_role NOT NULL,
    ativo boolean DEFAULT true NOT NULL,
    ultimo_login timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.company_user ALTER COLUMN id SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN company_id SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN user_id SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN email SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN nome SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN role SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN ativo SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN ultimo_login SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN created_at SET (pg_attver=167911968);
ALTER TABLE ONLY public.company_user ALTER COLUMN updated_at SET (pg_attver=167911968);


--
-- Name: coupon; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.coupon (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    discount_type text DEFAULT 'fixed'::text NOT NULL,
    discount_value numeric NOT NULL,
    min_order numeric DEFAULT 0 NOT NULL,
    max_uses integer,
    uses_count integer DEFAULT 0 NOT NULL,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT coupon_check CHECK (((discount_value > (0)::numeric) AND ((discount_type <> 'percent'::text) OR (discount_value <= (100)::numeric)))),
    CONSTRAINT coupon_check1 CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at))),
    CONSTRAINT coupon_code_check CHECK (((code = upper(TRIM(BOTH FROM code))) AND (code ~ '^[A-Z0-9_-]{1,40}$'::text))),
    CONSTRAINT coupon_discount_type_check CHECK ((discount_type = ANY (ARRAY['fixed'::text, 'percent'::text]))),
    CONSTRAINT coupon_max_uses_check CHECK (((max_uses IS NULL) OR (max_uses > 0))),
    CONSTRAINT coupon_min_order_check CHECK ((min_order >= (0)::numeric)),
    CONSTRAINT coupon_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
    CONSTRAINT coupon_uses_count_check CHECK ((uses_count >= 0))
);
ALTER TABLE ONLY public.coupon ALTER COLUMN id SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN company_id SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN code SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN name SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN discount_type SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN discount_value SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN min_order SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN max_uses SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN uses_count SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN starts_at SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN ends_at SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN active SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN created_at SET (pg_attver=168334168);
ALTER TABLE ONLY public.coupon ALTER COLUMN updated_at SET (pg_attver=168334168);


--
-- Name: customer; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    email text,
    address jsonb,
    total_orders integer DEFAULT 0 NOT NULL,
    total_spent numeric DEFAULT 0 NOT NULL,
    last_order_at timestamp with time zone,
    status text DEFAULT 'active'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    birth_date date,
    notes text,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    marketing_opt_in boolean DEFAULT false NOT NULL,
    CONSTRAINT customer_management_values_check CHECK ((((notes IS NULL) OR (char_length(notes) <= 2000)) AND (COALESCE(cardinality(tags), 0) <= 20)))
);
ALTER TABLE ONLY public.customer ALTER COLUMN id SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN company_id SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN name SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN phone SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN email SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN address SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN total_orders SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN total_spent SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN last_order_at SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN status SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN created_at SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN updated_at SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN birth_date SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN notes SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN tags SET (pg_attver=168171352);
ALTER TABLE ONLY public.customer ALTER COLUMN marketing_opt_in SET (pg_attver=168171352);


--
-- Name: customer_wallet_ledger; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.customer_wallet_ledger (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    customer_id uuid NOT NULL,
    order_id uuid,
    amount numeric NOT NULL,
    entry_type text NOT NULL,
    description text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customer_wallet_ledger_amount_check CHECK ((amount <> (0)::numeric)),
    CONSTRAINT customer_wallet_ledger_description_check CHECK (((char_length(description) >= 2) AND (char_length(description) <= 240))),
    CONSTRAINT customer_wallet_ledger_entry_type_check CHECK ((entry_type = ANY (ARRAY['cashback_earned'::text, 'cashback_redeemed'::text, 'adjustment'::text])))
);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN id SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN company_id SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN customer_id SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN order_id SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN amount SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN entry_type SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN description SET (pg_attver=173414992);
ALTER TABLE ONLY public.customer_wallet_ledger ALTER COLUMN created_at SET (pg_attver=173414992);


--
-- Name: delivery_zone; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.delivery_zone (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    polygon jsonb,
    delivery_fee numeric,
    min_order numeric,
    eta_minutes integer DEFAULT 45 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    city text,
    region text,
    postal_codes text[] DEFAULT '{}'::text[] NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    zone_type text DEFAULT 'neighborhood'::text NOT NULL,
    center_latitude numeric,
    center_longitude numeric,
    radius_km numeric
);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN id SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN company_id SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN name SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN polygon SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN delivery_fee SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN min_order SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN eta_minutes SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN active SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN created_at SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN updated_at SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN city SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN region SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN postal_codes SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN sort_order SET (pg_attver=171873832);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN zone_type SET (pg_attver=173267768);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN center_latitude SET (pg_attver=173270400);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN center_longitude SET (pg_attver=173271400);
ALTER TABLE ONLY public.delivery_zone ALTER COLUMN radius_km SET (pg_attver=173272400);


--
-- Name: dining_area; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dining_area (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dining_area_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 80))),
    CONSTRAINT dining_area_sort_order_check CHECK (((sort_order >= 0) AND (sort_order <= 10000)))
);
ALTER TABLE ONLY public.dining_area ALTER COLUMN id SET (pg_attver=168868120);
ALTER TABLE ONLY public.dining_area ALTER COLUMN company_id SET (pg_attver=168868120);
ALTER TABLE ONLY public.dining_area ALTER COLUMN name SET (pg_attver=168868120);
ALTER TABLE ONLY public.dining_area ALTER COLUMN sort_order SET (pg_attver=168868120);
ALTER TABLE ONLY public.dining_area ALTER COLUMN active SET (pg_attver=168868120);
ALTER TABLE ONLY public.dining_area ALTER COLUMN created_at SET (pg_attver=168868120);
ALTER TABLE ONLY public.dining_area ALTER COLUMN updated_at SET (pg_attver=168868120);


--
-- Name: dining_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dining_session (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    table_id uuid NOT NULL,
    customer_name text,
    guest_count integer DEFAULT 1 NOT NULL,
    attendant_name text,
    status text DEFAULT 'open'::text NOT NULL,
    opened_by uuid,
    closed_by uuid,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dining_session_check CHECK ((((status = 'open'::text) AND (closed_at IS NULL)) OR (status <> 'open'::text))),
    CONSTRAINT dining_session_guest_count_check CHECK (((guest_count >= 1) AND (guest_count <= 100))),
    CONSTRAINT dining_session_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text, 'cancelled'::text])))
);
ALTER TABLE ONLY public.dining_session ALTER COLUMN id SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN company_id SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN table_id SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN customer_name SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN guest_count SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN attendant_name SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN status SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN opened_by SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN closed_by SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN opened_at SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN closed_at SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN created_at SET (pg_attver=168978208);
ALTER TABLE ONLY public.dining_session ALTER COLUMN updated_at SET (pg_attver=168978208);


--
-- Name: dining_table; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dining_table (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    area_id uuid,
    name text NOT NULL,
    capacity integer DEFAULT 4 NOT NULL,
    status text DEFAULT 'available'::text NOT NULL,
    qr_token uuid DEFAULT gen_random_uuid() NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dining_table_capacity_check CHECK (((capacity >= 1) AND (capacity <= 100))),
    CONSTRAINT dining_table_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 1) AND (char_length(TRIM(BOTH FROM name)) <= 40))),
    CONSTRAINT dining_table_sort_order_check CHECK (((sort_order >= 0) AND (sort_order <= 10000))),
    CONSTRAINT dining_table_status_check CHECK ((status = ANY (ARRAY['available'::text, 'occupied'::text, 'reserved'::text, 'cleaning'::text, 'inactive'::text])))
);
ALTER TABLE ONLY public.dining_table ALTER COLUMN id SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN company_id SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN area_id SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN name SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN capacity SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN status SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN qr_token SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN sort_order SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN active SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN created_at SET (pg_attver=168914800);
ALTER TABLE ONLY public.dining_table ALTER COLUMN updated_at SET (pg_attver=168914800);


--
-- Name: external_channel_connection; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.external_channel_connection (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    provider text NOT NULL,
    merchant_id text,
    status text DEFAULT 'disconnected'::text NOT NULL,
    webhook_validation_key text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    last_event_at timestamp with time zone,
    last_sync_at timestamp with time zone,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    merchant_name text,
    merchant_status jsonb,
    credential_verified_at timestamp with time zone,
    webhook_verified_at timestamp with time zone,
    first_order_at timestamp with time zone,
    connected_at timestamp with time zone,
    CONSTRAINT external_channel_connection_merchant_name_check CHECK (((merchant_name IS NULL) OR ((char_length(merchant_name) >= 1) AND (char_length(merchant_name) <= 200)))),
    CONSTRAINT external_channel_connection_provider_check CHECK ((provider = 'ifood'::text)),
    CONSTRAINT external_channel_connection_status_check CHECK ((status = ANY (ARRAY['disconnected'::text, 'configured'::text, 'homologating'::text, 'connected'::text, 'error'::text])))
);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN id SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN company_id SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN provider SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN merchant_id SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN status SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN webhook_validation_key SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN last_event_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN last_sync_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN last_error SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN created_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN updated_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN merchant_name SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN merchant_status SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN credential_verified_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN webhook_verified_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN first_order_at SET (pg_attver=169864488);
ALTER TABLE ONLY public.external_channel_connection ALTER COLUMN connected_at SET (pg_attver=169864488);


--
-- Name: external_order_event; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.external_order_event (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    provider text NOT NULL,
    provider_event_id text NOT NULL,
    provider_order_id text,
    event_code text NOT NULL,
    payload jsonb NOT NULL,
    processed_at timestamp with time zone,
    processing_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    event_created_at timestamp with time zone,
    attempt_count integer DEFAULT 0 NOT NULL,
    last_attempt_at timestamp with time zone,
    next_attempt_at timestamp with time zone,
    dead_lettered_at timestamp with time zone,
    CONSTRAINT external_order_event_attempt_count_check CHECK (((attempt_count >= 0) AND (attempt_count <= 10))),
    CONSTRAINT external_order_event_provider_check CHECK ((provider = 'ifood'::text))
);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN id SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN company_id SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN provider SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN provider_event_id SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN provider_order_id SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN event_code SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN payload SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN processed_at SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN processing_error SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN created_at SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN event_created_at SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN attempt_count SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN last_attempt_at SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN next_attempt_at SET (pg_attver=169779072);
ALTER TABLE ONLY public.external_order_event ALTER COLUMN dead_lettered_at SET (pg_attver=169779072);


--
-- Name: external_product_map; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.external_product_map (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    provider text NOT NULL,
    external_product_id text NOT NULL,
    menu_item_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT external_product_map_provider_check CHECK ((provider = 'ifood'::text))
);
ALTER TABLE ONLY public.external_product_map ALTER COLUMN id SET (pg_attver=173476624);
ALTER TABLE ONLY public.external_product_map ALTER COLUMN company_id SET (pg_attver=173476624);
ALTER TABLE ONLY public.external_product_map ALTER COLUMN provider SET (pg_attver=173476624);
ALTER TABLE ONLY public.external_product_map ALTER COLUMN external_product_id SET (pg_attver=173476624);
ALTER TABLE ONLY public.external_product_map ALTER COLUMN menu_item_id SET (pg_attver=173476624);
ALTER TABLE ONLY public.external_product_map ALTER COLUMN created_at SET (pg_attver=173476624);


--
-- Name: financial_entry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.financial_entry (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    type text DEFAULT 'entrada'::text NOT NULL,
    category text,
    description text,
    amount numeric NOT NULL,
    date date DEFAULT CURRENT_DATE NOT NULL,
    status text DEFAULT 'confirmado'::text NOT NULL,
    reference_order_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    due_date date,
    paid_at timestamp with time zone,
    payment_method text,
    notes text,
    supplier_id uuid
);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN id SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN company_id SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN type SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN category SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN description SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN amount SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN date SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN status SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN reference_order_id SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN created_at SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN updated_at SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN due_date SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN paid_at SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN payment_method SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN notes SET (pg_attver=171923440);
ALTER TABLE ONLY public.financial_entry ALTER COLUMN supplier_id SET (pg_attver=172446864);


--
-- Name: inventory_movement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.inventory_movement (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    menu_item_id uuid NOT NULL,
    supplier_id uuid,
    movement_type text NOT NULL,
    quantity numeric NOT NULL,
    previous_quantity numeric NOT NULL,
    new_quantity numeric NOT NULL,
    unit_cost numeric,
    reason text NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_movement_movement_type_check CHECK ((movement_type = ANY (ARRAY['entry'::text, 'exit'::text, 'adjustment'::text, 'loss'::text]))),
    CONSTRAINT inventory_movement_new_quantity_check CHECK ((new_quantity >= (0)::numeric)),
    CONSTRAINT inventory_movement_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000))),
    CONSTRAINT inventory_movement_previous_quantity_check CHECK ((previous_quantity >= (0)::numeric)),
    CONSTRAINT inventory_movement_quantity_check CHECK ((quantity <> (0)::numeric)),
    CONSTRAINT inventory_movement_reason_check CHECK (((char_length(reason) >= 2) AND (char_length(reason) <= 120))),
    CONSTRAINT inventory_movement_unit_cost_check CHECK (((unit_cost IS NULL) OR (unit_cost >= (0)::numeric)))
);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN id SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN company_id SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN menu_item_id SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN supplier_id SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN movement_type SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN quantity SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN previous_quantity SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN new_quantity SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN unit_cost SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN reason SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN notes SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN created_by SET (pg_attver=172462824);
ALTER TABLE ONLY public.inventory_movement ALTER COLUMN created_at SET (pg_attver=172462824);


--
-- Name: menu_category; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_category (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    image_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.menu_category ALTER COLUMN id SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN company_id SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN name SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN sort_order SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN active SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN image_url SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN created_at SET (pg_attver=168068664);
ALTER TABLE ONLY public.menu_category ALTER COLUMN updated_at SET (pg_attver=168068664);


--
-- Name: menu_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    category_id uuid,
    name text NOT NULL,
    description text,
    price numeric DEFAULT 0 NOT NULL,
    image_url text,
    available boolean DEFAULT true NOT NULL,
    featured boolean DEFAULT false NOT NULL,
    prep_time_minutes integer DEFAULT 15 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    dietary_tags text[] DEFAULT '{}'::text[] NOT NULL,
    original_price numeric,
    promotion_label text,
    is_combo boolean DEFAULT false NOT NULL,
    combo_components jsonb DEFAULT '[]'::jsonb NOT NULL,
    cost_price numeric DEFAULT 0 NOT NULL,
    sku text,
    track_stock boolean DEFAULT false NOT NULL,
    stock_quantity numeric DEFAULT 0 NOT NULL,
    low_stock_threshold numeric DEFAULT 0 NOT NULL,
    publication_status text DEFAULT 'published'::text NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    product_type text DEFAULT 'standard'::text NOT NULL,
    CONSTRAINT menu_item_dietary_tags_check CHECK ((dietary_tags <@ ARRAY['vegetariano'::text, 'vegano'::text, 'sem_gluten'::text, 'sem_lactose'::text, 'picante'::text])),
    CONSTRAINT menu_item_management_values_check CHECK (((price >= (0)::numeric) AND ((original_price IS NULL) OR (original_price >= price)) AND (cost_price >= (0)::numeric) AND (stock_quantity >= (0)::numeric) AND (low_stock_threshold >= (0)::numeric) AND (jsonb_typeof(combo_components) = 'array'::text) AND ((promotion_label IS NULL) OR (char_length(promotion_label) <= 80)) AND ((sku IS NULL) OR (char_length(sku) <= 60)))),
    CONSTRAINT menu_item_publication_status_check CHECK ((publication_status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text]))),
    CONSTRAINT menu_item_sort_order_check CHECK ((sort_order >= 0))
);
ALTER TABLE ONLY public.menu_item ALTER COLUMN id SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN company_id SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN category_id SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN name SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN description SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN price SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN image_url SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN available SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN featured SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN prep_time_minutes SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN created_at SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN updated_at SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN dietary_tags SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN original_price SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN promotion_label SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN is_combo SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN combo_components SET (pg_attver=171696632);
ALTER TABLE ONLY public.menu_item ALTER COLUMN cost_price SET (pg_attver=172435352);
ALTER TABLE ONLY public.menu_item ALTER COLUMN sku SET (pg_attver=172437992);
ALTER TABLE ONLY public.menu_item ALTER COLUMN track_stock SET (pg_attver=172438976);
ALTER TABLE ONLY public.menu_item ALTER COLUMN stock_quantity SET (pg_attver=172441544);
ALTER TABLE ONLY public.menu_item ALTER COLUMN low_stock_threshold SET (pg_attver=172444216);
ALTER TABLE ONLY public.menu_item ALTER COLUMN publication_status SET (pg_attver=172631408);
ALTER TABLE ONLY public.menu_item ALTER COLUMN sort_order SET (pg_attver=172633952);
ALTER TABLE ONLY public.menu_item ALTER COLUMN product_type SET (pg_attver=172636440);


--
-- Name: menu_item_extra; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_extra (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    menu_item_id uuid NOT NULL,
    name text NOT NULL,
    price numeric DEFAULT 0 NOT NULL,
    max_qty integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN id SET (pg_attver=171749024);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN menu_item_id SET (pg_attver=171749024);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN name SET (pg_attver=171749024);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN price SET (pg_attver=171749024);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN max_qty SET (pg_attver=171749024);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN created_at SET (pg_attver=171749024);
ALTER TABLE ONLY public.menu_item_extra ALTER COLUMN updated_at SET (pg_attver=171749024);


--
-- Name: menu_item_option_group; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_item_option_group (
    menu_item_id uuid NOT NULL,
    option_group_id uuid NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT menu_item_option_group_sort_check CHECK ((sort_order >= 0))
);
ALTER TABLE ONLY public.menu_item_option_group ALTER COLUMN menu_item_id SET (pg_attver=172702528);
ALTER TABLE ONLY public.menu_item_option_group ALTER COLUMN option_group_id SET (pg_attver=172702528);
ALTER TABLE ONLY public.menu_item_option_group ALTER COLUMN sort_order SET (pg_attver=172702528);
ALTER TABLE ONLY public.menu_item_option_group ALTER COLUMN created_at SET (pg_attver=172702528);


--
-- Name: menu_option_group; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_option_group (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    min_choices integer DEFAULT 0 NOT NULL,
    max_choices integer DEFAULT 1 NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    group_kind text DEFAULT 'standard'::text NOT NULL,
    pricing_strategy text DEFAULT 'sum'::text NOT NULL,
    CONSTRAINT menu_option_group_choices_check CHECK (((min_choices >= 0) AND ((max_choices >= 1) AND (max_choices <= 30)) AND (min_choices <= max_choices))),
    CONSTRAINT menu_option_group_description_check CHECK (((description IS NULL) OR (length(description) <= 240))),
    CONSTRAINT menu_option_group_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 2) AND (length(TRIM(BOTH FROM name)) <= 80))),
    CONSTRAINT menu_option_group_sort_check CHECK ((sort_order >= 0))
);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN id SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN company_id SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN name SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN description SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN min_choices SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN max_choices SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN sort_order SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN active SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN created_at SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN updated_at SET (pg_attver=169417736);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN group_kind SET (pg_attver=169603064);
ALTER TABLE ONLY public.menu_option_group ALTER COLUMN pricing_strategy SET (pg_attver=169605584);


--
-- Name: menu_option_value; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.menu_option_value (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    price_delta numeric DEFAULT 0 NOT NULL,
    cost_delta numeric DEFAULT 0 NOT NULL,
    max_qty integer DEFAULT 1 NOT NULL,
    sku text,
    sort_order integer DEFAULT 0 NOT NULL,
    available boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT menu_option_value_name_check CHECK (((length(TRIM(BOTH FROM name)) >= 1) AND (length(TRIM(BOTH FROM name)) <= 80))),
    CONSTRAINT menu_option_value_numbers_check CHECK (((price_delta >= (0)::numeric) AND (cost_delta >= (0)::numeric) AND ((max_qty >= 1) AND (max_qty <= 20)) AND (sort_order >= 0))),
    CONSTRAINT menu_option_value_sku_check CHECK (((sku IS NULL) OR (length(sku) <= 80)))
);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN id SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN group_id SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN name SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN price_delta SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN cost_delta SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN max_qty SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN sku SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN sort_order SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN available SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN created_at SET (pg_attver=169476928);
ALTER TABLE ONLY public.menu_option_value ALTER COLUMN updated_at SET (pg_attver=169476928);


--
-- Name: order; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."order" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    customer_id uuid,
    customer_name text NOT NULL,
    customer_phone text NOT NULL,
    customer_address jsonb,
    type text DEFAULT 'delivery'::text NOT NULL,
    status public.order_status DEFAULT 'novo'::public.order_status NOT NULL,
    payment_method text,
    payment_status text DEFAULT 'pendente'::text NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    delivery_fee numeric DEFAULT 0 NOT NULL,
    discount numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    rider_id uuid,
    notes text,
    eta_minutes integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    source text DEFAULT 'cardapio'::text NOT NULL,
    scheduled_for timestamp with time zone,
    payment_change_for numeric,
    coupon_code text,
    client_token uuid,
    accepted_at timestamp with time zone,
    preparation_started_at timestamp with time zone,
    ready_at timestamp with time zone,
    dispatched_at timestamp with time zone,
    delivered_at timestamp with time zone,
    cancelled_at timestamp with time zone,
    delivery_zone_id uuid,
    dining_table_id uuid,
    dining_session_id uuid,
    service_label text,
    guest_count integer,
    attendant_name text,
    payment_received_at timestamp with time zone,
    payment_received_by uuid,
    payment_notes text,
    whatsapp_opt_in boolean DEFAULT false NOT NULL,
    whatsapp_opt_in_at timestamp with time zone,
    whatsapp_last_notified_status text,
    whatsapp_last_notified_at timestamp with time zone,
    delivery_latitude numeric,
    delivery_longitude numeric,
    delivery_distance_km numeric,
    external_order_id text,
    external_payload jsonb,
    promotion_discount numeric DEFAULT 0 NOT NULL,
    cashback_earned numeric DEFAULT 0 NOT NULL,
    cashback_redeemed numeric DEFAULT 0 NOT NULL,
    pricing_version integer DEFAULT 4 NOT NULL,
    inventory_reserved_at timestamp with time zone,
    CONSTRAINT order_payment_change_check CHECK (((payment_change_for IS NULL) OR (payment_change_for >= total))),
    CONSTRAINT order_whatsapp_last_notified_status_check CHECK (((whatsapp_last_notified_status IS NULL) OR (whatsapp_last_notified_status = ANY (ARRAY['novo'::text, 'preparo'::text, 'pronto'::text, 'saiu'::text, 'entregue'::text, 'cancelado'::text]))))
);
ALTER TABLE ONLY public."order" ALTER COLUMN id SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN company_id SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN customer_id SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN customer_name SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN customer_phone SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN customer_address SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN type SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN status SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN payment_method SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN payment_status SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN subtotal SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN delivery_fee SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN discount SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN total SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN rider_id SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN notes SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN eta_minutes SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN created_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN updated_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN source SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN scheduled_for SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN payment_change_for SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN coupon_code SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN client_token SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN accepted_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN preparation_started_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN ready_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN dispatched_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN delivered_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN cancelled_at SET (pg_attver=171801880);
ALTER TABLE ONLY public."order" ALTER COLUMN delivery_zone_id SET (pg_attver=172235224);
ALTER TABLE ONLY public."order" ALTER COLUMN dining_table_id SET (pg_attver=172241304);
ALTER TABLE ONLY public."order" ALTER COLUMN dining_session_id SET (pg_attver=172251328);
ALTER TABLE ONLY public."order" ALTER COLUMN service_label SET (pg_attver=172257704);
ALTER TABLE ONLY public."order" ALTER COLUMN guest_count SET (pg_attver=172258640);
ALTER TABLE ONLY public."order" ALTER COLUMN attendant_name SET (pg_attver=172259632);
ALTER TABLE ONLY public."order" ALTER COLUMN payment_received_at SET (pg_attver=172260568);
ALTER TABLE ONLY public."order" ALTER COLUMN payment_received_by SET (pg_attver=172261592);
ALTER TABLE ONLY public."order" ALTER COLUMN payment_notes SET (pg_attver=172267656);
ALTER TABLE ONLY public."order" ALTER COLUMN whatsapp_opt_in SET (pg_attver=172342096);
ALTER TABLE ONLY public."order" ALTER COLUMN whatsapp_opt_in_at SET (pg_attver=172344616);
ALTER TABLE ONLY public."order" ALTER COLUMN whatsapp_last_notified_status SET (pg_attver=172345616);
ALTER TABLE ONLY public."order" ALTER COLUMN whatsapp_last_notified_at SET (pg_attver=172346632);
ALTER TABLE ONLY public."order" ALTER COLUMN delivery_latitude SET (pg_attver=173248544);
ALTER TABLE ONLY public."order" ALTER COLUMN delivery_longitude SET (pg_attver=173249552);
ALTER TABLE ONLY public."order" ALTER COLUMN delivery_distance_km SET (pg_attver=173250680);
ALTER TABLE ONLY public."order" ALTER COLUMN external_order_id SET (pg_attver=173251688);
ALTER TABLE ONLY public."order" ALTER COLUMN external_payload SET (pg_attver=173252712);
ALTER TABLE ONLY public."order" ALTER COLUMN promotion_discount SET (pg_attver=173253712);
ALTER TABLE ONLY public."order" ALTER COLUMN cashback_earned SET (pg_attver=173256720);
ALTER TABLE ONLY public."order" ALTER COLUMN cashback_redeemed SET (pg_attver=173259368);
ALTER TABLE ONLY public."order" ALTER COLUMN pricing_version SET (pg_attver=173262040);
ALTER TABLE ONLY public."order" ALTER COLUMN inventory_reserved_at SET (pg_attver=173643760);


--
-- Name: order_feedback; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_feedback (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    order_id uuid NOT NULL,
    rating smallint NOT NULL,
    comment text,
    would_order_again boolean DEFAULT true NOT NULL,
    source text DEFAULT 'tracking'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_feedback_comment_check CHECK (((comment IS NULL) OR ((char_length(TRIM(BOTH FROM comment)) >= 2) AND (char_length(TRIM(BOTH FROM comment)) <= 500)))),
    CONSTRAINT order_feedback_rating_check CHECK (((rating >= 1) AND (rating <= 5))),
    CONSTRAINT order_feedback_source_check CHECK ((source = 'tracking'::text))
);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN id SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN company_id SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN order_id SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN rating SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN comment SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN would_order_again SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN source SET (pg_attver=172179144);
ALTER TABLE ONLY public.order_feedback ALTER COLUMN created_at SET (pg_attver=172179144);


--
-- Name: order_item; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.order_item (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    menu_item_id uuid,
    name text NOT NULL,
    qty integer DEFAULT 1 NOT NULL,
    unit_price numeric NOT NULL,
    total numeric NOT NULL,
    extras jsonb,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.order_item ALTER COLUMN id SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN order_id SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN menu_item_id SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN name SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN qty SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN unit_price SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN total SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN extras SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN notes SET (pg_attver=174232792);
ALTER TABLE ONLY public.order_item ALTER COLUMN created_at SET (pg_attver=174232792);


--
-- Name: profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.profiles (
    user_id uuid NOT NULL,
    email text NOT NULL,
    full_name text,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.profiles ALTER COLUMN user_id SET (pg_attver=167970984);
ALTER TABLE ONLY public.profiles ALTER COLUMN email SET (pg_attver=167970984);
ALTER TABLE ONLY public.profiles ALTER COLUMN full_name SET (pg_attver=167970984);
ALTER TABLE ONLY public.profiles ALTER COLUMN avatar_url SET (pg_attver=167970984);
ALTER TABLE ONLY public.profiles ALTER COLUMN created_at SET (pg_attver=167970984);
ALTER TABLE ONLY public.profiles ALTER COLUMN updated_at SET (pg_attver=167970984);


--
-- Name: promotion_campaign; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.promotion_campaign (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    promotion_type text NOT NULL,
    menu_item_id uuid,
    reward_menu_item_id uuid,
    promotional_price numeric,
    buy_quantity integer,
    reward_quantity integer,
    cashback_percent numeric,
    weekdays smallint[] DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6] NOT NULL,
    daily_start time without time zone,
    daily_end time without time zone,
    starts_at timestamp with time zone,
    ends_at timestamp with time zone,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT promotion_campaign_check CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at))),
    CONSTRAINT promotion_campaign_check1 CHECK (((daily_start IS NULL) OR (daily_end IS NULL) OR (daily_end <> daily_start))),
    CONSTRAINT promotion_campaign_check2 CHECK ((((promotion_type = 'scheduled_price'::text) AND (menu_item_id IS NOT NULL) AND (promotional_price >= (0)::numeric)) OR ((promotion_type = 'buy_x_get_y'::text) AND (menu_item_id IS NOT NULL) AND (reward_menu_item_id IS NOT NULL) AND ((buy_quantity >= 1) AND (buy_quantity <= 50)) AND ((reward_quantity >= 1) AND (reward_quantity <= 50))) OR ((promotion_type = 'cashback'::text) AND (cashback_percent > (0)::numeric) AND (cashback_percent <= (50)::numeric)))),
    CONSTRAINT promotion_campaign_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
    CONSTRAINT promotion_campaign_promotion_type_check CHECK ((promotion_type = ANY (ARRAY['scheduled_price'::text, 'buy_x_get_y'::text, 'cashback'::text]))),
    CONSTRAINT promotion_campaign_weekdays_check CHECK ((weekdays <@ ARRAY[(0)::smallint, (1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint]))
);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN id SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN company_id SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN name SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN promotion_type SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN menu_item_id SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN reward_menu_item_id SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN promotional_price SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN buy_quantity SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN reward_quantity SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN cashback_percent SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN weekdays SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN daily_start SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN daily_end SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN starts_at SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN ends_at SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN active SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN created_at SET (pg_attver=173345512);
ALTER TABLE ONLY public.promotion_campaign ALTER COLUMN updated_at SET (pg_attver=173345512);


--
-- Name: public_api_rate_limit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.public_api_rate_limit (
    scope text NOT NULL,
    key_hash text NOT NULL,
    window_started_at timestamp with time zone DEFAULT now() NOT NULL,
    hits integer DEFAULT 0 NOT NULL,
    CONSTRAINT public_api_rate_limit_hits_check CHECK ((hits >= 0)),
    CONSTRAINT public_api_rate_limit_key_hash_check CHECK ((char_length(key_hash) = 64)),
    CONSTRAINT public_api_rate_limit_scope_check CHECK (((char_length(scope) >= 2) AND (char_length(scope) <= 80)))
);
ALTER TABLE ONLY public.public_api_rate_limit ALTER COLUMN scope SET (pg_attver=170036304);
ALTER TABLE ONLY public.public_api_rate_limit ALTER COLUMN key_hash SET (pg_attver=170036304);
ALTER TABLE ONLY public.public_api_rate_limit ALTER COLUMN window_started_at SET (pg_attver=170036304);
ALTER TABLE ONLY public.public_api_rate_limit ALTER COLUMN hits SET (pg_attver=170036304);


--
-- Name: rider; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rider (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    vehicle_type text DEFAULT 'moto'::text,
    plate text,
    active boolean DEFAULT true NOT NULL,
    commission_pct numeric DEFAULT 10 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    availability text DEFAULT 'available'::text NOT NULL,
    fee_type text DEFAULT 'percent'::text NOT NULL,
    fee_value numeric,
    notes text,
    CONSTRAINT rider_availability_check CHECK ((availability = ANY (ARRAY['available'::text, 'on_route'::text, 'offline'::text]))),
    CONSTRAINT rider_fee_type_check CHECK ((fee_type = ANY (ARRAY['percent'::text, 'fixed'::text]))),
    CONSTRAINT rider_fee_value_check CHECK ((COALESCE(fee_value, commission_pct, (0)::numeric) >= (0)::numeric))
);
ALTER TABLE ONLY public.rider ALTER COLUMN id SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN company_id SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN name SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN phone SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN vehicle_type SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN plate SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN active SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN commission_pct SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN created_at SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN updated_at SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN availability SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN fee_type SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN fee_value SET (pg_attver=168260328);
ALTER TABLE ONLY public.rider ALTER COLUMN notes SET (pg_attver=168260328);


--
-- Name: supplier; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.supplier (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    name text NOT NULL,
    contact_name text,
    phone text,
    email text,
    document text,
    notes text,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT supplier_contact_name_check CHECK (((contact_name IS NULL) OR (char_length(contact_name) <= 120))),
    CONSTRAINT supplier_document_check CHECK (((document IS NULL) OR (char_length(document) <= 30))),
    CONSTRAINT supplier_email_check CHECK (((email IS NULL) OR (char_length(email) <= 180))),
    CONSTRAINT supplier_name_check CHECK (((char_length(name) >= 2) AND (char_length(name) <= 120))),
    CONSTRAINT supplier_notes_check CHECK (((notes IS NULL) OR (char_length(notes) <= 1000))),
    CONSTRAINT supplier_phone_check CHECK (((phone IS NULL) OR (char_length(phone) <= 30)))
);
ALTER TABLE ONLY public.supplier ALTER COLUMN id SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN company_id SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN name SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN contact_name SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN phone SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN email SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN document SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN notes SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN active SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN created_at SET (pg_attver=169155264);
ALTER TABLE ONLY public.supplier ALTER COLUMN updated_at SET (pg_attver=169155264);


--
-- Name: user_roles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_roles (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    role public.app_role NOT NULL,
    company_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
ALTER TABLE ONLY public.user_roles ALTER COLUMN id SET (pg_attver=168012744);
ALTER TABLE ONLY public.user_roles ALTER COLUMN user_id SET (pg_attver=168012744);
ALTER TABLE ONLY public.user_roles ALTER COLUMN role SET (pg_attver=168012744);
ALTER TABLE ONLY public.user_roles ALTER COLUMN company_id SET (pg_attver=168012744);
ALTER TABLE ONLY public.user_roles ALTER COLUMN created_at SET (pg_attver=168012744);


--
-- Name: whatsapp_cart_session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_cart_session (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    phone_number text NOT NULL,
    customer_name text,
    state text DEFAULT 'browsing'::text NOT NULL,
    cart jsonb DEFAULT '[]'::jsonb NOT NULL,
    context jsonb DEFAULT '{}'::jsonb NOT NULL,
    turn_count integer DEFAULT 0 NOT NULL,
    last_message_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '24:00:00'::interval) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT whatsapp_cart_session_cart_check CHECK ((jsonb_typeof(cart) = 'array'::text)),
    CONSTRAINT whatsapp_cart_session_context_check CHECK ((jsonb_typeof(context) = 'object'::text)),
    CONSTRAINT whatsapp_cart_session_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
    CONSTRAINT whatsapp_cart_session_state_check CHECK ((state = ANY (ARRAY['browsing'::text, 'collecting_address'::text, 'confirming'::text, 'converted'::text, 'expired'::text]))),
    CONSTRAINT whatsapp_cart_session_turn_count_check CHECK (((turn_count >= 0) AND (turn_count <= 1000)))
);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN id SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN company_id SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN phone_number SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN customer_name SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN state SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN cart SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN context SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN turn_count SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN last_message_at SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN expires_at SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN created_at SET (pg_attver=169917312);
ALTER TABLE ONLY public.whatsapp_cart_session ALTER COLUMN updated_at SET (pg_attver=169917312);


--
-- Name: whatsapp_contact_state; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_contact_state (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    phone_number text NOT NULL,
    contact_name text,
    human_handoff boolean DEFAULT false NOT NULL,
    opted_out boolean DEFAULT false NOT NULL,
    last_inbound_at timestamp with time zone,
    last_outbound_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    unread_count integer DEFAULT 0 NOT NULL,
    conversation_status text DEFAULT 'open'::text NOT NULL,
    assigned_to uuid,
    contact_notes text,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    last_message_at timestamp with time zone,
    transactional_opt_in boolean DEFAULT false NOT NULL,
    CONSTRAINT whatsapp_contact_state_contact_name_check CHECK (((contact_name IS NULL) OR (char_length(contact_name) <= 120))),
    CONSTRAINT whatsapp_contact_state_contact_notes_check CHECK (((contact_notes IS NULL) OR (char_length(contact_notes) <= 2000))),
    CONSTRAINT whatsapp_contact_state_conversation_status_check CHECK ((conversation_status = ANY (ARRAY['open'::text, 'closed'::text]))),
    CONSTRAINT whatsapp_contact_state_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
    CONSTRAINT whatsapp_contact_state_tags_check CHECK ((cardinality(tags) <= 10)),
    CONSTRAINT whatsapp_contact_state_unread_count_check CHECK (((unread_count >= 0) AND (unread_count <= 100000)))
);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN id SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN company_id SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN phone_number SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN contact_name SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN human_handoff SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN opted_out SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN last_inbound_at SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN last_outbound_at SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN created_at SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN updated_at SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN unread_count SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN conversation_status SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN assigned_to SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN contact_notes SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN tags SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN last_message_at SET (pg_attver=168657856);
ALTER TABLE ONLY public.whatsapp_contact_state ALTER COLUMN transactional_opt_in SET (pg_attver=169100536);


--
-- Name: whatsapp_instances; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_instances (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    connected_by uuid,
    instance_name text NOT NULL,
    status text DEFAULT 'disconnected'::text NOT NULL,
    phone_number text,
    webhook_token text DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text) NOT NULL,
    webhook_configured_at timestamp with time zone,
    auto_reply_enabled boolean DEFAULT true NOT NULL,
    welcome_message text,
    last_connected_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    status_notifications_enabled boolean DEFAULT true NOT NULL,
    status_templates jsonb DEFAULT jsonb_build_object('novo', 'Oi, {cliente}! Recebemos o pedido #{pedido} no {restaurante}. Acompanhe: {link}', 'preparo', 'Seu pedido #{pedido} já está em preparo. Acompanhe: {link}', 'pronto', 'Seu pedido #{pedido} está pronto. Acompanhe: {link}', 'saiu', 'Seu pedido #{pedido} saiu para entrega. Acompanhe: {link}', 'entregue', 'Pedido #{pedido} entregue. Obrigado por pedir no {restaurante}!', 'cancelado', 'O pedido #{pedido} foi cancelado. Fale com {restaurante} se precisar de ajuda.') NOT NULL,
    ai_ordering_enabled boolean DEFAULT false NOT NULL,
    recovery_enabled boolean DEFAULT false NOT NULL,
    recovery_delay_minutes integer DEFAULT 45 NOT NULL,
    recovery_message text DEFAULT 'Oi, {cliente}! Seu carrinho no {restaurante} ficou salvo. Continue por aqui: {link}'::text NOT NULL,
    CONSTRAINT whatsapp_instances_instance_name_check CHECK (((char_length(instance_name) >= 8) AND (char_length(instance_name) <= 80))),
    CONSTRAINT whatsapp_instances_phone_number_check CHECK (((phone_number IS NULL) OR (phone_number ~ '^[0-9]{8,16}$'::text))),
    CONSTRAINT whatsapp_instances_status_check CHECK ((status = ANY (ARRAY['disconnected'::text, 'connecting'::text, 'connected'::text]))),
    CONSTRAINT whatsapp_instances_status_templates_check CHECK (((jsonb_typeof(status_templates) = 'object'::text) AND (pg_column_size(status_templates) <= 12000))),
    CONSTRAINT whatsapp_instances_webhook_token_check CHECK ((char_length(webhook_token) >= 32)),
    CONSTRAINT whatsapp_instances_welcome_message_check CHECK (((welcome_message IS NULL) OR (char_length(welcome_message) <= 500)))
);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN id SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN company_id SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN connected_by SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN instance_name SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN status SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN phone_number SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN webhook_token SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN webhook_configured_at SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN auto_reply_enabled SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN welcome_message SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN last_connected_at SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN created_at SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN updated_at SET (pg_attver=171969032);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN status_notifications_enabled SET (pg_attver=172351240);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN status_templates SET (pg_attver=172353776);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN ai_ordering_enabled SET (pg_attver=173273392);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN recovery_enabled SET (pg_attver=173275888);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN recovery_delay_minutes SET (pg_attver=173278408);
ALTER TABLE ONLY public.whatsapp_instances ALTER COLUMN recovery_message SET (pg_attver=173280912);


--
-- Name: whatsapp_message; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_message (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    phone_number text NOT NULL,
    contact_name text,
    direction text NOT NULL,
    author text DEFAULT 'contact'::text NOT NULL,
    body text NOT NULL,
    provider_message_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    order_id uuid,
    delivery_status text DEFAULT 'received'::text NOT NULL,
    sent_at timestamp with time zone,
    delivered_at timestamp with time zone,
    read_at timestamp with time zone,
    failed_at timestamp with time zone,
    failure_reason text,
    CONSTRAINT whatsapp_message_author_check CHECK ((author = ANY (ARRAY['contact'::text, 'automation'::text, 'human'::text]))),
    CONSTRAINT whatsapp_message_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 5000))),
    CONSTRAINT whatsapp_message_contact_name_check CHECK (((contact_name IS NULL) OR (char_length(contact_name) <= 120))),
    CONSTRAINT whatsapp_message_delivery_status_check CHECK ((delivery_status = ANY (ARRAY['received'::text, 'queued'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text]))),
    CONSTRAINT whatsapp_message_direction_check CHECK ((direction = ANY (ARRAY['inbound'::text, 'outbound'::text]))),
    CONSTRAINT whatsapp_message_failure_reason_check CHECK (((failure_reason IS NULL) OR (char_length(failure_reason) <= 500))),
    CONSTRAINT whatsapp_message_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
    CONSTRAINT whatsapp_message_provider_message_id_check CHECK (((provider_message_id IS NULL) OR (char_length(provider_message_id) <= 200)))
);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN id SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN company_id SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN phone_number SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN contact_name SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN direction SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN author SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN body SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN provider_message_id SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN created_at SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN order_id SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN delivery_status SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN sent_at SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN delivered_at SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN read_at SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN failed_at SET (pg_attver=172025992);
ALTER TABLE ONLY public.whatsapp_message ALTER COLUMN failure_reason SET (pg_attver=172025992);


--
-- Name: whatsapp_order_notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.whatsapp_order_notification (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    company_id uuid NOT NULL,
    order_id uuid NOT NULL,
    order_status text NOT NULL,
    phone_number text NOT NULL,
    message_id uuid,
    provider_message_id text,
    status text DEFAULT 'queued'::text NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    last_error text,
    sent_at timestamp with time zone,
    delivered_at timestamp with time zone,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT whatsapp_order_notification_attempts_check CHECK (((attempts >= 0) AND (attempts <= 20))),
    CONSTRAINT whatsapp_order_notification_last_error_check CHECK (((last_error IS NULL) OR (char_length(last_error) <= 500))),
    CONSTRAINT whatsapp_order_notification_order_status_check CHECK ((order_status = ANY (ARRAY['novo'::text, 'preparo'::text, 'pronto'::text, 'saiu'::text, 'entregue'::text, 'cancelado'::text]))),
    CONSTRAINT whatsapp_order_notification_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
    CONSTRAINT whatsapp_order_notification_status_check CHECK ((status = ANY (ARRAY['queued'::text, 'sent'::text, 'delivered'::text, 'read'::text, 'failed'::text, 'skipped'::text])))
);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN id SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN company_id SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN order_id SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN order_status SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN phone_number SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN message_id SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN provider_message_id SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN status SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN attempts SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN last_error SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN sent_at SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN delivered_at SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN read_at SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN created_at SET (pg_attver=172362680);
ALTER TABLE ONLY public.whatsapp_order_notification ALTER COLUMN updated_at SET (pg_attver=172362680);


--
-- Name: abandoned_cart abandoned_cart_company_id_client_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abandoned_cart
    ADD CONSTRAINT abandoned_cart_company_id_client_token_key UNIQUE (company_id, client_token);


--
-- Name: abandoned_cart abandoned_cart_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abandoned_cart
    ADD CONSTRAINT abandoned_cart_pkey PRIMARY KEY (id);


--
-- Name: abandoned_cart abandoned_cart_public_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abandoned_cart
    ADD CONSTRAINT abandoned_cart_public_token_key UNIQUE (public_token);


--
-- Name: app_config app_config_ai_model_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.app_config
    ADD CONSTRAINT app_config_ai_model_check CHECK (((char_length(TRIM(BOTH FROM ai_ordering_model)) >= 2) AND (char_length(TRIM(BOTH FROM ai_ordering_model)) <= 80) AND ((char_length(ai_ordering_prompt) >= 20) AND (char_length(ai_ordering_prompt) <= 4000)) AND ((ai_ordering_max_turns >= 1) AND (ai_ordering_max_turns <= 40)))) NOT VALID;


--
-- Name: app_config app_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_config
    ADD CONSTRAINT app_config_pkey PRIMARY KEY (id);


--
-- Name: app_config app_config_singleton_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.app_config
    ADD CONSTRAINT app_config_singleton_key UNIQUE (singleton);


--
-- Name: cash_movement cash_movement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_movement
    ADD CONSTRAINT cash_movement_pkey PRIMARY KEY (id);


--
-- Name: cash_session cash_session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_session
    ADD CONSTRAINT cash_session_pkey PRIMARY KEY (id);


--
-- Name: company company_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT company_pkey PRIMARY KEY (id);


--
-- Name: company company_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company
    ADD CONSTRAINT company_slug_key UNIQUE (slug);


--
-- Name: company_user company_user_company_id_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_user
    ADD CONSTRAINT company_user_company_id_user_id_key UNIQUE (company_id, user_id);


--
-- Name: company_user company_user_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_user
    ADD CONSTRAINT company_user_pkey PRIMARY KEY (id);


--
-- Name: coupon coupon_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon
    ADD CONSTRAINT coupon_pkey PRIMARY KEY (id);


--
-- Name: customer customer_company_id_phone_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer
    ADD CONSTRAINT customer_company_id_phone_key UNIQUE (company_id, phone);


--
-- Name: customer customer_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer
    ADD CONSTRAINT customer_pkey PRIMARY KEY (id);


--
-- Name: customer_wallet_ledger customer_wallet_ledger_order_id_entry_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_wallet_ledger
    ADD CONSTRAINT customer_wallet_ledger_order_id_entry_type_key UNIQUE (order_id, entry_type);


--
-- Name: customer_wallet_ledger customer_wallet_ledger_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_wallet_ledger
    ADD CONSTRAINT customer_wallet_ledger_pkey PRIMARY KEY (id);


--
-- Name: delivery_zone delivery_zone_geometry_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.delivery_zone
    ADD CONSTRAINT delivery_zone_geometry_check CHECK (((zone_type = ANY (ARRAY['neighborhood'::text, 'radius'::text])) AND ((zone_type = 'neighborhood'::text) OR ((center_latitude >= ('-90'::integer)::numeric) AND (center_latitude <= (90)::numeric) AND ((center_longitude >= ('-180'::integer)::numeric) AND (center_longitude <= (180)::numeric)) AND (radius_km > (0)::numeric) AND (radius_km <= (100)::numeric))))) NOT VALID;


--
-- Name: delivery_zone delivery_zone_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_zone
    ADD CONSTRAINT delivery_zone_pkey PRIMARY KEY (id);


--
-- Name: delivery_zone delivery_zone_values_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.delivery_zone
    ADD CONSTRAINT delivery_zone_values_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 120) AND ((delivery_fee IS NULL) OR (delivery_fee >= (0)::numeric)) AND ((min_order IS NULL) OR (min_order >= (0)::numeric)) AND ((eta_minutes >= 5) AND (eta_minutes <= 360)) AND ((sort_order >= 0) AND (sort_order <= 10000)))) NOT VALID;


--
-- Name: dining_area dining_area_company_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_area
    ADD CONSTRAINT dining_area_company_id_name_key UNIQUE (company_id, name);


--
-- Name: dining_area dining_area_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_area
    ADD CONSTRAINT dining_area_pkey PRIMARY KEY (id);


--
-- Name: dining_session dining_session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_session
    ADD CONSTRAINT dining_session_pkey PRIMARY KEY (id);


--
-- Name: dining_table dining_table_company_id_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_table
    ADD CONSTRAINT dining_table_company_id_name_key UNIQUE (company_id, name);


--
-- Name: dining_table dining_table_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_table
    ADD CONSTRAINT dining_table_pkey PRIMARY KEY (id);


--
-- Name: dining_table dining_table_qr_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_table
    ADD CONSTRAINT dining_table_qr_token_key UNIQUE (qr_token);


--
-- Name: external_channel_connection external_channel_connection_company_id_provider_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_channel_connection
    ADD CONSTRAINT external_channel_connection_company_id_provider_key UNIQUE (company_id, provider);


--
-- Name: external_channel_connection external_channel_connection_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_channel_connection
    ADD CONSTRAINT external_channel_connection_pkey PRIMARY KEY (id);


--
-- Name: external_order_event external_order_event_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_order_event
    ADD CONSTRAINT external_order_event_pkey PRIMARY KEY (id);


--
-- Name: external_order_event external_order_event_provider_provider_event_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_order_event
    ADD CONSTRAINT external_order_event_provider_provider_event_id_key UNIQUE (provider, provider_event_id);


--
-- Name: external_product_map external_product_map_company_id_provider_external_product_i_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_product_map
    ADD CONSTRAINT external_product_map_company_id_provider_external_product_i_key UNIQUE (company_id, provider, external_product_id);


--
-- Name: external_product_map external_product_map_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_product_map
    ADD CONSTRAINT external_product_map_pkey PRIMARY KEY (id);


--
-- Name: financial_entry financial_entry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_entry
    ADD CONSTRAINT financial_entry_pkey PRIMARY KEY (id);


--
-- Name: inventory_movement inventory_movement_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movement
    ADD CONSTRAINT inventory_movement_pkey PRIMARY KEY (id);


--
-- Name: menu_category menu_category_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_category
    ADD CONSTRAINT menu_category_pkey PRIMARY KEY (id);


--
-- Name: menu_item menu_item_commercial_values_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.menu_item
    ADD CONSTRAINT menu_item_commercial_values_check CHECK (((price >= (0)::numeric) AND ((prep_time_minutes >= 1) AND (prep_time_minutes <= 1440)))) NOT VALID;


--
-- Name: menu_item_extra menu_item_extra_commercial_values_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_extra
    ADD CONSTRAINT menu_item_extra_commercial_values_check CHECK (((price >= (0)::numeric) AND ((max_qty >= 1) AND (max_qty <= 20)))) NOT VALID;


--
-- Name: menu_item_extra menu_item_extra_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_extra
    ADD CONSTRAINT menu_item_extra_pkey PRIMARY KEY (id);


--
-- Name: menu_item_option_group menu_item_option_group_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_option_group
    ADD CONSTRAINT menu_item_option_group_pkey PRIMARY KEY (menu_item_id, option_group_id);


--
-- Name: menu_item menu_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item
    ADD CONSTRAINT menu_item_pkey PRIMARY KEY (id);


--
-- Name: menu_item menu_item_product_type_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.menu_item
    ADD CONSTRAINT menu_item_product_type_check CHECK ((product_type = ANY (ARRAY['standard'::text, 'pizza'::text]))) NOT VALID;


--
-- Name: menu_option_group menu_option_group_kind_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.menu_option_group
    ADD CONSTRAINT menu_option_group_kind_check CHECK ((group_kind = ANY (ARRAY['standard'::text, 'pizza_size'::text, 'pizza_flavor'::text, 'pizza_crust'::text]))) NOT VALID;


--
-- Name: menu_option_group menu_option_group_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_option_group
    ADD CONSTRAINT menu_option_group_pkey PRIMARY KEY (id);


--
-- Name: menu_option_group menu_option_group_pricing_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.menu_option_group
    ADD CONSTRAINT menu_option_group_pricing_check CHECK ((pricing_strategy = ANY (ARRAY['sum'::text, 'highest'::text]))) NOT VALID;


--
-- Name: menu_option_value menu_option_value_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_option_value
    ADD CONSTRAINT menu_option_value_pkey PRIMARY KEY (id);


--
-- Name: order order_commercial_values_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_commercial_values_check CHECK (((subtotal >= (0)::numeric) AND (delivery_fee >= (0)::numeric) AND (discount >= (0)::numeric) AND (total >= (0)::numeric) AND (discount <= (subtotal + delivery_fee)))) NOT VALID;


--
-- Name: order order_delivery_coordinates_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_delivery_coordinates_check CHECK ((((delivery_latitude IS NULL) AND (delivery_longitude IS NULL)) OR ((delivery_latitude >= ('-90'::integer)::numeric) AND (delivery_latitude <= (90)::numeric) AND ((delivery_longitude >= ('-180'::integer)::numeric) AND (delivery_longitude <= (180)::numeric))))) NOT VALID;


--
-- Name: order order_delivery_distance_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_delivery_distance_check CHECK (((delivery_distance_km IS NULL) OR ((delivery_distance_km >= (0)::numeric) AND (delivery_distance_km <= (200)::numeric)))) NOT VALID;


--
-- Name: order order_delivery_v27_values_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_delivery_v27_values_check CHECK (((promotion_discount >= (0)::numeric) AND (cashback_earned >= (0)::numeric) AND (cashback_redeemed >= (0)::numeric) AND ((pricing_version >= 1) AND (pricing_version <= 99)))) NOT VALID;


--
-- Name: order_feedback order_feedback_order_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_feedback
    ADD CONSTRAINT order_feedback_order_id_key UNIQUE (order_id);


--
-- Name: order_feedback order_feedback_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_feedback
    ADD CONSTRAINT order_feedback_pkey PRIMARY KEY (id);


--
-- Name: order order_guest_count_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_guest_count_check CHECK (((guest_count IS NULL) OR ((guest_count >= 1) AND (guest_count <= 100)))) NOT VALID;


--
-- Name: order_item order_item_commercial_values_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.order_item
    ADD CONSTRAINT order_item_commercial_values_check CHECK (((qty >= 1) AND (qty <= 50) AND (unit_price >= (0)::numeric) AND (total >= (0)::numeric))) NOT VALID;


--
-- Name: order_item order_item_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_item
    ADD CONSTRAINT order_item_pkey PRIMARY KEY (id);


--
-- Name: order order_payment_status_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_payment_status_check CHECK ((payment_status = ANY (ARRAY['pendente'::text, 'pago'::text, 'parcial'::text, 'estornado'::text, 'cancelado'::text]))) NOT VALID;


--
-- Name: order order_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_pkey PRIMARY KEY (id);


--
-- Name: order order_source_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_source_check CHECK ((source = ANY (ARRAY['cardapio'::text, 'whatsapp'::text, 'manual'::text, 'salao'::text, 'balcao'::text, 'telefone'::text, 'ifood'::text]))) NOT VALID;


--
-- Name: order order_type_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."order"
    ADD CONSTRAINT order_type_check CHECK ((type = ANY (ARRAY['delivery'::text, 'pickup'::text, 'dine_in'::text, 'counter'::text]))) NOT VALID;


--
-- Name: profiles profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_pkey PRIMARY KEY (user_id);


--
-- Name: promotion_campaign promotion_campaign_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_campaign
    ADD CONSTRAINT promotion_campaign_pkey PRIMARY KEY (id);


--
-- Name: public_api_rate_limit public_api_rate_limit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.public_api_rate_limit
    ADD CONSTRAINT public_api_rate_limit_pkey PRIMARY KEY (scope, key_hash);


--
-- Name: rider rider_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rider
    ADD CONSTRAINT rider_pkey PRIMARY KEY (id);


--
-- Name: supplier supplier_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier
    ADD CONSTRAINT supplier_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_pkey PRIMARY KEY (id);


--
-- Name: user_roles user_roles_user_id_role_company_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_role_company_id_key UNIQUE (user_id, role, company_id);


--
-- Name: whatsapp_cart_session whatsapp_cart_session_company_id_phone_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_cart_session
    ADD CONSTRAINT whatsapp_cart_session_company_id_phone_number_key UNIQUE (company_id, phone_number);


--
-- Name: whatsapp_cart_session whatsapp_cart_session_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_cart_session
    ADD CONSTRAINT whatsapp_cart_session_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_contact_state whatsapp_contact_state_company_id_phone_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_contact_state
    ADD CONSTRAINT whatsapp_contact_state_company_id_phone_number_key UNIQUE (company_id, phone_number);


--
-- Name: whatsapp_contact_state whatsapp_contact_state_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_contact_state
    ADD CONSTRAINT whatsapp_contact_state_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_instances whatsapp_instances_company_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_company_id_key UNIQUE (company_id);


--
-- Name: whatsapp_instances whatsapp_instances_instance_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_instance_name_key UNIQUE (instance_name);


--
-- Name: whatsapp_instances whatsapp_instances_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_instances whatsapp_instances_recovery_check; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_recovery_check CHECK (((recovery_delay_minutes >= 15) AND (recovery_delay_minutes <= 10080) AND ((char_length(recovery_message) >= 20) AND (char_length(recovery_message) <= 1000)))) NOT VALID;


--
-- Name: whatsapp_instances whatsapp_instances_webhook_token_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_webhook_token_key UNIQUE (webhook_token);


--
-- Name: whatsapp_message whatsapp_message_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_message
    ADD CONSTRAINT whatsapp_message_pkey PRIMARY KEY (id);


--
-- Name: whatsapp_order_notification whatsapp_order_notification_company_id_order_id_order_statu_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_order_notification
    ADD CONSTRAINT whatsapp_order_notification_company_id_order_id_order_statu_key UNIQUE (company_id, order_id, order_status);


--
-- Name: whatsapp_order_notification whatsapp_order_notification_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_order_notification
    ADD CONSTRAINT whatsapp_order_notification_pkey PRIMARY KEY (id);


--
-- Name: cash_movement_sale_reference_order_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX cash_movement_sale_reference_order_unique ON public.cash_movement USING btree (reference_order_id) WHERE ((reference_order_id IS NOT NULL) AND (movement_type = 'sale'::text));


--
-- Name: cash_movement_session_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cash_movement_session_created ON public.cash_movement USING btree (cash_session_id, created_at DESC);


--
-- Name: cash_session_company_opened; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX cash_session_company_opened ON public.cash_session USING btree (company_id, opened_at DESC);


--
-- Name: cash_session_one_open_per_company; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX cash_session_one_open_per_company ON public.cash_session USING btree (company_id) WHERE (status = 'open'::text);


--
-- Name: coupon_company_code_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX coupon_company_code_unique ON public.coupon USING btree (company_id, lower(code));


--
-- Name: dining_session_one_open_per_table; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX dining_session_one_open_per_table ON public.dining_session USING btree (table_id) WHERE (status = 'open'::text);


--
-- Name: external_channel_merchant_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX external_channel_merchant_unique ON public.external_channel_connection USING btree (provider, merchant_id) WHERE (merchant_id IS NOT NULL);


--
-- Name: financial_entry_reference_order_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX financial_entry_reference_order_unique ON public.financial_entry USING btree (reference_order_id) WHERE (reference_order_id IS NOT NULL);


--
-- Name: idx_abandoned_cart_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_abandoned_cart_due ON public.abandoned_cart USING btree (status, recovery_due_at) WHERE (status = 'active'::text);


--
-- Name: idx_company_user_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_company_user_user ON public.company_user USING btree (user_id) WHERE ativo;


--
-- Name: idx_coupon_company_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_coupon_company_active ON public.coupon USING btree (company_id, active);


--
-- Name: idx_customer_wallet_ledger_balance; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_customer_wallet_ledger_balance ON public.customer_wallet_ledger USING btree (company_id, customer_id, created_at DESC);


--
-- Name: idx_delivery_zone_public_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_delivery_zone_public_order ON public.delivery_zone USING btree (company_id, active, sort_order, name);


--
-- Name: idx_dining_session_company_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dining_session_company_status ON public.dining_session USING btree (company_id, status, opened_at DESC);


--
-- Name: idx_dining_table_company_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dining_table_company_status ON public.dining_table USING btree (company_id, status, sort_order);


--
-- Name: idx_external_order_event_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_external_order_event_pending ON public.external_order_event USING btree (company_id, provider, processed_at, created_at);


--
-- Name: idx_external_order_event_retry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_external_order_event_retry ON public.external_order_event USING btree (provider, next_attempt_at, created_at) WHERE ((processed_at IS NULL) AND (dead_lettered_at IS NULL));


--
-- Name: idx_menu_category_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_category_company ON public.menu_category USING btree (company_id);


--
-- Name: idx_menu_item_catalog_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_item_catalog_order ON public.menu_item USING btree (company_id, publication_status, category_id, sort_order, name);


--
-- Name: idx_menu_item_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_item_company ON public.menu_item USING btree (company_id);


--
-- Name: idx_menu_item_option_group_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_item_option_group_item ON public.menu_item_option_group USING btree (menu_item_id, sort_order);


--
-- Name: idx_menu_option_group_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_option_group_company ON public.menu_option_group USING btree (company_id, active, sort_order, name);


--
-- Name: idx_menu_option_value_group; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_menu_option_value_group ON public.menu_option_value USING btree (group_id, available, sort_order, name);


--
-- Name: idx_order_company; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_company ON public."order" USING btree (company_id, status);


--
-- Name: idx_order_company_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_company_created ON public."order" USING btree (company_id, created_at DESC);


--
-- Name: idx_order_company_scheduled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_company_scheduled ON public."order" USING btree (company_id, scheduled_for) WHERE (scheduled_for IS NOT NULL);


--
-- Name: idx_order_company_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_company_service ON public."order" USING btree (company_id, type, created_at DESC);


--
-- Name: idx_order_delivery_zone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_delivery_zone ON public."order" USING btree (company_id, delivery_zone_id, created_at DESC) WHERE (delivery_zone_id IS NOT NULL);


--
-- Name: idx_order_dining_session; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_dining_session ON public."order" USING btree (dining_session_id, created_at) WHERE (dining_session_id IS NOT NULL);


--
-- Name: idx_order_feedback_company_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_feedback_company_created ON public.order_feedback USING btree (company_id, created_at DESC);


--
-- Name: idx_order_item_menu_item_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_item_menu_item_id ON public.order_item USING btree (menu_item_id);


--
-- Name: idx_order_item_order_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_order_item_order_id ON public.order_item USING btree (order_id);


--
-- Name: idx_promotion_campaign_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_promotion_campaign_active ON public.promotion_campaign USING btree (company_id, active, promotion_type);


--
-- Name: idx_whatsapp_contact_state_company_updated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_contact_state_company_updated ON public.whatsapp_contact_state USING btree (company_id, updated_at DESC);


--
-- Name: idx_whatsapp_contact_state_inbox; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_contact_state_inbox ON public.whatsapp_contact_state USING btree (company_id, conversation_status, last_message_at DESC);


--
-- Name: idx_whatsapp_instances_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_instances_status ON public.whatsapp_instances USING btree (company_id, status);


--
-- Name: idx_whatsapp_message_conversation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_message_conversation ON public.whatsapp_message USING btree (company_id, phone_number, created_at DESC);


--
-- Name: idx_whatsapp_order_notification_company_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_order_notification_company_created ON public.whatsapp_order_notification USING btree (company_id, created_at DESC);


--
-- Name: idx_whatsapp_order_notification_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_whatsapp_order_notification_provider ON public.whatsapp_order_notification USING btree (company_id, provider_message_id) WHERE (provider_message_id IS NOT NULL);


--
-- Name: inventory_movement_company_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_movement_company_created ON public.inventory_movement USING btree (company_id, created_at DESC);


--
-- Name: inventory_movement_item_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX inventory_movement_item_created ON public.inventory_movement USING btree (menu_item_id, created_at DESC);


--
-- Name: menu_item_company_sku_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX menu_item_company_sku_unique ON public.menu_item USING btree (company_id, lower(sku)) WHERE (sku IS NOT NULL);


--
-- Name: menu_item_company_stock_alert; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX menu_item_company_stock_alert ON public.menu_item USING btree (company_id, stock_quantity) WHERE (track_stock = true);


--
-- Name: order_company_client_token_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX order_company_client_token_unique ON public."order" USING btree (company_id, client_token) WHERE (client_token IS NOT NULL);


--
-- Name: order_external_source_unique; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX order_external_source_unique ON public."order" USING btree (company_id, source, external_order_id) WHERE (external_order_id IS NOT NULL);


--
-- Name: supplier_company_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX supplier_company_name ON public.supplier USING btree (company_id, name);


--
-- Name: whatsapp_message_provider_dedupe; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX whatsapp_message_provider_dedupe ON public.whatsapp_message USING btree (company_id, provider_message_id) WHERE (provider_message_id IS NOT NULL);


--
-- Name: abandoned_cart trg_abandoned_cart_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_abandoned_cart_updated BEFORE UPDATE ON public.abandoned_cart FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: app_config trg_app_config_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_app_config_updated BEFORE UPDATE ON public.app_config FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order trg_attach_internal_order_customer; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_attach_internal_order_customer BEFORE INSERT ON public."order" FOR EACH ROW EXECUTE FUNCTION public.attach_internal_order_customer_v1();


--
-- Name: cash_session trg_cash_session_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cash_session_updated BEFORE UPDATE ON public.cash_session FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: company trg_company_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_company_updated BEFORE UPDATE ON public.company FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: company_user trg_company_user_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_company_user_updated BEFORE UPDATE ON public.company_user FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: coupon trg_coupon_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_coupon_updated BEFORE UPDATE ON public.coupon FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order trg_credit_order_cashback; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_credit_order_cashback AFTER UPDATE OF status ON public."order" FOR EACH ROW EXECUTE FUNCTION public.credit_order_cashback_v1();


--
-- Name: customer trg_customer_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_customer_updated BEFORE UPDATE ON public.customer FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: delivery_zone trg_delivery_zone_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_delivery_zone_updated BEFORE UPDATE ON public.delivery_zone FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: dining_area trg_dining_area_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dining_area_updated BEFORE UPDATE ON public.dining_area FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: dining_session trg_dining_session_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dining_session_updated BEFORE UPDATE ON public.dining_session FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: dining_table trg_dining_table_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_dining_table_updated BEFORE UPDATE ON public.dining_table FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: external_channel_connection trg_external_channel_connection_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_external_channel_connection_updated BEFORE UPDATE ON public.external_channel_connection FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: financial_entry trg_financial_entry_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_financial_entry_updated BEFORE UPDATE ON public.financial_entry FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: menu_category trg_menu_category_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_menu_category_updated BEFORE UPDATE ON public.menu_category FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: menu_item_extra trg_menu_item_extra_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_menu_item_extra_updated BEFORE UPDATE ON public.menu_item_extra FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: menu_item trg_menu_item_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_menu_item_updated BEFORE UPDATE ON public.menu_item FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: menu_option_group trg_menu_option_group_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_menu_option_group_updated BEFORE UPDATE ON public.menu_option_group FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: menu_option_value trg_menu_option_value_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_menu_option_value_updated BEFORE UPDATE ON public.menu_option_value FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order trg_order_financial_sync; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_financial_sync AFTER INSERT OR UPDATE OF status, total, delivered_at, payment_method ON public."order" FOR EACH ROW EXECUTE FUNCTION public.sync_order_financials_v1();


--
-- Name: order trg_order_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_order_updated BEFORE UPDATE ON public."order" FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: profiles trg_profiles_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: promotion_campaign trg_promotion_campaign_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_promotion_campaign_updated BEFORE UPDATE ON public.promotion_campaign FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: company_user trg_protect_last_company_admin; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_protect_last_company_admin BEFORE DELETE OR UPDATE OF role, ativo ON public.company_user FOR EACH ROW EXECUTE FUNCTION public.protect_last_company_admin_v1();


--
-- Name: order_item trg_reserve_order_item_inventory; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_reserve_order_item_inventory AFTER INSERT ON public.order_item FOR EACH ROW EXECUTE FUNCTION public.reserve_order_item_inventory_v1();


--
-- Name: order trg_restore_cancelled_order_inventory; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_restore_cancelled_order_inventory AFTER UPDATE OF status ON public."order" FOR EACH ROW EXECUTE FUNCTION public.restore_cancelled_order_inventory_v1();


--
-- Name: rider trg_rider_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_rider_updated BEFORE UPDATE ON public.rider FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: order trg_rollback_cancelled_order_customer_metrics; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_rollback_cancelled_order_customer_metrics AFTER UPDATE OF status ON public."order" FOR EACH ROW EXECUTE FUNCTION public.rollback_cancelled_order_customer_metrics_v1();


--
-- Name: supplier trg_supplier_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_supplier_updated BEFORE UPDATE ON public.supplier FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: whatsapp_cart_session trg_whatsapp_cart_session_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_whatsapp_cart_session_updated BEFORE UPDATE ON public.whatsapp_cart_session FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: whatsapp_contact_state trg_whatsapp_contact_state_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_whatsapp_contact_state_updated BEFORE UPDATE ON public.whatsapp_contact_state FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: whatsapp_instances trg_whatsapp_instances_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_whatsapp_instances_updated BEFORE UPDATE ON public.whatsapp_instances FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: whatsapp_order_notification trg_whatsapp_order_notification_updated; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_whatsapp_order_notification_updated BEFORE UPDATE ON public.whatsapp_order_notification FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


--
-- Name: abandoned_cart abandoned_cart_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abandoned_cart
    ADD CONSTRAINT abandoned_cart_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: abandoned_cart abandoned_cart_converted_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.abandoned_cart
    ADD CONSTRAINT abandoned_cart_converted_order_id_fkey FOREIGN KEY (converted_order_id) REFERENCES public."order"(id) ON DELETE SET NULL;


--
-- Name: cash_movement cash_movement_cash_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_movement
    ADD CONSTRAINT cash_movement_cash_session_id_fkey FOREIGN KEY (cash_session_id) REFERENCES public.cash_session(id) ON DELETE CASCADE;


--
-- Name: cash_movement cash_movement_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_movement
    ADD CONSTRAINT cash_movement_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: cash_movement cash_movement_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_movement
    ADD CONSTRAINT cash_movement_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: cash_movement cash_movement_reference_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_movement
    ADD CONSTRAINT cash_movement_reference_order_id_fkey FOREIGN KEY (reference_order_id) REFERENCES public."order"(id) ON DELETE SET NULL;


--
-- Name: cash_session cash_session_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_session
    ADD CONSTRAINT cash_session_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: cash_session cash_session_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_session
    ADD CONSTRAINT cash_session_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: cash_session cash_session_opened_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cash_session
    ADD CONSTRAINT cash_session_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: company_user company_user_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_user
    ADD CONSTRAINT company_user_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: company_user company_user_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.company_user
    ADD CONSTRAINT company_user_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: coupon coupon_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.coupon
    ADD CONSTRAINT coupon_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: customer customer_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer
    ADD CONSTRAINT customer_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: customer_wallet_ledger customer_wallet_ledger_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_wallet_ledger
    ADD CONSTRAINT customer_wallet_ledger_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: customer_wallet_ledger customer_wallet_ledger_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_wallet_ledger
    ADD CONSTRAINT customer_wallet_ledger_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customer(id) ON DELETE CASCADE;


--
-- Name: customer_wallet_ledger customer_wallet_ledger_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.customer_wallet_ledger
    ADD CONSTRAINT customer_wallet_ledger_order_id_fkey FOREIGN KEY (order_id) REFERENCES public."order"(id) ON DELETE SET NULL;


--
-- Name: delivery_zone delivery_zone_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.delivery_zone
    ADD CONSTRAINT delivery_zone_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: dining_area dining_area_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_area
    ADD CONSTRAINT dining_area_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: dining_session dining_session_closed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_session
    ADD CONSTRAINT dining_session_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: dining_session dining_session_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_session
    ADD CONSTRAINT dining_session_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: dining_session dining_session_opened_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_session
    ADD CONSTRAINT dining_session_opened_by_fkey FOREIGN KEY (opened_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: dining_session dining_session_table_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_session
    ADD CONSTRAINT dining_session_table_id_fkey FOREIGN KEY (table_id) REFERENCES public.dining_table(id) ON DELETE RESTRICT;


--
-- Name: dining_table dining_table_area_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_table
    ADD CONSTRAINT dining_table_area_id_fkey FOREIGN KEY (area_id) REFERENCES public.dining_area(id) ON DELETE SET NULL;


--
-- Name: dining_table dining_table_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dining_table
    ADD CONSTRAINT dining_table_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: external_channel_connection external_channel_connection_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_channel_connection
    ADD CONSTRAINT external_channel_connection_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: external_order_event external_order_event_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_order_event
    ADD CONSTRAINT external_order_event_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: external_product_map external_product_map_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_product_map
    ADD CONSTRAINT external_product_map_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: external_product_map external_product_map_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.external_product_map
    ADD CONSTRAINT external_product_map_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_item(id) ON DELETE CASCADE;


--
-- Name: financial_entry financial_entry_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_entry
    ADD CONSTRAINT financial_entry_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: financial_entry financial_entry_reference_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_entry
    ADD CONSTRAINT financial_entry_reference_order_id_fkey FOREIGN KEY (reference_order_id) REFERENCES public."order"(id) ON DELETE SET NULL;


--
-- Name: financial_entry financial_entry_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.financial_entry
    ADD CONSTRAINT financial_entry_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.supplier(id) ON DELETE SET NULL;


--
-- Name: inventory_movement inventory_movement_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movement
    ADD CONSTRAINT inventory_movement_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: inventory_movement inventory_movement_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movement
    ADD CONSTRAINT inventory_movement_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: inventory_movement inventory_movement_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movement
    ADD CONSTRAINT inventory_movement_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_item(id) ON DELETE CASCADE;


--
-- Name: inventory_movement inventory_movement_supplier_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.inventory_movement
    ADD CONSTRAINT inventory_movement_supplier_id_fkey FOREIGN KEY (supplier_id) REFERENCES public.supplier(id) ON DELETE SET NULL;


--
-- Name: menu_category menu_category_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_category
    ADD CONSTRAINT menu_category_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: menu_item menu_item_category_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item
    ADD CONSTRAINT menu_item_category_id_fkey FOREIGN KEY (category_id) REFERENCES public.menu_category(id) ON DELETE SET NULL;


--
-- Name: menu_item menu_item_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item
    ADD CONSTRAINT menu_item_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: menu_item_extra menu_item_extra_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_extra
    ADD CONSTRAINT menu_item_extra_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_item(id) ON DELETE CASCADE;


--
-- Name: menu_item_option_group menu_item_option_group_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_option_group
    ADD CONSTRAINT menu_item_option_group_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_item(id) ON DELETE CASCADE;


--
-- Name: menu_item_option_group menu_item_option_group_option_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_item_option_group
    ADD CONSTRAINT menu_item_option_group_option_group_id_fkey FOREIGN KEY (option_group_id) REFERENCES public.menu_option_group(id) ON DELETE CASCADE;


--
-- Name: menu_option_group menu_option_group_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_option_group
    ADD CONSTRAINT menu_option_group_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: menu_option_value menu_option_value_group_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.menu_option_value
    ADD CONSTRAINT menu_option_value_group_id_fkey FOREIGN KEY (group_id) REFERENCES public.menu_option_group(id) ON DELETE CASCADE;


--
-- Name: order order_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: order order_customer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES public.customer(id) ON DELETE SET NULL;


--
-- Name: order order_delivery_zone_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_delivery_zone_id_fkey FOREIGN KEY (delivery_zone_id) REFERENCES public.delivery_zone(id) ON DELETE SET NULL;


--
-- Name: order order_dining_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_dining_session_id_fkey FOREIGN KEY (dining_session_id) REFERENCES public.dining_session(id) ON DELETE SET NULL;


--
-- Name: order order_dining_table_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_dining_table_id_fkey FOREIGN KEY (dining_table_id) REFERENCES public.dining_table(id) ON DELETE SET NULL;


--
-- Name: order_feedback order_feedback_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_feedback
    ADD CONSTRAINT order_feedback_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: order_feedback order_feedback_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_feedback
    ADD CONSTRAINT order_feedback_order_id_fkey FOREIGN KEY (order_id) REFERENCES public."order"(id) ON DELETE CASCADE;


--
-- Name: order_item order_item_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_item
    ADD CONSTRAINT order_item_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_item(id) ON DELETE SET NULL;


--
-- Name: order_item order_item_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.order_item
    ADD CONSTRAINT order_item_order_id_fkey FOREIGN KEY (order_id) REFERENCES public."order"(id) ON DELETE CASCADE;


--
-- Name: order order_payment_received_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_payment_received_by_fkey FOREIGN KEY (payment_received_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: order order_rider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."order"
    ADD CONSTRAINT order_rider_id_fkey FOREIGN KEY (rider_id) REFERENCES public.rider(id) ON DELETE SET NULL;


--
-- Name: profiles profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.profiles
    ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: promotion_campaign promotion_campaign_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_campaign
    ADD CONSTRAINT promotion_campaign_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: promotion_campaign promotion_campaign_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_campaign
    ADD CONSTRAINT promotion_campaign_menu_item_id_fkey FOREIGN KEY (menu_item_id) REFERENCES public.menu_item(id) ON DELETE CASCADE;


--
-- Name: promotion_campaign promotion_campaign_reward_menu_item_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.promotion_campaign
    ADD CONSTRAINT promotion_campaign_reward_menu_item_id_fkey FOREIGN KEY (reward_menu_item_id) REFERENCES public.menu_item(id) ON DELETE CASCADE;


--
-- Name: rider rider_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rider
    ADD CONSTRAINT rider_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: supplier supplier_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.supplier
    ADD CONSTRAINT supplier_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: user_roles user_roles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_roles
    ADD CONSTRAINT user_roles_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;


--
-- Name: whatsapp_cart_session whatsapp_cart_session_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_cart_session
    ADD CONSTRAINT whatsapp_cart_session_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: whatsapp_contact_state whatsapp_contact_state_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_contact_state
    ADD CONSTRAINT whatsapp_contact_state_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: whatsapp_contact_state whatsapp_contact_state_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_contact_state
    ADD CONSTRAINT whatsapp_contact_state_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: whatsapp_instances whatsapp_instances_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: whatsapp_instances whatsapp_instances_connected_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_instances
    ADD CONSTRAINT whatsapp_instances_connected_by_fkey FOREIGN KEY (connected_by) REFERENCES auth.users(id) ON DELETE SET NULL;


--
-- Name: whatsapp_message whatsapp_message_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_message
    ADD CONSTRAINT whatsapp_message_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: whatsapp_message whatsapp_message_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_message
    ADD CONSTRAINT whatsapp_message_order_id_fkey FOREIGN KEY (order_id) REFERENCES public."order"(id) ON DELETE SET NULL;


--
-- Name: whatsapp_order_notification whatsapp_order_notification_company_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_order_notification
    ADD CONSTRAINT whatsapp_order_notification_company_id_fkey FOREIGN KEY (company_id) REFERENCES public.company(id) ON DELETE CASCADE;


--
-- Name: whatsapp_order_notification whatsapp_order_notification_message_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_order_notification
    ADD CONSTRAINT whatsapp_order_notification_message_id_fkey FOREIGN KEY (message_id) REFERENCES public.whatsapp_message(id) ON DELETE SET NULL;


--
-- Name: whatsapp_order_notification whatsapp_order_notification_order_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.whatsapp_order_notification
    ADD CONSTRAINT whatsapp_order_notification_order_id_fkey FOREIGN KEY (order_id) REFERENCES public."order"(id) ON DELETE CASCADE;


--
-- Name: abandoned_cart; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.abandoned_cart ENABLE ROW LEVEL SECURITY;

--
-- Name: abandoned_cart abandoned_cart_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY abandoned_cart_tenant_all ON public.abandoned_cart USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: app_config ac_select_super; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ac_select_super ON public.app_config FOR SELECT TO authenticated USING (public.is_super_admin());


--
-- Name: app_config ac_update_super; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ac_update_super ON public.app_config FOR UPDATE USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());


--
-- Name: app_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

--
-- Name: cash_movement; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cash_movement ENABLE ROW LEVEL SECURITY;

--
-- Name: cash_movement cash_movement_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cash_movement_tenant_all ON public.cash_movement USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: cash_session; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cash_session ENABLE ROW LEVEL SECURITY;

--
-- Name: cash_session cash_session_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cash_session_tenant_all ON public.cash_session USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: company co_delete_super; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY co_delete_super ON public.company FOR DELETE USING (public.is_super_admin());


--
-- Name: company co_select_anon_public; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY co_select_anon_public ON public.company FOR SELECT TO anon USING ((status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])));


--
-- Name: company co_select_member; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY co_select_member ON public.company FOR SELECT USING (((id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: company co_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY co_update_admin ON public.company FOR UPDATE TO authenticated USING ((((id = public.current_company_id()) AND (public.current_company_role() = 'admin'::public.app_role)) OR public.is_super_admin())) WITH CHECK ((((id = public.current_company_id()) AND (public.current_company_role() = 'admin'::public.app_role)) OR public.is_super_admin()));


--
-- Name: company; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.company ENABLE ROW LEVEL SECURITY;

--
-- Name: company_user; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.company_user ENABLE ROW LEVEL SECURITY;

--
-- Name: coupon; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.coupon ENABLE ROW LEVEL SECURITY;

--
-- Name: coupon coupon_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY coupon_tenant_all ON public.coupon USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: customer cs_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cs_cud ON public.customer USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: customer cs_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cs_select ON public.customer FOR SELECT USING (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: company_user cu_delete_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cu_delete_admin ON public.company_user FOR DELETE TO authenticated USING ((((company_id = public.current_company_id()) AND (public.current_company_role() = 'admin'::public.app_role)) OR public.is_super_admin()));


--
-- Name: company_user cu_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cu_select ON public.company_user FOR SELECT TO authenticated USING (((user_id = auth.uid()) OR ((company_id = public.current_company_id()) AND (public.current_company_role() = 'admin'::public.app_role)) OR public.is_super_admin()));


--
-- Name: company_user cu_update_admin; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY cu_update_admin ON public.company_user FOR UPDATE TO authenticated USING ((((company_id = public.current_company_id()) AND (public.current_company_role() = 'admin'::public.app_role)) OR public.is_super_admin())) WITH CHECK ((((company_id = public.current_company_id()) AND (public.current_company_role() = 'admin'::public.app_role)) OR public.is_super_admin()));


--
-- Name: customer; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;

--
-- Name: customer_wallet_ledger; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.customer_wallet_ledger ENABLE ROW LEVEL SECURITY;

--
-- Name: customer_wallet_ledger customer_wallet_ledger_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY customer_wallet_ledger_tenant_all ON public.customer_wallet_ledger USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: delivery_zone; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.delivery_zone ENABLE ROW LEVEL SECURITY;

--
-- Name: dining_area; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dining_area ENABLE ROW LEVEL SECURITY;

--
-- Name: dining_area dining_area_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dining_area_tenant_all ON public.dining_area USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: dining_session; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dining_session ENABLE ROW LEVEL SECURITY;

--
-- Name: dining_session dining_session_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dining_session_tenant_all ON public.dining_session USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: dining_table; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dining_table ENABLE ROW LEVEL SECURITY;

--
-- Name: dining_table dining_table_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dining_table_tenant_all ON public.dining_table USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: delivery_zone dz_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dz_cud ON public.delivery_zone USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: delivery_zone dz_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dz_select ON public.delivery_zone FOR SELECT USING (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: delivery_zone dz_select_anon; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY dz_select_anon ON public.delivery_zone FOR SELECT TO anon USING ((active AND (EXISTS ( SELECT 1
   FROM public.company c
  WHERE ((c.id = delivery_zone.company_id) AND (c.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])))))));


--
-- Name: external_channel_connection; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.external_channel_connection ENABLE ROW LEVEL SECURITY;

--
-- Name: external_channel_connection external_channel_connection_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY external_channel_connection_tenant_all ON public.external_channel_connection USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: external_order_event; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.external_order_event ENABLE ROW LEVEL SECURITY;

--
-- Name: external_order_event external_order_event_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY external_order_event_tenant_all ON public.external_order_event USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: external_product_map; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.external_product_map ENABLE ROW LEVEL SECURITY;

--
-- Name: external_product_map external_product_map_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY external_product_map_tenant_all ON public.external_product_map USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: financial_entry fe_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY fe_all ON public.financial_entry USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: financial_entry; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.financial_entry ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_movement; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.inventory_movement ENABLE ROW LEVEL SECURITY;

--
-- Name: inventory_movement inventory_movement_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY inventory_movement_tenant_all ON public.inventory_movement USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: menu_category mc_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mc_cud ON public.menu_category USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: menu_category mc_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mc_select ON public.menu_category FOR SELECT USING (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: menu_category mc_select_anon; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mc_select_anon ON public.menu_category FOR SELECT TO anon USING ((active AND (EXISTS ( SELECT 1
   FROM public.company c
  WHERE ((c.id = menu_category.company_id) AND (c.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])))))));


--
-- Name: menu_item_extra me_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY me_cud ON public.menu_item_extra USING ((EXISTS ( SELECT 1
   FROM public.menu_item m
  WHERE ((m.id = menu_item_extra.menu_item_id) AND ((m.company_id = public.current_company_id()) OR public.is_super_admin()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.menu_item m
  WHERE ((m.id = menu_item_extra.menu_item_id) AND ((m.company_id = public.current_company_id()) OR public.is_super_admin())))));


--
-- Name: menu_item_extra me_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY me_select ON public.menu_item_extra FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.menu_item m
  WHERE ((m.id = menu_item_extra.menu_item_id) AND ((m.company_id = public.current_company_id()) OR public.is_super_admin())))));


--
-- Name: menu_item_extra me_select_anon; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY me_select_anon ON public.menu_item_extra FOR SELECT TO anon USING ((EXISTS ( SELECT 1
   FROM (public.menu_item item
     JOIN public.company company ON ((company.id = item.company_id)))
  WHERE ((item.id = menu_item_extra.menu_item_id) AND (item.available = true) AND (company.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])) AND ((item.category_id IS NULL) OR (EXISTS ( SELECT 1
           FROM public.menu_category category
          WHERE ((category.id = item.category_id) AND (category.company_id = item.company_id) AND (category.active = true)))))))));


--
-- Name: menu_category; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_category ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_extra; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_extra ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_option_group; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_item_option_group ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_item_option_group menu_item_option_group_anon_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY menu_item_option_group_anon_select ON public.menu_item_option_group FOR SELECT TO anon USING ((EXISTS ( SELECT 1
   FROM ((public.menu_item item
     JOIN public.menu_option_group option_group ON (((option_group.id = menu_item_option_group.option_group_id) AND (option_group.company_id = item.company_id))))
     JOIN public.company company ON ((company.id = item.company_id)))
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND item.available AND (item.publication_status = 'published'::text) AND option_group.active AND (company.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status]))))));


--
-- Name: menu_item_option_group menu_item_option_group_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY menu_item_option_group_tenant_all ON public.menu_item_option_group USING ((EXISTS ( SELECT 1
   FROM public.menu_item item
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND ((item.company_id = public.current_company_id()) OR public.is_super_admin()))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM public.menu_item item
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND ((item.company_id = public.current_company_id()) OR public.is_super_admin())))) AND (EXISTS ( SELECT 1
   FROM (public.menu_item item
     JOIN public.menu_option_group option_group ON ((option_group.company_id = item.company_id)))
  WHERE ((item.id = menu_item_option_group.menu_item_id) AND (option_group.id = menu_item_option_group.option_group_id))))));


--
-- Name: menu_option_group; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_option_group ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_option_group menu_option_group_anon_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY menu_option_group_anon_select ON public.menu_option_group FOR SELECT TO anon USING ((active AND (EXISTS ( SELECT 1
   FROM public.company company
  WHERE ((company.id = menu_option_group.company_id) AND (company.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])))))));


--
-- Name: menu_option_group menu_option_group_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY menu_option_group_tenant_all ON public.menu_option_group USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: menu_option_value; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.menu_option_value ENABLE ROW LEVEL SECURITY;

--
-- Name: menu_option_value menu_option_value_anon_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY menu_option_value_anon_select ON public.menu_option_value FOR SELECT TO anon USING ((available AND (EXISTS ( SELECT 1
   FROM (public.menu_option_group option_group
     JOIN public.company company ON ((company.id = option_group.company_id)))
  WHERE ((option_group.id = menu_option_value.group_id) AND option_group.active AND (company.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])))))));


--
-- Name: menu_option_value menu_option_value_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY menu_option_value_tenant_all ON public.menu_option_value USING ((EXISTS ( SELECT 1
   FROM public.menu_option_group option_group
  WHERE ((option_group.id = menu_option_value.group_id) AND ((option_group.company_id = public.current_company_id()) OR public.is_super_admin()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.menu_option_group option_group
  WHERE ((option_group.id = menu_option_value.group_id) AND ((option_group.company_id = public.current_company_id()) OR public.is_super_admin())))));


--
-- Name: menu_item mi_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mi_cud ON public.menu_item USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: menu_item mi_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mi_select ON public.menu_item FOR SELECT USING (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: menu_item mi_select_anon; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY mi_select_anon ON public.menu_item FOR SELECT TO anon USING ((available AND (publication_status = 'published'::text) AND (EXISTS ( SELECT 1
   FROM public.company company
  WHERE ((company.id = menu_item.company_id) AND (company.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])))))));


--
-- Name: order_item oi_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY oi_cud ON public.order_item USING ((EXISTS ( SELECT 1
   FROM public."order" o
  WHERE ((o.id = order_item.order_id) AND ((o.company_id = public.current_company_id()) OR public.is_super_admin()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public."order" o
  WHERE ((o.id = order_item.order_id) AND ((o.company_id = public.current_company_id()) OR public.is_super_admin())))));


--
-- Name: order_item oi_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY oi_select ON public.order_item FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public."order" o
  WHERE ((o.id = order_item.order_id) AND ((o.company_id = public.current_company_id()) OR public.is_super_admin())))));


--
-- Name: order or_cud; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY or_cud ON public."order" USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: order or_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY or_select ON public."order" FOR SELECT USING (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: order; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public."order" ENABLE ROW LEVEL SECURITY;

--
-- Name: order_feedback; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_feedback ENABLE ROW LEVEL SECURITY;

--
-- Name: order_feedback order_feedback_tenant_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY order_feedback_tenant_select ON public.order_feedback FOR SELECT USING (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: order_item; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.order_item ENABLE ROW LEVEL SECURITY;

--
-- Name: profiles p_insert_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_insert_self ON public.profiles FOR INSERT WITH CHECK ((user_id = auth.uid()));


--
-- Name: profiles p_select_self_or_super; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_select_self_or_super ON public.profiles FOR SELECT USING (((user_id = auth.uid()) OR public.is_super_admin()));


--
-- Name: profiles p_update_self; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_update_self ON public.profiles FOR UPDATE USING (((user_id = auth.uid()) OR public.is_super_admin()));


--
-- Name: profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: promotion_campaign; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.promotion_campaign ENABLE ROW LEVEL SECURITY;

--
-- Name: promotion_campaign promotion_campaign_anon_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY promotion_campaign_anon_select ON public.promotion_campaign FOR SELECT TO anon USING ((active AND (EXISTS ( SELECT 1
   FROM public.company c
  WHERE ((c.id = promotion_campaign.company_id) AND (c.status = ANY (ARRAY['trial'::public.company_status, 'active'::public.company_status])))))));


--
-- Name: promotion_campaign promotion_campaign_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY promotion_campaign_tenant_all ON public.promotion_campaign USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: public_api_rate_limit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.public_api_rate_limit ENABLE ROW LEVEL SECURITY;

--
-- Name: rider rd_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY rd_all ON public.rider USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: rider; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.rider ENABLE ROW LEVEL SECURITY;

--
-- Name: supplier; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.supplier ENABLE ROW LEVEL SECURITY;

--
-- Name: supplier supplier_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY supplier_tenant_all ON public.supplier USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: user_roles ur_delete_super; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ur_delete_super ON public.user_roles FOR DELETE USING (public.is_super_admin());


--
-- Name: user_roles ur_insert_super; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ur_insert_super ON public.user_roles FOR INSERT TO authenticated WITH CHECK (public.is_super_admin());


--
-- Name: user_roles ur_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY ur_select ON public.user_roles FOR SELECT USING (((user_id = auth.uid()) OR public.is_super_admin()));


--
-- Name: user_roles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

--
-- Name: whatsapp_cart_session; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_cart_session ENABLE ROW LEVEL SECURITY;

--
-- Name: whatsapp_cart_session whatsapp_cart_session_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY whatsapp_cart_session_tenant_all ON public.whatsapp_cart_session USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: whatsapp_contact_state; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_contact_state ENABLE ROW LEVEL SECURITY;

--
-- Name: whatsapp_contact_state whatsapp_contact_state_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY whatsapp_contact_state_tenant_all ON public.whatsapp_contact_state USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: whatsapp_instances; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_instances ENABLE ROW LEVEL SECURITY;

--
-- Name: whatsapp_instances whatsapp_instances_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY whatsapp_instances_tenant_all ON public.whatsapp_instances USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: whatsapp_message; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_message ENABLE ROW LEVEL SECURITY;

--
-- Name: whatsapp_message whatsapp_message_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY whatsapp_message_tenant_all ON public.whatsapp_message USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: whatsapp_order_notification; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.whatsapp_order_notification ENABLE ROW LEVEL SECURITY;

--
-- Name: whatsapp_order_notification whatsapp_order_notification_tenant_all; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY whatsapp_order_notification_tenant_all ON public.whatsapp_order_notification USING (((company_id = public.current_company_id()) OR public.is_super_admin())) WITH CHECK (((company_id = public.current_company_id()) OR public.is_super_admin()));


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA public TO postgres;
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON SCHEMA public TO service_role;


--
-- Name: FUNCTION adjust_inventory_v1(_menu_item_id uuid, _new_quantity numeric, _reason text, _notes text, _supplier_id uuid, _unit_cost numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.adjust_inventory_v1(_menu_item_id uuid, _new_quantity numeric, _reason text, _notes text, _supplier_id uuid, _unit_cost numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.adjust_inventory_v1(_menu_item_id uuid, _new_quantity numeric, _reason text, _notes text, _supplier_id uuid, _unit_cost numeric) TO authenticated;
GRANT ALL ON FUNCTION public.adjust_inventory_v1(_menu_item_id uuid, _new_quantity numeric, _reason text, _notes text, _supplier_id uuid, _unit_cost numeric) TO service_role;


--
-- Name: FUNCTION apply_delivery_v27_pricing_v1(_order_id uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apply_delivery_v27_pricing_v1(_order_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_delivery_v27_pricing_v1(_order_id uuid) TO authenticated;
GRANT ALL ON FUNCTION public.apply_delivery_v27_pricing_v1(_order_id uuid) TO service_role;


--
-- Name: FUNCTION apply_order_inventory_delta_v1(_company_id uuid, _menu_item_id uuid, _delta numeric, _reason text, _notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.apply_order_inventory_delta_v1(_company_id uuid, _menu_item_id uuid, _delta numeric, _reason text, _notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.apply_order_inventory_delta_v1(_company_id uuid, _menu_item_id uuid, _delta numeric, _reason text, _notes text) TO authenticated;
GRANT ALL ON FUNCTION public.apply_order_inventory_delta_v1(_company_id uuid, _menu_item_id uuid, _delta numeric, _reason text, _notes text) TO service_role;


--
-- Name: FUNCTION attach_internal_order_customer_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.attach_internal_order_customer_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.attach_internal_order_customer_v1() TO authenticated;
GRANT ALL ON FUNCTION public.attach_internal_order_customer_v1() TO service_role;


--
-- Name: FUNCTION bootstrap_super_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.bootstrap_super_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.bootstrap_super_admin() TO authenticated;
GRANT ALL ON FUNCTION public.bootstrap_super_admin() TO service_role;


--
-- Name: FUNCTION close_cash_session_v1(_cash_session_id uuid, _counted_amount numeric, _notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_cash_session_v1(_cash_session_id uuid, _counted_amount numeric, _notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_cash_session_v1(_cash_session_id uuid, _counted_amount numeric, _notes text) TO authenticated;
GRANT ALL ON FUNCTION public.close_cash_session_v1(_cash_session_id uuid, _counted_amount numeric, _notes text) TO service_role;


--
-- Name: FUNCTION close_dining_session_v1(_session_id uuid, _payment_method text, _payment_notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.close_dining_session_v1(_session_id uuid, _payment_method text, _payment_notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_dining_session_v1(_session_id uuid, _payment_method text, _payment_notes text) TO authenticated;
GRANT ALL ON FUNCTION public.close_dining_session_v1(_session_id uuid, _payment_method text, _payment_notes text) TO service_role;


--
-- Name: FUNCTION consume_public_rate_limit_v1(_scope text, _key_hash text, _limit integer, _window_seconds integer); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.consume_public_rate_limit_v1(_scope text, _key_hash text, _limit integer, _window_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.consume_public_rate_limit_v1(_scope text, _key_hash text, _limit integer, _window_seconds integer) TO authenticated;
GRANT ALL ON FUNCTION public.consume_public_rate_limit_v1(_scope text, _key_hash text, _limit integer, _window_seconds integer) TO service_role;


--
-- Name: FUNCTION create_own_company_v1(_name text, _desired_slug text, _phone text, _cnpj text, _primary_color text, _logo_url text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_own_company_v1(_name text, _desired_slug text, _phone text, _cnpj text, _primary_color text, _logo_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_own_company_v1(_name text, _desired_slug text, _phone text, _cnpj text, _primary_color text, _logo_url text) TO authenticated;
GRANT ALL ON FUNCTION public.create_own_company_v1(_name text, _desired_slug text, _phone text, _cnpj text, _primary_color text, _logo_url text) TO service_role;


--
-- Name: FUNCTION create_public_order_v2(_slug text, _customer_name text, _customer_phone text, _customer_address text, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_public_order_v2(_slug text, _customer_name text, _customer_phone text, _customer_address text, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_public_order_v2(_slug text, _customer_name text, _customer_phone text, _customer_address text, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_public_order_v2(_slug text, _customer_name text, _customer_phone text, _customer_address text, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) TO service_role;


--
-- Name: FUNCTION create_public_order_v3(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_public_order_v3(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_public_order_v3(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_public_order_v3(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) TO service_role;


--
-- Name: FUNCTION create_public_order_v4(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_public_order_v4(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_public_order_v4(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_public_order_v4(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb) TO service_role;


--
-- Name: FUNCTION create_public_order_v5(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_public_order_v5(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_public_order_v5(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) TO authenticated;
GRANT ALL ON FUNCTION public.create_public_order_v5(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) TO service_role;


--
-- Name: FUNCTION create_public_order_v6(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_public_order_v6(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_public_order_v6(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) TO authenticated;
GRANT ALL ON FUNCTION public.create_public_order_v6(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean) TO service_role;


--
-- Name: FUNCTION create_public_table_order_v1(_slug text, _qr_token uuid, _customer_name text, _customer_phone text, _payment_method text, _notes text, _client_token uuid, _lines jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_public_table_order_v1(_slug text, _qr_token uuid, _customer_name text, _customer_phone text, _payment_method text, _notes text, _client_token uuid, _lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_public_table_order_v1(_slug text, _qr_token uuid, _customer_name text, _customer_phone text, _payment_method text, _notes text, _client_token uuid, _lines jsonb) TO service_role;


--
-- Name: FUNCTION create_staff_order_v1(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_staff_order_v1(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_staff_order_v1(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_staff_order_v1(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) TO service_role;


--
-- Name: FUNCTION create_staff_order_v2(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.create_staff_order_v2(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_staff_order_v2(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.create_staff_order_v2(_order_type text, _customer_name text, _customer_phone text, _dining_table_id uuid, _guest_count integer, _attendant_name text, _payment_method text, _notes text, _lines jsonb) TO service_role;


--
-- Name: FUNCTION credit_order_cashback_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.credit_order_cashback_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.credit_order_cashback_v1() TO authenticated;
GRANT ALL ON FUNCTION public.credit_order_cashback_v1() TO service_role;


--
-- Name: FUNCTION current_company_id(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.current_company_id() FROM PUBLIC;
GRANT ALL ON FUNCTION public.current_company_id() TO authenticated;
GRANT ALL ON FUNCTION public.current_company_id() TO service_role;
GRANT ALL ON FUNCTION public.current_company_id() TO anon;


--
-- Name: FUNCTION current_company_role(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.current_company_role() FROM PUBLIC;
GRANT ALL ON FUNCTION public.current_company_role() TO authenticated;
GRANT ALL ON FUNCTION public.current_company_role() TO service_role;


--
-- Name: FUNCTION delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric) TO authenticated;
GRANT ALL ON FUNCTION public.delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric) TO service_role;
GRANT ALL ON FUNCTION public.delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric) TO anon;


--
-- Name: FUNCTION get_public_table_v1(_slug text, _qr_token uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.get_public_table_v1(_slug text, _qr_token uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.get_public_table_v1(_slug text, _qr_token uuid) TO anon;
GRANT ALL ON FUNCTION public.get_public_table_v1(_slug text, _qr_token uuid) TO authenticated;
GRANT ALL ON FUNCTION public.get_public_table_v1(_slug text, _qr_token uuid) TO service_role;


--
-- Name: FUNCTION handle_new_user(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC;
GRANT ALL ON FUNCTION public.handle_new_user() TO authenticated;
GRANT ALL ON FUNCTION public.handle_new_user() TO service_role;


--
-- Name: FUNCTION has_role(_user_id uuid, _role public.app_role); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) FROM PUBLIC;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO authenticated;
GRANT ALL ON FUNCTION public.has_role(_user_id uuid, _role public.app_role) TO service_role;


--
-- Name: FUNCTION is_super_admin(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_super_admin() TO authenticated;
GRANT ALL ON FUNCTION public.is_super_admin() TO service_role;
GRANT ALL ON FUNCTION public.is_super_admin() TO anon;


--
-- Name: FUNCTION open_cash_session_v1(_opening_amount numeric, _notes text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.open_cash_session_v1(_opening_amount numeric, _notes text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.open_cash_session_v1(_opening_amount numeric, _notes text) TO authenticated;
GRANT ALL ON FUNCTION public.open_cash_session_v1(_opening_amount numeric, _notes text) TO service_role;


--
-- Name: FUNCTION protect_last_company_admin_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.protect_last_company_admin_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.protect_last_company_admin_v1() TO authenticated;
GRANT ALL ON FUNCTION public.protect_last_company_admin_v1() TO service_role;
GRANT ALL ON FUNCTION public.protect_last_company_admin_v1() TO anon;


--
-- Name: FUNCTION quote_delivery_radius_v1(_slug text, _latitude numeric, _longitude numeric); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.quote_delivery_radius_v1(_slug text, _latitude numeric, _longitude numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION public.quote_delivery_radius_v1(_slug text, _latitude numeric, _longitude numeric) TO authenticated;
GRANT ALL ON FUNCTION public.quote_delivery_radius_v1(_slug text, _latitude numeric, _longitude numeric) TO service_role;


--
-- Name: FUNCTION register_cash_movement_v1(_cash_session_id uuid, _movement_type text, _direction text, _amount numeric, _description text, _payment_method text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.register_cash_movement_v1(_cash_session_id uuid, _movement_type text, _direction text, _amount numeric, _description text, _payment_method text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.register_cash_movement_v1(_cash_session_id uuid, _movement_type text, _direction text, _amount numeric, _description text, _payment_method text) TO authenticated;
GRANT ALL ON FUNCTION public.register_cash_movement_v1(_cash_session_id uuid, _movement_type text, _direction text, _amount numeric, _description text, _payment_method text) TO service_role;


--
-- Name: FUNCTION replace_unmapped_ifood_order_items_v1(_order_id uuid, _items jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.replace_unmapped_ifood_order_items_v1(_order_id uuid, _items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.replace_unmapped_ifood_order_items_v1(_order_id uuid, _items jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.replace_unmapped_ifood_order_items_v1(_order_id uuid, _items jsonb) TO service_role;


--
-- Name: FUNCTION reserve_order_item_inventory_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.reserve_order_item_inventory_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.reserve_order_item_inventory_v1() TO authenticated;
GRANT ALL ON FUNCTION public.reserve_order_item_inventory_v1() TO service_role;


--
-- Name: FUNCTION restaurant_open_at(_hours jsonb, _moment timestamp with time zone, _timezone text); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.restaurant_open_at(_hours jsonb, _moment timestamp with time zone, _timezone text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.restaurant_open_at(_hours jsonb, _moment timestamp with time zone, _timezone text) TO authenticated;
GRANT ALL ON FUNCTION public.restaurant_open_at(_hours jsonb, _moment timestamp with time zone, _timezone text) TO service_role;


--
-- Name: FUNCTION restore_cancelled_order_inventory_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.restore_cancelled_order_inventory_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.restore_cancelled_order_inventory_v1() TO authenticated;
GRANT ALL ON FUNCTION public.restore_cancelled_order_inventory_v1() TO service_role;


--
-- Name: FUNCTION rollback_cancelled_order_customer_metrics_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.rollback_cancelled_order_customer_metrics_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.rollback_cancelled_order_customer_metrics_v1() TO authenticated;
GRANT ALL ON FUNCTION public.rollback_cancelled_order_customer_metrics_v1() TO service_role;


--
-- Name: FUNCTION sales_intelligence_v1(_date_from date, _date_to date); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sales_intelligence_v1(_date_from date, _date_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sales_intelligence_v1(_date_from date, _date_to date) TO authenticated;
GRANT ALL ON FUNCTION public.sales_intelligence_v1(_date_from date, _date_to date) TO service_role;


--
-- Name: FUNCTION save_menu_item_option_assignments_v1(_menu_item_id uuid, _group_ids uuid[]); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_menu_item_option_assignments_v1(_menu_item_id uuid, _group_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_menu_item_option_assignments_v1(_menu_item_id uuid, _group_ids uuid[]) TO authenticated;
GRANT ALL ON FUNCTION public.save_menu_item_option_assignments_v1(_menu_item_id uuid, _group_ids uuid[]) TO service_role;


--
-- Name: FUNCTION save_menu_option_group_v1(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _values jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_menu_option_group_v1(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _values jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_menu_option_group_v1(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _values jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.save_menu_option_group_v1(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _values jsonb) TO service_role;


--
-- Name: FUNCTION save_menu_option_group_v2(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _group_kind text, _pricing_strategy text, _values jsonb); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.save_menu_option_group_v2(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _group_kind text, _pricing_strategy text, _values jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_menu_option_group_v2(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _group_kind text, _pricing_strategy text, _values jsonb) TO authenticated;
GRANT ALL ON FUNCTION public.save_menu_option_group_v2(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _group_kind text, _pricing_strategy text, _values jsonb) TO service_role;


--
-- Name: FUNCTION set_updated_at(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_updated_at() TO authenticated;
GRANT ALL ON FUNCTION public.set_updated_at() TO service_role;


--
-- Name: FUNCTION sync_order_financials_v1(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.sync_order_financials_v1() FROM PUBLIC;
GRANT ALL ON FUNCTION public.sync_order_financials_v1() TO authenticated;
GRANT ALL ON FUNCTION public.sync_order_financials_v1() TO service_role;


--
-- Name: TABLE abandoned_cart; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.abandoned_cart TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.abandoned_cart TO service_role;


--
-- Name: TABLE app_config; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.app_config TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.app_config TO service_role;


--
-- Name: TABLE cash_movement; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cash_movement TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cash_movement TO service_role;


--
-- Name: TABLE cash_session; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cash_session TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cash_session TO service_role;


--
-- Name: TABLE company; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.company TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.company TO service_role;


--
-- Name: COLUMN company.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.company TO anon;


--
-- Name: COLUMN company.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.company TO anon;
GRANT UPDATE(name) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.slug; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(slug) ON TABLE public.company TO anon;
GRANT UPDATE(slug) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.cnpj; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(cnpj) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.email; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(email) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.telefone; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(telefone) ON TABLE public.company TO anon;
GRANT UPDATE(telefone) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.whatsapp; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(whatsapp) ON TABLE public.company TO anon;
GRANT UPDATE(whatsapp) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.endereco; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(endereco) ON TABLE public.company TO anon;
GRANT UPDATE(endereco) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.logo_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(logo_url) ON TABLE public.company TO anon;
GRANT UPDATE(logo_url) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.cor_primaria; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(cor_primaria) ON TABLE public.company TO anon;
GRANT UPDATE(cor_primaria) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(status) ON TABLE public.company TO anon;


--
-- Name: COLUMN company.business_hours; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(business_hours) ON TABLE public.company TO anon;
GRANT UPDATE(business_hours) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.delivery_fee; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(delivery_fee) ON TABLE public.company TO anon;
GRANT UPDATE(delivery_fee) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.min_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(min_order) ON TABLE public.company TO anon;
GRANT UPDATE(min_order) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.timezone; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(timezone) ON TABLE public.company TO anon;


--
-- Name: COLUMN company.menu_banner_text; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(menu_banner_text) ON TABLE public.company TO anon;
GRANT UPDATE(menu_banner_text) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.menu_banner_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(menu_banner_url) ON TABLE public.company TO anon;
GRANT UPDATE(menu_banner_url) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.satisfaction_enabled; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(satisfaction_enabled) ON TABLE public.company TO anon;
GRANT UPDATE(satisfaction_enabled) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.cor_secundaria; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(cor_secundaria) ON TABLE public.company TO anon;
GRANT UPDATE(cor_secundaria) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.cor_destaque; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(cor_destaque) ON TABLE public.company TO anon;
GRANT UPDATE(cor_destaque) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.descricao_curta; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(descricao_curta) ON TABLE public.company TO anon;
GRANT UPDATE(descricao_curta) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.payment_methods; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(payment_methods) ON TABLE public.company TO anon;
GRANT UPDATE(payment_methods) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.service_modes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(service_modes) ON TABLE public.company TO anon;
GRANT UPDATE(service_modes) ON TABLE public.company TO authenticated;


--
-- Name: COLUMN company.operation_settings; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(operation_settings) ON TABLE public.company TO anon;
GRANT UPDATE(operation_settings) ON TABLE public.company TO authenticated;


--
-- Name: TABLE company_user; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,DELETE ON TABLE public.company_user TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.company_user TO service_role;


--
-- Name: COLUMN company_user.nome; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(nome) ON TABLE public.company_user TO authenticated;


--
-- Name: COLUMN company_user.role; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(role) ON TABLE public.company_user TO authenticated;


--
-- Name: COLUMN company_user.ativo; Type: ACL; Schema: public; Owner: -
--

GRANT UPDATE(ativo) ON TABLE public.company_user TO authenticated;


--
-- Name: TABLE coupon; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.coupon TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.coupon TO service_role;


--
-- Name: TABLE customer; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.customer TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.customer TO service_role;


--
-- Name: TABLE customer_wallet_ledger; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.customer_wallet_ledger TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.customer_wallet_ledger TO service_role;


--
-- Name: TABLE delivery_zone; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.delivery_zone TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.delivery_zone TO service_role;


--
-- Name: COLUMN delivery_zone.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.company_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(company_id) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.delivery_fee; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(delivery_fee) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.min_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(min_order) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.eta_minutes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(eta_minutes) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.active; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(active) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.city; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(city) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.region; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(region) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.sort_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sort_order) ON TABLE public.delivery_zone TO anon;


--
-- Name: COLUMN delivery_zone.zone_type; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(zone_type) ON TABLE public.delivery_zone TO anon;


--
-- Name: TABLE dining_area; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dining_area TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dining_area TO service_role;


--
-- Name: TABLE dining_session; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dining_session TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dining_session TO service_role;


--
-- Name: TABLE dining_table; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dining_table TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dining_table TO service_role;


--
-- Name: TABLE external_channel_connection; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.external_channel_connection TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.external_channel_connection TO service_role;


--
-- Name: TABLE external_order_event; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.external_order_event TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.external_order_event TO service_role;


--
-- Name: TABLE external_product_map; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.external_product_map TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.external_product_map TO service_role;


--
-- Name: TABLE financial_entry; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.financial_entry TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.financial_entry TO service_role;


--
-- Name: TABLE inventory_movement; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.inventory_movement TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.inventory_movement TO service_role;


--
-- Name: TABLE menu_category; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_category TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_category TO service_role;


--
-- Name: COLUMN menu_category.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.menu_category TO anon;


--
-- Name: COLUMN menu_category.company_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(company_id) ON TABLE public.menu_category TO anon;


--
-- Name: COLUMN menu_category.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.menu_category TO anon;


--
-- Name: COLUMN menu_category.sort_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sort_order) ON TABLE public.menu_category TO anon;


--
-- Name: COLUMN menu_category.active; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(active) ON TABLE public.menu_category TO anon;


--
-- Name: TABLE menu_item; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_item TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_item TO service_role;


--
-- Name: COLUMN menu_item.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.company_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(company_id) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.category_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(category_id) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.description; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(description) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.price; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(price) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.image_url; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(image_url) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.available; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(available) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.featured; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(featured) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.dietary_tags; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(dietary_tags) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.original_price; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(original_price) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.promotion_label; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(promotion_label) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.is_combo; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(is_combo) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.publication_status; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(publication_status) ON TABLE public.menu_item TO anon;


--
-- Name: COLUMN menu_item.sort_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sort_order) ON TABLE public.menu_item TO anon;


--
-- Name: TABLE menu_item_extra; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_item_extra TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_item_extra TO service_role;


--
-- Name: COLUMN menu_item_extra.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.menu_item_extra TO anon;


--
-- Name: COLUMN menu_item_extra.menu_item_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(menu_item_id) ON TABLE public.menu_item_extra TO anon;


--
-- Name: COLUMN menu_item_extra.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.menu_item_extra TO anon;


--
-- Name: COLUMN menu_item_extra.price; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(price) ON TABLE public.menu_item_extra TO anon;


--
-- Name: COLUMN menu_item_extra.max_qty; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(max_qty) ON TABLE public.menu_item_extra TO anon;


--
-- Name: TABLE menu_item_option_group; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_item_option_group TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_item_option_group TO service_role;


--
-- Name: COLUMN menu_item_option_group.menu_item_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(menu_item_id) ON TABLE public.menu_item_option_group TO anon;


--
-- Name: COLUMN menu_item_option_group.option_group_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(option_group_id) ON TABLE public.menu_item_option_group TO anon;


--
-- Name: COLUMN menu_item_option_group.sort_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sort_order) ON TABLE public.menu_item_option_group TO anon;


--
-- Name: TABLE menu_option_group; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_option_group TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_option_group TO service_role;


--
-- Name: COLUMN menu_option_group.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.company_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(company_id) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.description; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(description) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.min_choices; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(min_choices) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.max_choices; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(max_choices) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.sort_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sort_order) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.active; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(active) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.group_kind; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(group_kind) ON TABLE public.menu_option_group TO anon;


--
-- Name: COLUMN menu_option_group.pricing_strategy; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(pricing_strategy) ON TABLE public.menu_option_group TO anon;


--
-- Name: TABLE menu_option_value; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_option_value TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.menu_option_value TO service_role;


--
-- Name: COLUMN menu_option_value.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.menu_option_value TO anon;


--
-- Name: COLUMN menu_option_value.group_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(group_id) ON TABLE public.menu_option_value TO anon;


--
-- Name: COLUMN menu_option_value.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.menu_option_value TO anon;


--
-- Name: COLUMN menu_option_value.price_delta; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(price_delta) ON TABLE public.menu_option_value TO anon;


--
-- Name: COLUMN menu_option_value.max_qty; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(max_qty) ON TABLE public.menu_option_value TO anon;


--
-- Name: COLUMN menu_option_value.sort_order; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(sort_order) ON TABLE public.menu_option_value TO anon;


--
-- Name: COLUMN menu_option_value.available; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(available) ON TABLE public.menu_option_value TO anon;


--
-- Name: TABLE "order"; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public."order" TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public."order" TO service_role;


--
-- Name: TABLE order_feedback; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.order_feedback TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.order_feedback TO service_role;


--
-- Name: TABLE order_item; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.order_item TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.order_item TO service_role;


--
-- Name: TABLE profiles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.profiles TO service_role;


--
-- Name: TABLE promotion_campaign; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.promotion_campaign TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.promotion_campaign TO service_role;


--
-- Name: COLUMN promotion_campaign.id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(id) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.company_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(company_id) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.name; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(name) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.promotion_type; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(promotion_type) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.menu_item_id; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(menu_item_id) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.promotional_price; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(promotional_price) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.weekdays; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(weekdays) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.daily_start; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(daily_start) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.daily_end; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(daily_end) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.starts_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(starts_at) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.ends_at; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(ends_at) ON TABLE public.promotion_campaign TO anon;


--
-- Name: COLUMN promotion_campaign.active; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT(active) ON TABLE public.promotion_campaign TO anon;


--
-- Name: TABLE public_api_rate_limit; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.public_api_rate_limit TO service_role;


--
-- Name: TABLE rider; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.rider TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.rider TO service_role;


--
-- Name: TABLE supplier; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.supplier TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.supplier TO service_role;


--
-- Name: TABLE user_roles; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.user_roles TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.user_roles TO service_role;


--
-- Name: TABLE whatsapp_cart_session; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_cart_session TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_cart_session TO service_role;


--
-- Name: TABLE whatsapp_contact_state; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_contact_state TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_contact_state TO service_role;


--
-- Name: TABLE whatsapp_instances; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_instances TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_instances TO service_role;


--
-- Name: TABLE whatsapp_message; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_message TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_message TO service_role;


--
-- Name: TABLE whatsapp_order_notification; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_order_notification TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.whatsapp_order_notification TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON FUNCTIONS TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- Name: DEFAULT PRIVILEGES FOR TABLES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO service_role;


--
-- PostgreSQL database dump complete
--

\unrestrict jtQgOrl32aQtJNNDJMBuDVhRfHnyWz4FuR9lDabr09usctGDJQacUpZczRLjfYn

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
