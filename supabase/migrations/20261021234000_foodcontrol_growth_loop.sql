-- 20261021234000_foodcontrol_growth_loop
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

REVOKE ALL PRIVILEGES ON TABLE public.order_feedback FROM anon, authenticated;

CREATE TABLE public.order_feedback (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.company(id) ON DELETE CASCADE NOT NULL,
  order_id uuid UNIQUE REFERENCES public."order"(id) ON DELETE CASCADE NOT NULL,
  rating smallint NOT NULL,
  comment text,
  would_order_again boolean NOT NULL DEFAULT true,
  source text NOT NULL DEFAULT 'tracking'::text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_feedback_comment_check CHECK (((comment IS NULL) OR ((char_length(TRIM(BOTH FROM comment)) >= 2) AND (char_length(TRIM(BOTH FROM comment)) <= 500)))),
  CONSTRAINT order_feedback_rating_check CHECK (((rating >= 1) AND (rating <= 5))),
  CONSTRAINT order_feedback_source_check CHECK ((source = 'tracking'::text)),
  CONSTRAINT order_feedback_pkey PRIMARY KEY(id)
);

REVOKE ALL PRIVILEGES ON TABLE public.order_feedback FROM anon;

REVOKE ALL PRIVILEGES ON TABLE public.order_feedback FROM authenticated;

GRANT SELECT ON TABLE public.order_feedback TO authenticated;

REVOKE ALL PRIVILEGES ON TABLE public.order_feedback FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_feedback TO service_role;

ALTER TABLE public.order_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "order_feedback_tenant_select" ON public.order_feedback;
CREATE POLICY "order_feedback_tenant_select" ON public.order_feedback AS PERMISSIVE FOR SELECT TO public
  USING (company_id = public.current_company_id() OR public.is_super_admin());

CREATE INDEX IF NOT EXISTS idx_order_feedback_company_created ON public.order_feedback USING btree (company_id, created_at DESC);
