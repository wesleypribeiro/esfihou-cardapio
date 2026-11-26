-- 20261023120000_foodcontrol_delivery_v27
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

ALTER TABLE public.app_config ADD COLUMN IF NOT EXISTS ai_ordering_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.app_config ADD COLUMN IF NOT EXISTS ai_ordering_model text NOT NULL DEFAULT 'gpt-5-mini'::text;

ALTER TABLE public.app_config ADD COLUMN IF NOT EXISTS ai_ordering_prompt text NOT NULL DEFAULT 'Atenda com objetividade, confirme cada item e nunca invente produtos, preços, taxas ou prazo.'::text;

ALTER TABLE public.app_config ADD COLUMN IF NOT EXISTS ai_ordering_max_turns integer NOT NULL DEFAULT 12;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS delivery_latitude numeric;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS delivery_longitude numeric;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS delivery_distance_km numeric;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS external_order_id text;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS external_payload jsonb;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS promotion_discount numeric NOT NULL DEFAULT 0;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS cashback_earned numeric NOT NULL DEFAULT 0;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS cashback_redeemed numeric NOT NULL DEFAULT 0;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS pricing_version integer NOT NULL DEFAULT 4;

DO $$ BEGIN ALTER TABLE public."order" ADD CONSTRAINT order_delivery_distance_check CHECK (((delivery_distance_km IS NULL) OR ((delivery_distance_km >= (0)::numeric) AND (delivery_distance_km <= (200)::numeric)))) NOT VALID; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.delivery_zone ADD COLUMN IF NOT EXISTS zone_type text NOT NULL DEFAULT 'neighborhood'::text;

ALTER TABLE public.delivery_zone ADD COLUMN IF NOT EXISTS center_latitude numeric;

ALTER TABLE public.delivery_zone ADD COLUMN IF NOT EXISTS center_longitude numeric;

ALTER TABLE public.delivery_zone ADD COLUMN IF NOT EXISTS radius_km numeric;

ALTER TABLE public.whatsapp_instances ADD COLUMN IF NOT EXISTS ai_ordering_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.whatsapp_instances ADD COLUMN IF NOT EXISTS recovery_enabled boolean NOT NULL DEFAULT false;

ALTER TABLE public.whatsapp_instances ADD COLUMN IF NOT EXISTS recovery_delay_minutes integer NOT NULL DEFAULT 45;

ALTER TABLE public.whatsapp_instances ADD COLUMN IF NOT EXISTS recovery_message text NOT NULL DEFAULT 'Oi, {cliente}! Seu carrinho no {restaurante} ficou salvo. Continue por aqui: {link}'::text;

ALTER TABLE public.menu_option_group ADD COLUMN IF NOT EXISTS group_kind text NOT NULL DEFAULT 'standard'::text;

ALTER TABLE public.menu_option_group ADD COLUMN IF NOT EXISTS pricing_strategy text NOT NULL DEFAULT 'sum'::text;

DO $$ BEGIN ALTER TABLE public.menu_option_group ADD CONSTRAINT menu_option_group_kind_check CHECK (group_kind IN ('standard', 'pizza_size', 'pizza_flavor', 'pizza_crust')) NOT VALID; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE public.menu_option_group ADD CONSTRAINT menu_option_group_pricing_check CHECK (pricing_strategy IN ('sum', 'highest')) NOT VALID; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.abandoned_cart (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  public_token uuid NOT NULL DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  phone_number text NOT NULL,
  cart jsonb NOT NULL,
  subtotal numeric NOT NULL,
  status text NOT NULL DEFAULT 'active'::text,
  recovery_due_at timestamptz NOT NULL,
  recovery_attempts integer NOT NULL DEFAULT 0,
  last_recovery_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + '72:00:00'::interval),
  converted_order_id uuid REFERENCES public."order"(id) ON DELETE SET NULL,
  client_token uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT abandoned_cart_company_id_client_token_key UNIQUE(company_id, client_token),
  CONSTRAINT abandoned_cart_public_token_key UNIQUE(public_token),
  CONSTRAINT abandoned_cart_cart_check CHECK (((jsonb_typeof(cart) = 'array'::text) AND ((jsonb_array_length(cart) >= 1) AND (jsonb_array_length(cart) <= 50)))),
  CONSTRAINT abandoned_cart_phone_number_check CHECK ((phone_number ~ '^[0-9]{10,16}$'::text)),
  CONSTRAINT abandoned_cart_recovery_attempts_check CHECK (((recovery_attempts >= 0) AND (recovery_attempts <= 10))),
  CONSTRAINT abandoned_cart_status_check CHECK (status IN ('active', 'recovered', 'converted', 'expired', 'opted_out')),
  CONSTRAINT abandoned_cart_subtotal_check CHECK ((subtotal >= (0)::numeric)),
  CONSTRAINT abandoned_cart_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.abandoned_cart FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.abandoned_cart FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.abandoned_cart TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.abandoned_cart FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.abandoned_cart TO service_role;

ALTER TABLE public.abandoned_cart ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "abandoned_cart_tenant_all" ON public.abandoned_cart;
CREATE POLICY "abandoned_cart_tenant_all" ON public.abandoned_cart AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.promotion_campaign (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  promotion_type text NOT NULL,
  menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE CASCADE,
  reward_menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE CASCADE,
  promotional_price numeric,
  buy_quantity integer,
  reward_quantity integer,
  cashback_percent numeric,
  weekdays smallint[] NOT NULL DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6],
  daily_start time,
  daily_end time,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT promotion_campaign_check CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at))),
  CONSTRAINT promotion_campaign_check1 CHECK (((daily_start IS NULL) OR (daily_end IS NULL) OR (daily_end <> daily_start))),
  CONSTRAINT promotion_campaign_check2 CHECK ((((promotion_type = 'scheduled_price'::text) AND (menu_item_id IS NOT NULL) AND (promotional_price >= (0)::numeric)) OR ((promotion_type = 'buy_x_get_y'::text) AND (menu_item_id IS NOT NULL) AND (reward_menu_item_id IS NOT NULL) AND ((buy_quantity >= 1) AND (buy_quantity <= 50)) AND ((reward_quantity >= 1) AND (reward_quantity <= 50))) OR ((promotion_type = 'cashback'::text) AND (cashback_percent > (0)::numeric) AND (cashback_percent <= (50)::numeric)))),
  CONSTRAINT promotion_campaign_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT promotion_campaign_promotion_type_check CHECK (promotion_type IN ('scheduled_price', 'buy_x_get_y', 'cashback')),
  CONSTRAINT promotion_campaign_weekdays_check CHECK ((weekdays <@ ARRAY[(0)::smallint, (1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint])),
  CONSTRAINT promotion_campaign_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.promotion_campaign FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.promotion_campaign FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.promotion_campaign TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.promotion_campaign FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.promotion_campaign TO service_role;

GRANT SELECT (active, company_id, daily_end, daily_start, ends_at, id, menu_item_id, name, promotion_type, promotional_price, starts_at, weekdays) ON TABLE public.promotion_campaign TO anon;

ALTER TABLE public.promotion_campaign ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "promotion_campaign_anon_select" ON public.promotion_campaign;
CREATE POLICY "promotion_campaign_anon_select" ON public.promotion_campaign AS PERMISSIVE FOR SELECT TO anon
  USING (active AND (EXISTS ( SELECT 1
   FROM company c
  WHERE ((c.id = promotion_campaign.company_id) AND (c.status = ANY (ARRAY['trial'::company_status, 'active'::company_status]))))));

DROP POLICY IF EXISTS "promotion_campaign_tenant_all" ON public.promotion_campaign;
CREATE POLICY "promotion_campaign_tenant_all" ON public.promotion_campaign AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.customer_wallet_ledger (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  customer_id uuid REFERENCES public.customer(id) ON DELETE CASCADE NOT NULL,
  order_id uuid REFERENCES public."order"(id) ON DELETE SET NULL,
  amount numeric NOT NULL,
  entry_type text NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customer_wallet_ledger_order_id_entry_type_key UNIQUE(order_id, entry_type),
  CONSTRAINT customer_wallet_ledger_amount_check CHECK ((amount <> (0)::numeric)),
  CONSTRAINT customer_wallet_ledger_description_check CHECK (((char_length(description) >= 2) AND (char_length(description) <= 240))),
  CONSTRAINT customer_wallet_ledger_entry_type_check CHECK (entry_type IN ('cashback_earned', 'cashback_redeemed', 'adjustment')),
  CONSTRAINT customer_wallet_ledger_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.customer_wallet_ledger FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.customer_wallet_ledger FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_wallet_ledger TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.customer_wallet_ledger FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_wallet_ledger TO service_role;

ALTER TABLE public.customer_wallet_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customer_wallet_ledger_tenant_all" ON public.customer_wallet_ledger;
CREATE POLICY "customer_wallet_ledger_tenant_all" ON public.customer_wallet_ledger AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.external_order_event (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  provider_order_id text,
  event_code text NOT NULL,
  payload jsonb NOT NULL,
  processed_at timestamptz,
  processing_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  event_created_at timestamptz,
  attempt_count integer NOT NULL DEFAULT 0,
  last_attempt_at timestamptz,
  next_attempt_at timestamptz,
  dead_lettered_at timestamptz,
  CONSTRAINT external_order_event_provider_provider_event_id_key UNIQUE(provider, provider_event_id),
  CONSTRAINT external_order_event_attempt_count_check CHECK (((attempt_count >= 0) AND (attempt_count <= 10))) NOT VALID,
  CONSTRAINT external_order_event_provider_check CHECK ((provider = 'ifood'::text)),
  CONSTRAINT external_order_event_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.external_order_event FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.external_order_event FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_order_event TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.external_order_event FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_order_event TO service_role;

ALTER TABLE public.external_order_event ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "external_order_event_tenant_all" ON public.external_order_event;
CREATE POLICY "external_order_event_tenant_all" ON public.external_order_event AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.external_product_map (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  provider text NOT NULL,
  external_product_id text NOT NULL,
  menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE CASCADE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT external_product_map_company_id_provider_external_product_i_key UNIQUE(company_id, provider, external_product_id),
  CONSTRAINT external_product_map_provider_check CHECK ((provider = 'ifood'::text)),
  CONSTRAINT external_product_map_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.external_product_map FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.external_product_map FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_product_map TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.external_product_map FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_product_map TO service_role;

ALTER TABLE public.external_product_map ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "external_product_map_tenant_all" ON public.external_product_map;
CREATE POLICY "external_product_map_tenant_all" ON public.external_product_map AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.external_channel_connection (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  provider text NOT NULL,
  merchant_id text,
  status text NOT NULL DEFAULT 'disconnected'::text,
  webhook_validation_key text NOT NULL DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text),
  last_event_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  merchant_name text,
  merchant_status jsonb,
  credential_verified_at timestamptz,
  webhook_verified_at timestamptz,
  first_order_at timestamptz,
  connected_at timestamptz,
  CONSTRAINT external_channel_connection_company_id_provider_key UNIQUE(company_id, provider),
  CONSTRAINT external_channel_connection_merchant_name_check CHECK (((merchant_name IS NULL) OR ((char_length(merchant_name) >= 1) AND (char_length(merchant_name) <= 200)))) NOT VALID,
  CONSTRAINT external_channel_connection_provider_check CHECK ((provider = 'ifood'::text)),
  CONSTRAINT external_channel_connection_status_check CHECK (status IN ('disconnected', 'configured', 'homologating', 'connected', 'error')),
  CONSTRAINT external_channel_connection_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.external_channel_connection FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.external_channel_connection FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_channel_connection TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.external_channel_connection FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_channel_connection TO service_role;

ALTER TABLE public.external_channel_connection ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "external_channel_connection_tenant_all" ON public.external_channel_connection;
CREATE POLICY "external_channel_connection_tenant_all" ON public.external_channel_connection AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.whatsapp_cart_session (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  phone_number text NOT NULL,
  customer_name text,
  state text NOT NULL DEFAULT 'browsing'::text,
  cart jsonb NOT NULL DEFAULT '[]'::jsonb,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  turn_count integer NOT NULL DEFAULT 0,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + '24:00:00'::interval),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_cart_session_company_id_phone_number_key UNIQUE(company_id, phone_number),
  CONSTRAINT whatsapp_cart_session_cart_check CHECK ((jsonb_typeof(cart) = 'array'::text)),
  CONSTRAINT whatsapp_cart_session_context_check CHECK ((jsonb_typeof(context) = 'object'::text)),
  CONSTRAINT whatsapp_cart_session_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
  CONSTRAINT whatsapp_cart_session_state_check CHECK (state IN ('browsing', 'collecting_address', 'confirming', 'converted', 'expired')),
  CONSTRAINT whatsapp_cart_session_turn_count_check CHECK (((turn_count >= 0) AND (turn_count <= 1000))),
  CONSTRAINT whatsapp_cart_session_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_cart_session FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_cart_session FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_cart_session TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_cart_session FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_cart_session TO service_role;

ALTER TABLE public.whatsapp_cart_session ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_cart_session_tenant_all" ON public.whatsapp_cart_session;
CREATE POLICY "whatsapp_cart_session_tenant_all" ON public.whatsapp_cart_session AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE INDEX IF NOT EXISTS idx_promotion_campaign_active ON public.promotion_campaign USING btree (company_id, active, promotion_type);

CREATE UNIQUE INDEX IF NOT EXISTS order_external_source_unique ON public."order" USING btree (company_id, source, external_order_id) WHERE (external_order_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_external_order_event_retry ON public.external_order_event USING btree (provider, next_attempt_at, created_at) WHERE ((processed_at IS NULL) AND (dead_lettered_at IS NULL));

CREATE INDEX IF NOT EXISTS idx_customer_wallet_ledger_balance ON public.customer_wallet_ledger USING btree (company_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_delivery_zone_public_order ON public.delivery_zone USING btree (company_id, active, sort_order, name);

CREATE INDEX IF NOT EXISTS idx_abandoned_cart_due ON public.abandoned_cart USING btree (status, recovery_due_at) WHERE (status = 'active'::text);

CREATE UNIQUE INDEX IF NOT EXISTS external_channel_merchant_unique ON public.external_channel_connection USING btree (provider, merchant_id) WHERE (merchant_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_external_order_event_pending ON public.external_order_event USING btree (company_id, provider, processed_at, created_at);

CREATE OR REPLACE FUNCTION public.apply_delivery_v27_pricing_v1(_order_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END $function$;

REVOKE ALL ON FUNCTION public.apply_delivery_v27_pricing_v1(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.apply_delivery_v27_pricing_v1(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_public_order_v5(_slug text, _customer_name text, _customer_phone text, _customer_address jsonb, _delivery_zone_id uuid, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb, _source text, _delivery_latitude numeric, _delivery_longitude numeric, _delivery_distance_km numeric, _whatsapp_opt_in boolean, _use_cashback boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END $function$;

REVOKE ALL ON FUNCTION public.create_public_order_v5(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb, text, numeric, numeric, numeric, boolean, boolean) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_public_order_v5(text, text, text, jsonb, uuid, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb, text, numeric, numeric, numeric, boolean, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.credit_order_cashback_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status='entregue' AND OLD.status IS DISTINCT FROM 'entregue'
    AND NEW.cashback_earned > 0 AND NEW.customer_id IS NOT NULL THEN
    INSERT INTO public.customer_wallet_ledger(company_id,customer_id,order_id,amount,entry_type,description)
    VALUES(NEW.company_id,NEW.customer_id,NEW.id,NEW.cashback_earned,'cashback_earned','Cashback do pedido entregue')
    ON CONFLICT(order_id,entry_type) DO NOTHING;
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.credit_order_cashback_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.credit_order_cashback_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.delivery_distance_km_v1(_lat1 numeric, _lng1 numeric, _lat2 numeric, _lng2 numeric)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
AS $function$
  SELECT round((6371 * 2 * asin(sqrt(
    power(sin(radians((_lat2 - _lat1)::double precision) / 2), 2) +
    cos(radians(_lat1::double precision)) * cos(radians(_lat2::double precision)) *
    power(sin(radians((_lng2 - _lng1)::double precision) / 2), 2)
  )))::numeric, 2)
$function$;

REVOKE ALL ON FUNCTION public.delivery_distance_km_v1(numeric, numeric, numeric, numeric) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.delivery_distance_km_v1(numeric, numeric, numeric, numeric) TO authenticated;

GRANT EXECUTE ON FUNCTION public.delivery_distance_km_v1(numeric, numeric, numeric, numeric) TO anon;

GRANT EXECUTE ON FUNCTION public.delivery_distance_km_v1(numeric, numeric, numeric, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.quote_delivery_radius_v1(_slug text, _latitude numeric, _longitude numeric)
 RETURNS TABLE(zone_id uuid, zone_name text, delivery_fee numeric, min_order numeric, eta_minutes integer, distance_km numeric)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.quote_delivery_radius_v1(text, numeric, numeric) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.quote_delivery_radius_v1(text, numeric, numeric) TO service_role;

CREATE OR REPLACE FUNCTION public.replace_unmapped_ifood_order_items_v1(_order_id uuid, _items jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END $function$;

REVOKE ALL ON FUNCTION public.replace_unmapped_ifood_order_items_v1(uuid, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.replace_unmapped_ifood_order_items_v1(uuid, jsonb) TO authenticated;

GRANT EXECUTE ON FUNCTION public.replace_unmapped_ifood_order_items_v1(uuid, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.rollback_cancelled_order_customer_metrics_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.rollback_cancelled_order_customer_metrics_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rollback_cancelled_order_customer_metrics_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.save_menu_option_group_v2(_group_id uuid, _name text, _description text, _min_choices integer, _max_choices integer, _active boolean, _group_kind text, _pricing_strategy text, _values jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
END $function$;

REVOKE ALL ON FUNCTION public.save_menu_option_group_v2(uuid, text, text, integer, integer, boolean, text, text, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.save_menu_option_group_v2(uuid, text, text, integer, integer, boolean, text, text, jsonb) TO authenticated;

GRANT EXECUTE ON FUNCTION public.save_menu_option_group_v2(uuid, text, text, integer, integer, boolean, text, text, jsonb) TO service_role;

DROP TRIGGER IF EXISTS trg_credit_order_cashback ON public."order";
CREATE TRIGGER trg_credit_order_cashback AFTER UPDATE OF status ON public."order" FOR EACH ROW EXECUTE FUNCTION credit_order_cashback_v1();

DROP TRIGGER IF EXISTS trg_promotion_campaign_updated ON public.promotion_campaign;
CREATE TRIGGER trg_promotion_campaign_updated BEFORE UPDATE ON public.promotion_campaign FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_rollback_cancelled_order_customer_metrics ON public."order";
CREATE TRIGGER trg_rollback_cancelled_order_customer_metrics AFTER UPDATE OF status ON public."order" FOR EACH ROW EXECUTE FUNCTION rollback_cancelled_order_customer_metrics_v1();

DROP TRIGGER IF EXISTS trg_abandoned_cart_updated ON public.abandoned_cart;
CREATE TRIGGER trg_abandoned_cart_updated BEFORE UPDATE ON public.abandoned_cart FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_external_channel_connection_updated ON public.external_channel_connection;
CREATE TRIGGER trg_external_channel_connection_updated BEFORE UPDATE ON public.external_channel_connection FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_whatsapp_cart_session_updated ON public.whatsapp_cart_session;
CREATE TRIGGER trg_whatsapp_cart_session_updated BEFORE UPDATE ON public.whatsapp_cart_session FOR EACH ROW EXECUTE FUNCTION set_updated_at();
