-- 20261023183000_foodcontrol_prepilot_hardening
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

DROP POLICY IF EXISTS co_insert_auth ON public.company;

DROP POLICY IF EXISTS cu_insert ON public.company_user;

CREATE TABLE IF NOT EXISTS public.public_api_rate_limit (
  scope text NOT NULL,
  key_hash text NOT NULL,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  hits integer NOT NULL DEFAULT 0,
  CONSTRAINT public_api_rate_limit_hits_check CHECK ((hits >= 0)),
  CONSTRAINT public_api_rate_limit_key_hash_check CHECK ((char_length(key_hash) = 64)),
  CONSTRAINT public_api_rate_limit_scope_check CHECK (((char_length(scope) >= 2) AND (char_length(scope) <= 80))),
  CONSTRAINT public_api_rate_limit_pkey PRIMARY KEY(scope, key_hash)
);

REVOKE ALL PRIVILEGES ON TABLE public.public_api_rate_limit FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.public_api_rate_limit FROM authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.public_api_rate_limit FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.public_api_rate_limit TO service_role;

ALTER TABLE public.public_api_rate_limit ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_public_rate_limit_v1(_scope text, _key_hash text, _limit integer, _window_seconds integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.consume_public_rate_limit_v1(text, text, integer, integer) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.consume_public_rate_limit_v1(text, text, integer, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.create_own_company_v1(_name text, _desired_slug text, _phone text DEFAULT NULL::text, _cnpj text DEFAULT NULL::text, _primary_color text DEFAULT '#EF4444'::text, _logo_url text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, slug text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.create_own_company_v1(text, text, text, text, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_own_company_v1(text, text, text, text, text, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.create_own_company_v1(text, text, text, text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.create_public_order_v6(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.create_public_order_v6(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb, text, numeric, numeric, numeric, boolean, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_public_order_v6(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb, text, numeric, numeric, numeric, boolean, boolean) TO service_role;

REVOKE INSERT, UPDATE, DELETE ON TABLE public.company FROM authenticated;

GRANT UPDATE (business_hours, cnpj, cor_destaque, cor_primaria, cor_secundaria, delivery_fee, descricao_curta, email, endereco, logo_url, menu_banner_text, menu_banner_url, min_order, name, operation_settings, payment_methods, satisfaction_enabled, service_modes, slug, telefone, whatsapp) ON TABLE public.company TO authenticated;
