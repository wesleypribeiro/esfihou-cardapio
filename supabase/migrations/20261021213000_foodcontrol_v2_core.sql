-- 20261021213000_foodcontrol_v2_core
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

DROP POLICY IF EXISTS "anon can view order by id for active tenants" ON public."order";

DROP POLICY IF EXISTS "anon can view order items for active tenants" ON public.order_item;

DROP POLICY IF EXISTS or_insert_anon ON public."order";

REVOKE ALL PRIVILEGES ON TABLE public."order" FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.order_item FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.customer FROM anon;

DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('super_admin', 'admin', 'garcom', 'cozinha', 'entregador', 'caixa', 'demo'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE public.company_status AS ENUM ('trial', 'active', 'inadimplente', 'suspended', 'inactive'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE public.order_status AS ENUM ('novo', 'preparo', 'pronto', 'saiu', 'entregue', 'cancelado'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE public.plan_tier AS ENUM ('starter', 'pro', 'enterprise'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.company (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL,
  cnpj text,
  email text,
  telefone text,
  whatsapp text,
  endereco jsonb,
  logo_url text,
  cor_primaria text NOT NULL DEFAULT '#EF4444'::text,
  status company_status NOT NULL DEFAULT 'trial'::company_status,
  plano plan_tier NOT NULL DEFAULT 'starter'::plan_tier,
  valor_mensal numeric NOT NULL DEFAULT 59,
  trial_ate timestamptz NOT NULL DEFAULT (now() + '14 days'::interval),
  ultimo_acesso timestamptz,
  business_hours jsonb DEFAULT '{}'::jsonb,
  delivery_fee numeric NOT NULL DEFAULT 0,
  min_order numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo'::text,
  menu_banner_text text,
  menu_banner_url text,
  satisfaction_enabled boolean NOT NULL DEFAULT true,
  cor_secundaria text NOT NULL DEFAULT '#18181B'::text,
  cor_destaque text NOT NULL DEFAULT '#F59E0B'::text,
  descricao_curta text,
  payment_methods jsonb NOT NULL DEFAULT '{"cash": true, "debit_card": true, "credit_card": true, "pix_at_counter": false}'::jsonb,
  service_modes jsonb NOT NULL DEFAULT '{"pickup": true, "counter": true, "dine_in": true, "delivery": true}'::jsonb,
  operation_settings jsonb NOT NULL DEFAULT '{"default_prep_minutes": 30, "require_table_guests": false, "accept_scheduled_orders": true}'::jsonb,
  CONSTRAINT company_slug_key UNIQUE(slug),
  CONSTRAINT company_brand_colors_check CHECK (((cor_primaria ~ '^#[0-9A-Fa-f]{6}$'::text) AND (cor_secundaria ~ '^#[0-9A-Fa-f]{6}$'::text) AND (cor_destaque ~ '^#[0-9A-Fa-f]{6}$'::text))) NOT VALID,
  CONSTRAINT company_menu_banner_text_check CHECK (((menu_banner_text IS NULL) OR ((char_length(TRIM(BOTH FROM menu_banner_text)) >= 2) AND (char_length(TRIM(BOTH FROM menu_banner_text)) <= 140)))),
  CONSTRAINT company_menu_banner_url_check CHECK (((menu_banner_url IS NULL) OR (char_length(menu_banner_url) <= 1000))),
  CONSTRAINT company_order_values_check CHECK (((delivery_fee >= (0)::numeric) AND (min_order >= (0)::numeric))) NOT VALID,
  CONSTRAINT company_short_description_check CHECK (((descricao_curta IS NULL) OR ((char_length(TRIM(BOTH FROM descricao_curta)) >= 2) AND (char_length(TRIM(BOTH FROM descricao_curta)) <= 180)))) NOT VALID,
  CONSTRAINT company_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.company FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.company FROM authenticated;

GRANT SELECT ON TABLE public.company TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.company FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company TO service_role;

GRANT SELECT (business_hours, cor_destaque, cor_primaria, cor_secundaria, delivery_fee, descricao_curta, endereco, id, logo_url, menu_banner_text, menu_banner_url, min_order, name, operation_settings, payment_methods, satisfaction_enabled, service_modes, slug, status, telefone, timezone, whatsapp) ON TABLE public.company TO anon;

ALTER TABLE public.company ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "co_delete_super" ON public.company;
CREATE POLICY "co_delete_super" ON public.company AS PERMISSIVE FOR DELETE TO public
  USING is_super_admin();

DROP POLICY IF EXISTS "co_select_anon_public" ON public.company;
CREATE POLICY "co_select_anon_public" ON public.company AS PERMISSIVE FOR SELECT TO anon
  USING (status = ANY (ARRAY['trial'::company_status, 'active'::company_status]));

DROP POLICY IF EXISTS "co_select_member" ON public.company;
CREATE POLICY "co_select_member" ON public.company AS PERMISSIVE FOR SELECT TO public
  USING ((id = current_company_id()) OR is_super_admin());

DROP POLICY IF EXISTS "co_update_admin" ON public.company;
CREATE POLICY "co_update_admin" ON public.company AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((id = current_company_id()) AND (current_company_role() = 'admin'::app_role)) OR is_super_admin())
  WITH CHECK (((id = current_company_id()) AND (current_company_role() = 'admin'::app_role)) OR is_super_admin());

CREATE TABLE IF NOT EXISTS public.company_user (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  email text NOT NULL,
  nome text,
  role app_role NOT NULL DEFAULT 'admin'::app_role,
  ativo boolean NOT NULL DEFAULT true,
  ultimo_login timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_user_company_id_user_id_key UNIQUE(company_id, user_id),
  CONSTRAINT company_user_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.company_user FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.company_user FROM authenticated;

GRANT SELECT, DELETE ON TABLE public.company_user TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.company_user FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.company_user TO service_role;

GRANT UPDATE (ativo, nome, role) ON TABLE public.company_user TO authenticated;

ALTER TABLE public.company_user ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cu_delete_admin" ON public.company_user;
CREATE POLICY "cu_delete_admin" ON public.company_user AS PERMISSIVE FOR DELETE TO authenticated
  USING (((company_id = public.current_company_id()) AND (current_company_role() = 'admin'::app_role)) OR is_super_admin());

DROP POLICY IF EXISTS "cu_select" ON public.company_user;
CREATE POLICY "cu_select" ON public.company_user AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = auth.uid()) OR ((company_id = public.current_company_id()) AND (current_company_role() = 'admin'::app_role)) OR is_super_admin());

DROP POLICY IF EXISTS "cu_update_admin" ON public.company_user;
CREATE POLICY "cu_update_admin" ON public.company_user AS PERMISSIVE FOR UPDATE TO authenticated
  USING (((company_id = public.current_company_id()) AND (current_company_role() = 'admin'::app_role)) OR is_super_admin())
  WITH CHECK (((company_id = public.current_company_id()) AND (current_company_role() = 'admin'::app_role)) OR is_super_admin());

CREATE TABLE IF NOT EXISTS public.profiles (
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  email text NOT NULL,
  full_name text,
  avatar_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_pkey PRIMARY KEY(user_id)
);

REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "p_insert_self" ON public.profiles;
CREATE POLICY "p_insert_self" ON public.profiles AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "p_select_self_or_super" ON public.profiles;
CREATE POLICY "p_select_self_or_super" ON public.profiles AS PERMISSIVE FOR SELECT TO public
  USING ((user_id = auth.uid()) OR is_super_admin());

DROP POLICY IF EXISTS "p_update_self" ON public.profiles;
CREATE POLICY "p_update_self" ON public.profiles AS PERMISSIVE FOR UPDATE TO public
  USING ((user_id = auth.uid()) OR is_super_admin());

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  role app_role NOT NULL,
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_roles_user_id_role_company_id_key UNIQUE(user_id, role, company_id),
  CONSTRAINT user_roles_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.user_roles FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.user_roles FROM authenticated;

GRANT SELECT ON TABLE public.user_roles TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.user_roles FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_roles TO service_role;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ur_delete_super" ON public.user_roles;
CREATE POLICY "ur_delete_super" ON public.user_roles AS PERMISSIVE FOR DELETE TO public
  USING is_super_admin();

DROP POLICY IF EXISTS "ur_insert_super" ON public.user_roles;
CREATE POLICY "ur_insert_super" ON public.user_roles AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK is_super_admin();

DROP POLICY IF EXISTS "ur_select" ON public.user_roles;
CREATE POLICY "ur_select" ON public.user_roles AS PERMISSIVE FOR SELECT TO public
  USING ((user_id = auth.uid()) OR is_super_admin());

CREATE TABLE IF NOT EXISTS public.app_config (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  singleton boolean NOT NULL DEFAULT true,
  app_name text DEFAULT 'FoodControl AI'::text,
  super_admin_emails text[] NOT NULL DEFAULT '{}'::text[],
  system_settings jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_config_singleton_key UNIQUE(singleton),
  CONSTRAINT app_config_ai_model_check CHECK (((char_length(TRIM(BOTH FROM ai_ordering_model)) >= 2) AND (char_length(TRIM(BOTH FROM ai_ordering_model)) <= 80) AND ((char_length(ai_ordering_prompt) >= 20) AND (char_length(ai_ordering_prompt) <= 4000)) AND ((ai_ordering_max_turns >= 1) AND (ai_ordering_max_turns <= 40)))) NOT VALID,
  CONSTRAINT app_config_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.app_config FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.app_config FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_config TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.app_config FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_config TO service_role;

ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ac_select_super" ON public.app_config;
CREATE POLICY "ac_select_super" ON public.app_config AS PERMISSIVE FOR SELECT TO authenticated
  USING is_super_admin();

DROP POLICY IF EXISTS "ac_update_super" ON public.app_config;
CREATE POLICY "ac_update_super" ON public.app_config AS PERMISSIVE FOR UPDATE TO public
  USING is_super_admin()
  WITH CHECK is_super_admin();

CREATE TABLE IF NOT EXISTS public.menu_category (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  image_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_category_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_category FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.menu_category FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_category TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.menu_category FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_category TO service_role;

GRANT SELECT (active, company_id, id, name, sort_order) ON TABLE public.menu_category TO anon;

ALTER TABLE public.menu_category ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mc_cud" ON public.menu_category;
CREATE POLICY "mc_cud" ON public.menu_category AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "mc_select" ON public.menu_category;
CREATE POLICY "mc_select" ON public.menu_category AS PERMISSIVE FOR SELECT TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "mc_select_anon" ON public.menu_category;
CREATE POLICY "mc_select_anon" ON public.menu_category AS PERMISSIVE FOR SELECT TO anon
  USING (active AND (EXISTS ( SELECT 1
   FROM company c
  WHERE ((c.id = menu_category.company_id) AND (c.status = ANY (ARRAY['trial'::company_status, 'active'::company_status]))))));

CREATE TABLE IF NOT EXISTS public.menu_item (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  category_id uuid REFERENCES public.menu_category(id) ON DELETE SET NULL,
  name text NOT NULL,
  description text,
  price numeric NOT NULL DEFAULT 0,
  image_url text,
  available boolean NOT NULL DEFAULT true,
  featured boolean NOT NULL DEFAULT false,
  prep_time_minutes integer NOT NULL DEFAULT 15,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  dietary_tags text[] NOT NULL DEFAULT '{}'::text[],
  original_price numeric,
  promotion_label text,
  is_combo boolean NOT NULL DEFAULT false,
  combo_components jsonb NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT menu_item_commercial_values_check CHECK (((price >= (0)::numeric) AND ((prep_time_minutes >= 1) AND (prep_time_minutes <= 1440)))) NOT VALID,
  CONSTRAINT menu_item_dietary_tags_check CHECK ((dietary_tags <@ ARRAY['vegetariano'::text, 'vegano'::text, 'sem_gluten'::text, 'sem_lactose'::text, 'picante'::text])),
  CONSTRAINT menu_item_management_values_check CHECK (((price >= (0)::numeric) AND ((original_price IS NULL) OR (original_price >= price)) AND (cost_price >= (0)::numeric) AND (stock_quantity >= (0)::numeric) AND (low_stock_threshold >= (0)::numeric) AND (jsonb_typeof(combo_components) = 'array'::text) AND ((promotion_label IS NULL) OR (char_length(promotion_label) <= 80)) AND ((sku IS NULL) OR (char_length(sku) <= 60)))),
  CONSTRAINT menu_item_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_item FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.menu_item FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_item TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.menu_item FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_item TO service_role;

GRANT SELECT (available, category_id, company_id, description, dietary_tags, featured, id, image_url, is_combo, name, original_price, price, promotion_label, publication_status, sort_order) ON TABLE public.menu_item TO anon;

ALTER TABLE public.menu_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mi_cud" ON public.menu_item;
CREATE POLICY "mi_cud" ON public.menu_item AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "mi_select" ON public.menu_item;
CREATE POLICY "mi_select" ON public.menu_item AS PERMISSIVE FOR SELECT TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "mi_select_anon" ON public.menu_item;
CREATE POLICY "mi_select_anon" ON public.menu_item AS PERMISSIVE FOR SELECT TO anon
  USING (available AND (publication_status = 'published'::text) AND (EXISTS ( SELECT 1
   FROM company company
  WHERE ((company.id = menu_item.company_id) AND (company.status = ANY (ARRAY['trial'::company_status, 'active'::company_status]))))));

CREATE TABLE IF NOT EXISTS public.menu_item_extra (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  max_qty integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_item_extra_commercial_values_check CHECK (((price >= (0)::numeric) AND ((max_qty >= 1) AND (max_qty <= 20)))) NOT VALID,
  CONSTRAINT menu_item_extra_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.menu_item_extra FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.menu_item_extra FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_item_extra TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.menu_item_extra FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.menu_item_extra TO service_role;

GRANT SELECT (id, max_qty, menu_item_id, name, price) ON TABLE public.menu_item_extra TO anon;

ALTER TABLE public.menu_item_extra ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "me_cud" ON public.menu_item_extra;
CREATE POLICY "me_cud" ON public.menu_item_extra AS PERMISSIVE FOR ALL TO public
  USING (EXISTS ( SELECT 1
   FROM menu_item m
  WHERE ((m.id = menu_item_extra.menu_item_id) AND ((m.company_id = current_company_id()) OR is_super_admin()))))
  WITH CHECK (EXISTS ( SELECT 1
   FROM menu_item m
  WHERE ((m.id = menu_item_extra.menu_item_id) AND ((m.company_id = current_company_id()) OR is_super_admin()))));

DROP POLICY IF EXISTS "me_select" ON public.menu_item_extra;
CREATE POLICY "me_select" ON public.menu_item_extra AS PERMISSIVE FOR SELECT TO public
  USING (EXISTS ( SELECT 1
   FROM menu_item m
  WHERE ((m.id = menu_item_extra.menu_item_id) AND ((m.company_id = current_company_id()) OR is_super_admin()))));

DROP POLICY IF EXISTS "me_select_anon" ON public.menu_item_extra;
CREATE POLICY "me_select_anon" ON public.menu_item_extra AS PERMISSIVE FOR SELECT TO anon
  USING (EXISTS ( SELECT 1
   FROM (menu_item item
     JOIN company company ON ((company.id = item.company_id)))
  WHERE ((item.id = menu_item_extra.menu_item_id) AND (item.available = true) AND (company.status = ANY (ARRAY['trial'::company_status, 'active'::company_status])) AND ((item.category_id IS NULL) OR (EXISTS ( SELECT 1
           FROM menu_category category
          WHERE ((category.id = item.category_id) AND (category.company_id = item.company_id) AND (category.active = true))))))));

CREATE TABLE IF NOT EXISTS public.customer (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  email text,
  address jsonb,
  total_orders integer NOT NULL DEFAULT 0,
  total_spent numeric NOT NULL DEFAULT 0,
  last_order_at timestamptz,
  status text NOT NULL DEFAULT 'active'::text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  birth_date date,
  notes text,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  marketing_opt_in boolean NOT NULL DEFAULT false,
  CONSTRAINT customer_company_id_phone_key UNIQUE(company_id, phone),
  CONSTRAINT customer_management_values_check CHECK ((((notes IS NULL) OR (char_length(notes) <= 2000)) AND (COALESCE(cardinality(tags), 0) <= 20))),
  CONSTRAINT customer_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.customer FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.customer FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.customer FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer TO service_role;

ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cs_cud" ON public.customer;
CREATE POLICY "cs_cud" ON public.customer AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "cs_select" ON public.customer;
CREATE POLICY "cs_select" ON public.customer AS PERMISSIVE FOR SELECT TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public."order" (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  customer_id uuid REFERENCES public.customer(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  customer_address jsonb,
  type text NOT NULL DEFAULT 'delivery'::text,
  status order_status NOT NULL DEFAULT 'novo'::order_status,
  payment_method text,
  payment_status text NOT NULL DEFAULT 'pendente'::text,
  subtotal numeric NOT NULL DEFAULT 0,
  delivery_fee numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  rider_id uuid REFERENCES public.rider(id) ON DELETE SET NULL,
  notes text,
  eta_minutes integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL DEFAULT 'cardapio'::text,
  scheduled_for timestamptz,
  payment_change_for numeric,
  coupon_code text,
  client_token uuid,
  accepted_at timestamptz,
  preparation_started_at timestamptz,
  ready_at timestamptz,
  dispatched_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  CONSTRAINT order_commercial_values_check CHECK (((subtotal >= (0)::numeric) AND (delivery_fee >= (0)::numeric) AND (discount >= (0)::numeric) AND (total >= (0)::numeric) AND (discount <= (subtotal + delivery_fee)))) NOT VALID,
  CONSTRAINT order_delivery_coordinates_check CHECK ((((delivery_latitude IS NULL) AND (delivery_longitude IS NULL)) OR ((delivery_latitude >= ('-90'::integer)::numeric) AND (delivery_latitude <= (90)::numeric) AND ((delivery_longitude >= ('-180'::integer)::numeric) AND (delivery_longitude <= (180)::numeric))))) NOT VALID,
  CONSTRAINT order_delivery_v27_values_check CHECK (((promotion_discount >= (0)::numeric) AND (cashback_earned >= (0)::numeric) AND (cashback_redeemed >= (0)::numeric) AND ((pricing_version >= 1) AND (pricing_version <= 99)))) NOT VALID,
  CONSTRAINT order_payment_change_check CHECK (((payment_change_for IS NULL) OR (payment_change_for >= total))),
  CONSTRAINT order_payment_status_check CHECK (payment_status IN ('pendente', 'pago', 'parcial', 'estornado', 'cancelado')) NOT VALID,
  CONSTRAINT order_source_check CHECK (source IN ('cardapio', 'whatsapp', 'manual', 'salao', 'balcao', 'telefone', 'ifood')) NOT VALID,
  CONSTRAINT order_type_check CHECK (type IN ('delivery', 'pickup', 'dine_in', 'counter')) NOT VALID,
  CONSTRAINT order_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public."order" FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public."order" FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."order" TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public."order" FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public."order" TO service_role;

ALTER TABLE public."order" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "or_cud" ON public."order";
CREATE POLICY "or_cud" ON public."order" AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "or_select" ON public."order";
CREATE POLICY "or_select" ON public."order" AS PERMISSIVE FOR SELECT TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.order_item (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES public."order"(id) ON DELETE CASCADE NOT NULL,
  menu_item_id uuid REFERENCES public.menu_item(id) ON DELETE SET NULL NOT VALID,
  name text NOT NULL,
  qty integer NOT NULL DEFAULT 1,
  unit_price numeric NOT NULL,
  total numeric NOT NULL,
  extras jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_item_commercial_values_check CHECK (((qty >= 1) AND (qty <= 50) AND (unit_price >= (0)::numeric) AND (total >= (0)::numeric))) NOT VALID,
  CONSTRAINT order_item_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.order_item FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.order_item FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_item TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.order_item FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_item TO service_role;

ALTER TABLE public.order_item ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "oi_cud" ON public.order_item;
CREATE POLICY "oi_cud" ON public.order_item AS PERMISSIVE FOR ALL TO public
  USING (EXISTS ( SELECT 1
   FROM "order" o
  WHERE ((o.id = order_item.order_id) AND ((o.company_id = current_company_id()) OR is_super_admin()))))
  WITH CHECK (EXISTS ( SELECT 1
   FROM "order" o
  WHERE ((o.id = order_item.order_id) AND ((o.company_id = current_company_id()) OR is_super_admin()))));

DROP POLICY IF EXISTS "oi_select" ON public.order_item;
CREATE POLICY "oi_select" ON public.order_item AS PERMISSIVE FOR SELECT TO public
  USING (EXISTS ( SELECT 1
   FROM "order" o
  WHERE ((o.id = order_item.order_id) AND ((o.company_id = current_company_id()) OR is_super_admin()))));

CREATE TABLE IF NOT EXISTS public.rider (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  phone text NOT NULL,
  vehicle_type text DEFAULT 'moto'::text,
  plate text,
  active boolean NOT NULL DEFAULT true,
  commission_pct numeric NOT NULL DEFAULT 10,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  availability text NOT NULL DEFAULT 'available'::text,
  fee_type text NOT NULL DEFAULT 'percent'::text,
  fee_value numeric,
  notes text,
  CONSTRAINT rider_availability_check CHECK (availability IN ('available', 'on_route', 'offline')) NOT VALID,
  CONSTRAINT rider_fee_type_check CHECK (fee_type IN ('percent', 'fixed')) NOT VALID,
  CONSTRAINT rider_fee_value_check CHECK ((COALESCE(fee_value, commission_pct, (0)::numeric) >= (0)::numeric)) NOT VALID,
  CONSTRAINT rider_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.rider FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.rider FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rider TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.rider FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rider TO service_role;

ALTER TABLE public.rider ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rd_all" ON public.rider;
CREATE POLICY "rd_all" ON public.rider AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.delivery_zone (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  name text NOT NULL,
  polygon jsonb,
  delivery_fee numeric,
  min_order numeric,
  eta_minutes integer NOT NULL DEFAULT 45,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  city text,
  region text,
  postal_codes text[] NOT NULL DEFAULT '{}'::text[],
  sort_order integer NOT NULL DEFAULT 0,
  CONSTRAINT delivery_zone_geometry_check CHECK (((zone_type = ANY (ARRAY['neighborhood'::text, 'radius'::text])) AND ((zone_type = 'neighborhood'::text) OR ((center_latitude >= ('-90'::integer)::numeric) AND (center_latitude <= (90)::numeric) AND ((center_longitude >= ('-180'::integer)::numeric) AND (center_longitude <= (180)::numeric)) AND (radius_km > (0)::numeric) AND (radius_km <= (100)::numeric))))) NOT VALID,
  CONSTRAINT delivery_zone_values_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 120) AND ((delivery_fee IS NULL) OR (delivery_fee >= (0)::numeric)) AND ((min_order IS NULL) OR (min_order >= (0)::numeric)) AND ((eta_minutes >= 5) AND (eta_minutes <= 360)) AND ((sort_order >= 0) AND (sort_order <= 10000)))) NOT VALID,
  CONSTRAINT delivery_zone_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.delivery_zone FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.delivery_zone FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_zone TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.delivery_zone FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.delivery_zone TO service_role;

GRANT SELECT (active, city, company_id, delivery_fee, eta_minutes, id, min_order, name, region, sort_order, zone_type) ON TABLE public.delivery_zone TO anon;

ALTER TABLE public.delivery_zone ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "dz_cud" ON public.delivery_zone;
CREATE POLICY "dz_cud" ON public.delivery_zone AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "dz_select" ON public.delivery_zone;
CREATE POLICY "dz_select" ON public.delivery_zone AS PERMISSIVE FOR SELECT TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "dz_select_anon" ON public.delivery_zone;
CREATE POLICY "dz_select_anon" ON public.delivery_zone AS PERMISSIVE FOR SELECT TO anon
  USING (active AND (EXISTS ( SELECT 1
   FROM company c
  WHERE ((c.id = delivery_zone.company_id) AND (c.status = ANY (ARRAY['trial'::company_status, 'active'::company_status]))))));

CREATE TABLE IF NOT EXISTS public.coupon (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  discount_type text NOT NULL DEFAULT 'fixed'::text,
  discount_value numeric NOT NULL,
  min_order numeric NOT NULL DEFAULT 0,
  max_uses integer,
  uses_count integer NOT NULL DEFAULT 0,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coupon_check CHECK (((discount_value > (0)::numeric) AND ((discount_type <> 'percent'::text) OR (discount_value <= (100)::numeric)))),
  CONSTRAINT coupon_check1 CHECK (((starts_at IS NULL) OR (ends_at IS NULL) OR (ends_at > starts_at))),
  CONSTRAINT coupon_code_check CHECK (((code = upper(TRIM(BOTH FROM code))) AND (code ~ '^[A-Z0-9_-]{1,40}$'::text))),
  CONSTRAINT coupon_discount_type_check CHECK (discount_type IN ('fixed', 'percent')),
  CONSTRAINT coupon_max_uses_check CHECK (((max_uses IS NULL) OR (max_uses > 0))),
  CONSTRAINT coupon_min_order_check CHECK ((min_order >= (0)::numeric)),
  CONSTRAINT coupon_name_check CHECK (((char_length(TRIM(BOTH FROM name)) >= 2) AND (char_length(TRIM(BOTH FROM name)) <= 120))),
  CONSTRAINT coupon_uses_count_check CHECK ((uses_count >= 0)),
  CONSTRAINT coupon_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.coupon FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.coupon FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.coupon TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.coupon FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.coupon TO service_role;

ALTER TABLE public.coupon ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "coupon_tenant_all" ON public.coupon;
CREATE POLICY "coupon_tenant_all" ON public.coupon AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.financial_entry (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  type text NOT NULL DEFAULT 'entrada'::text,
  category text,
  description text,
  amount numeric NOT NULL,
  date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'confirmado'::text,
  reference_order_id uuid REFERENCES public."order"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  due_date date,
  paid_at timestamptz,
  payment_method text,
  notes text,
  CONSTRAINT financial_entry_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.financial_entry FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.financial_entry FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.financial_entry TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.financial_entry FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.financial_entry TO service_role;

ALTER TABLE public.financial_entry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "fe_all" ON public.financial_entry;
CREATE POLICY "fe_all" ON public.financial_entry AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.whatsapp_instances (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  connected_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  instance_name text NOT NULL,
  status text NOT NULL DEFAULT 'disconnected'::text,
  phone_number text,
  webhook_token text NOT NULL DEFAULT encode(extensions.gen_random_bytes(24), 'hex'::text),
  webhook_configured_at timestamptz,
  auto_reply_enabled boolean NOT NULL DEFAULT true,
  welcome_message text,
  last_connected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_instances_company_id_key UNIQUE(company_id),
  CONSTRAINT whatsapp_instances_instance_name_key UNIQUE(instance_name),
  CONSTRAINT whatsapp_instances_webhook_token_key UNIQUE(webhook_token),
  CONSTRAINT whatsapp_instances_instance_name_check CHECK (((char_length(instance_name) >= 8) AND (char_length(instance_name) <= 80))),
  CONSTRAINT whatsapp_instances_phone_number_check CHECK (((phone_number IS NULL) OR (phone_number ~ '^[0-9]{8,16}$'::text))),
  CONSTRAINT whatsapp_instances_recovery_check CHECK (((recovery_delay_minutes >= 15) AND (recovery_delay_minutes <= 10080) AND ((char_length(recovery_message) >= 20) AND (char_length(recovery_message) <= 1000)))) NOT VALID,
  CONSTRAINT whatsapp_instances_status_check CHECK (status IN ('disconnected', 'connecting', 'connected')),
  CONSTRAINT whatsapp_instances_webhook_token_check CHECK ((char_length(webhook_token) >= 32)),
  CONSTRAINT whatsapp_instances_welcome_message_check CHECK (((welcome_message IS NULL) OR (char_length(welcome_message) <= 500))),
  CONSTRAINT whatsapp_instances_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_instances FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_instances FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_instances TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_instances FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_instances TO service_role;

ALTER TABLE public.whatsapp_instances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_instances_tenant_all" ON public.whatsapp_instances;
CREATE POLICY "whatsapp_instances_tenant_all" ON public.whatsapp_instances AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.whatsapp_message (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  phone_number text NOT NULL,
  contact_name text,
  direction text NOT NULL,
  author text NOT NULL DEFAULT 'contact'::text,
  body text NOT NULL,
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  order_id uuid REFERENCES public."order"(id) ON DELETE SET NULL,
  delivery_status text NOT NULL DEFAULT 'received'::text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  failed_at timestamptz,
  failure_reason text,
  CONSTRAINT whatsapp_message_author_check CHECK (author IN ('contact', 'automation', 'human')),
  CONSTRAINT whatsapp_message_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 5000))),
  CONSTRAINT whatsapp_message_contact_name_check CHECK (((contact_name IS NULL) OR (char_length(contact_name) <= 120))),
  CONSTRAINT whatsapp_message_delivery_status_check CHECK (delivery_status IN ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  CONSTRAINT whatsapp_message_direction_check CHECK (direction IN ('inbound', 'outbound')),
  CONSTRAINT whatsapp_message_failure_reason_check CHECK (((failure_reason IS NULL) OR (char_length(failure_reason) <= 500))),
  CONSTRAINT whatsapp_message_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
  CONSTRAINT whatsapp_message_provider_message_id_check CHECK (((provider_message_id IS NULL) OR (char_length(provider_message_id) <= 200))),
  CONSTRAINT whatsapp_message_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_message FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_message FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_message TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_message FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_message TO service_role;

ALTER TABLE public.whatsapp_message ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_message_tenant_all" ON public.whatsapp_message;
CREATE POLICY "whatsapp_message_tenant_all" ON public.whatsapp_message AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.whatsapp_contact_state (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  phone_number text NOT NULL,
  contact_name text,
  human_handoff boolean NOT NULL DEFAULT false,
  opted_out boolean NOT NULL DEFAULT false,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  unread_count integer NOT NULL DEFAULT 0,
  conversation_status text NOT NULL DEFAULT 'open'::text,
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_notes text,
  tags text[] NOT NULL DEFAULT '{}'::text[],
  last_message_at timestamptz,
  CONSTRAINT whatsapp_contact_state_company_id_phone_number_key UNIQUE(company_id, phone_number),
  CONSTRAINT whatsapp_contact_state_contact_name_check CHECK (((contact_name IS NULL) OR (char_length(contact_name) <= 120))),
  CONSTRAINT whatsapp_contact_state_contact_notes_check CHECK (((contact_notes IS NULL) OR (char_length(contact_notes) <= 2000))),
  CONSTRAINT whatsapp_contact_state_conversation_status_check CHECK (conversation_status IN ('open', 'closed')),
  CONSTRAINT whatsapp_contact_state_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
  CONSTRAINT whatsapp_contact_state_tags_check CHECK ((cardinality(tags) <= 10)),
  CONSTRAINT whatsapp_contact_state_unread_count_check CHECK (((unread_count >= 0) AND (unread_count <= 100000))),
  CONSTRAINT whatsapp_contact_state_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_contact_state FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_contact_state FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_contact_state TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_contact_state FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_contact_state TO service_role;

ALTER TABLE public.whatsapp_contact_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_contact_state_tenant_all" ON public.whatsapp_contact_state;
CREATE POLICY "whatsapp_contact_state_tenant_all" ON public.whatsapp_contact_state AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE INDEX IF NOT EXISTS idx_order_item_menu_item_id ON public.order_item USING btree (menu_item_id);

CREATE UNIQUE INDEX IF NOT EXISTS order_company_client_token_unique ON public."order" USING btree (company_id, client_token) WHERE (client_token IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_whatsapp_contact_state_inbox ON public.whatsapp_contact_state USING btree (company_id, conversation_status, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_coupon_company_active ON public.coupon USING btree (company_id, active);

CREATE INDEX IF NOT EXISTS idx_whatsapp_message_conversation ON public.whatsapp_message USING btree (company_id, phone_number, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_company_scheduled ON public."order" USING btree (company_id, scheduled_for) WHERE (scheduled_for IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_company_user_user ON public.company_user USING btree (user_id) WHERE ativo;

CREATE INDEX IF NOT EXISTS idx_order_company_created ON public."order" USING btree (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_company ON public."order" USING btree (company_id, status);

CREATE INDEX IF NOT EXISTS idx_order_item_order_id ON public.order_item USING btree (order_id);

CREATE INDEX IF NOT EXISTS idx_menu_item_company ON public.menu_item USING btree (company_id);

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_message_provider_dedupe ON public.whatsapp_message USING btree (company_id, provider_message_id) WHERE (provider_message_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_status ON public.whatsapp_instances USING btree (company_id, status);

CREATE INDEX IF NOT EXISTS idx_whatsapp_contact_state_company_updated ON public.whatsapp_contact_state USING btree (company_id, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS coupon_company_code_unique ON public.coupon USING btree (company_id, lower(code));

CREATE INDEX IF NOT EXISTS idx_menu_category_company ON public.menu_category USING btree (company_id);

CREATE OR REPLACE FUNCTION public.bootstrap_super_admin()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.bootstrap_super_admin() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.bootstrap_super_admin() TO service_role;

CREATE OR REPLACE FUNCTION public.create_public_order_v2(_slug text, _customer_name text, _customer_phone text, _customer_address text, _order_type text, _payment_method text, _payment_change_for numeric, _scheduled_for timestamp with time zone, _notes text, _coupon_code text, _client_token uuid, _lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.create_public_order_v2(text, text, text, text, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_public_order_v2(text, text, text, text, text, text, numeric, timestamp with time zone, text, text, uuid, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.current_company_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT company_id FROM public.company_user WHERE user_id = auth.uid() AND ativo ORDER BY created_at LIMIT 1
$function$;

REVOKE ALL ON FUNCTION public.current_company_id() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_company_id() TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_company_id() TO anon;

GRANT EXECUTE ON FUNCTION public.current_company_id() TO service_role;

CREATE OR REPLACE FUNCTION public.current_company_role()
 RETURNS app_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT role
  FROM public.company_user
  WHERE user_id = auth.uid() AND ativo
  ORDER BY created_at
  LIMIT 1
$function$;

REVOKE ALL ON FUNCTION public.current_company_role() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.current_company_role() TO authenticated;

GRANT EXECUTE ON FUNCTION public.current_company_role() TO service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (user_id, email, full_name)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data->>'full_name')
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END; $function$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$function$;

REVOKE ALL ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO service_role;

CREATE OR REPLACE FUNCTION public.is_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.app_config c, auth.users u
    WHERE u.id = auth.uid() AND lower(u.email) = ANY(SELECT lower(unnest(c.super_admin_emails)))
  )
$function$;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon;

GRANT EXECUTE ON FUNCTION public.is_super_admin() TO service_role;

CREATE OR REPLACE FUNCTION public.protect_last_company_admin_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.protect_last_company_admin_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.protect_last_company_admin_v1() TO authenticated;

GRANT EXECUTE ON FUNCTION public.protect_last_company_admin_v1() TO anon;

GRANT EXECUTE ON FUNCTION public.protect_last_company_admin_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.restaurant_open_at(_hours jsonb, _moment timestamp with time zone, _timezone text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.restaurant_open_at(jsonb, timestamp with time zone, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.restaurant_open_at(jsonb, timestamp with time zone, text) TO service_role;

CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.set_updated_at() TO service_role;

DROP TRIGGER IF EXISTS trg_menu_category_updated ON public.menu_category;
CREATE TRIGGER trg_menu_category_updated BEFORE UPDATE ON public.menu_category FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_menu_item_updated ON public.menu_item;
CREATE TRIGGER trg_menu_item_updated BEFORE UPDATE ON public.menu_item FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_menu_item_extra_updated ON public.menu_item_extra;
CREATE TRIGGER trg_menu_item_extra_updated BEFORE UPDATE ON public.menu_item_extra FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_financial_entry_updated ON public.financial_entry;
CREATE TRIGGER trg_financial_entry_updated BEFORE UPDATE ON public.financial_entry FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_rider_updated ON public.rider;
CREATE TRIGGER trg_rider_updated BEFORE UPDATE ON public.rider FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_customer_updated ON public.customer;
CREATE TRIGGER trg_customer_updated BEFORE UPDATE ON public.customer FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_whatsapp_instances_updated ON public.whatsapp_instances;
CREATE TRIGGER trg_whatsapp_instances_updated BEFORE UPDATE ON public.whatsapp_instances FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_whatsapp_contact_state_updated ON public.whatsapp_contact_state;
CREATE TRIGGER trg_whatsapp_contact_state_updated BEFORE UPDATE ON public.whatsapp_contact_state FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_company_updated ON public.company;
CREATE TRIGGER trg_company_updated BEFORE UPDATE ON public.company FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_coupon_updated ON public.coupon;
CREATE TRIGGER trg_coupon_updated BEFORE UPDATE ON public.coupon FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_company_user_updated ON public.company_user;
CREATE TRIGGER trg_company_user_updated BEFORE UPDATE ON public.company_user FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_protect_last_company_admin ON public.company_user;
CREATE TRIGGER trg_protect_last_company_admin BEFORE DELETE OR UPDATE OF role, ativo ON public.company_user FOR EACH ROW EXECUTE FUNCTION protect_last_company_admin_v1();

DROP TRIGGER IF EXISTS trg_delivery_zone_updated ON public.delivery_zone;
CREATE TRIGGER trg_delivery_zone_updated BEFORE UPDATE ON public.delivery_zone FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_order_updated ON public."order";
CREATE TRIGGER trg_order_updated BEFORE UPDATE ON public."order" FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_app_config_updated ON public.app_config;
CREATE TRIGGER trg_app_config_updated BEFORE UPDATE ON public.app_config FOR EACH ROW EXECUTE FUNCTION set_updated_at();
