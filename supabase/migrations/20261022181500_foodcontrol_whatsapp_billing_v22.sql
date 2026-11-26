-- 20261022181500_foodcontrol_whatsapp_billing_v22
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

ALTER TABLE public.company ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'monthly'::text;

ALTER TABLE public.company ADD COLUMN IF NOT EXISTS monthly_order_limit integer NOT NULL DEFAULT 150;

ALTER TABLE public.company ADD COLUMN IF NOT EXISTS orders_unlimited boolean NOT NULL DEFAULT false;

ALTER TABLE public.company ADD COLUMN IF NOT EXISTS billing_day integer NOT NULL DEFAULT 1;

ALTER TABLE public.company ADD COLUMN IF NOT EXISTS overage_allowed boolean NOT NULL DEFAULT true;

ALTER TABLE public.company ADD COLUMN IF NOT EXISTS plan_notes text;

DO $$ BEGIN ALTER TABLE public.company ADD CONSTRAINT company_billing_cycle_check CHECK (billing_cycle IN ('monthly', 'annual')); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE public.company ADD CONSTRAINT company_billing_day_check CHECK (((billing_day >= 1) AND (billing_day <= 28))); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE public.company ADD CONSTRAINT company_monthly_order_limit_check CHECK (((monthly_order_limit >= 1) AND (monthly_order_limit <= 1000000))); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE public.company ADD CONSTRAINT company_plan_notes_check CHECK (((plan_notes IS NULL) OR (char_length(plan_notes) <= 1000))); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS whatsapp_opt_in boolean NOT NULL DEFAULT false;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS whatsapp_opt_in_at timestamptz;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS whatsapp_last_notified_status text;

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS whatsapp_last_notified_at timestamptz;

DO $$ BEGIN ALTER TABLE public."order" ADD CONSTRAINT order_whatsapp_last_notified_status_check CHECK (((whatsapp_last_notified_status IS NULL) OR (whatsapp_last_notified_status = ANY (ARRAY['novo'::text, 'preparo'::text, 'pronto'::text, 'saiu'::text, 'entregue'::text, 'cancelado'::text])))); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.whatsapp_instances ADD COLUMN IF NOT EXISTS status_notifications_enabled boolean NOT NULL DEFAULT true;

ALTER TABLE public.whatsapp_instances ADD COLUMN IF NOT EXISTS status_templates jsonb NOT NULL DEFAULT jsonb_build_object('novo', 'Oi, {cliente}! Recebemos o pedido #{pedido} no {restaurante}. Acompanhe: {link}', 'preparo', 'Seu pedido #{pedido} já está em preparo. Acompanhe: {link}', 'pronto', 'Seu pedido #{pedido} está pronto. Acompanhe: {link}', 'saiu', 'Seu pedido #{pedido} saiu para entrega. Acompanhe: {link}', 'entregue', 'Pedido #{pedido} entregue. Obrigado por pedir no {restaurante}!', 'cancelado', 'O pedido #{pedido} foi cancelado. Fale com {restaurante} se precisar de ajuda.');

DO $$ BEGIN ALTER TABLE public.whatsapp_instances ADD CONSTRAINT whatsapp_instances_status_templates_check CHECK (((jsonb_typeof(status_templates) = 'object'::text) AND (pg_column_size(status_templates) <= 12000))); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.whatsapp_contact_state ADD COLUMN IF NOT EXISTS transactional_opt_in boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.whatsapp_order_notification (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  order_id uuid REFERENCES public."order"(id) ON DELETE CASCADE NOT NULL,
  order_status text NOT NULL,
  phone_number text NOT NULL,
  message_id uuid REFERENCES public.whatsapp_message(id) ON DELETE SET NULL,
  provider_message_id text,
  status text NOT NULL DEFAULT 'queued'::text,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT whatsapp_order_notification_company_id_order_id_order_statu_key UNIQUE(company_id, order_id, order_status),
  CONSTRAINT whatsapp_order_notification_attempts_check CHECK (((attempts >= 0) AND (attempts <= 20))),
  CONSTRAINT whatsapp_order_notification_last_error_check CHECK (((last_error IS NULL) OR (char_length(last_error) <= 500))),
  CONSTRAINT whatsapp_order_notification_order_status_check CHECK (order_status IN ('novo', 'preparo', 'pronto', 'saiu', 'entregue', 'cancelado')),
  CONSTRAINT whatsapp_order_notification_phone_number_check CHECK ((phone_number ~ '^[0-9]{8,16}$'::text)),
  CONSTRAINT whatsapp_order_notification_status_check CHECK (status IN ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  CONSTRAINT whatsapp_order_notification_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_order_notification FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_order_notification FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_order_notification TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.whatsapp_order_notification FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.whatsapp_order_notification TO service_role;

ALTER TABLE public.whatsapp_order_notification ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_order_notification_tenant_all" ON public.whatsapp_order_notification;
CREATE POLICY "whatsapp_order_notification_tenant_all" ON public.whatsapp_order_notification AS PERMISSIVE FOR ALL TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin())
  WITH CHECK (company_id = public.current_company_id() OR public.is_super_admin());

CREATE INDEX IF NOT EXISTS idx_whatsapp_order_notification_provider ON public.whatsapp_order_notification USING btree (company_id, provider_message_id) WHERE (provider_message_id IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_whatsapp_order_notification_company_created ON public.whatsapp_order_notification USING btree (company_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_whatsapp_order_notification_updated ON public.whatsapp_order_notification;
CREATE TRIGGER trg_whatsapp_order_notification_updated BEFORE UPDATE ON public.whatsapp_order_notification FOR EACH ROW EXECUTE FUNCTION set_updated_at();
