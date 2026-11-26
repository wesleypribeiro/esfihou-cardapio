-- 20261024093000_foodcontrol_order_financial_sync
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

CREATE UNIQUE INDEX IF NOT EXISTS financial_entry_reference_order_unique ON public.financial_entry USING btree (reference_order_id) WHERE (reference_order_id IS NOT NULL);

CREATE UNIQUE INDEX IF NOT EXISTS cash_movement_sale_reference_order_unique ON public.cash_movement USING btree (reference_order_id) WHERE ((reference_order_id IS NOT NULL) AND (movement_type = 'sale'::text));

CREATE OR REPLACE FUNCTION public.sync_order_financials_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.sync_order_financials_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.sync_order_financials_v1() TO authenticated;

GRANT EXECUTE ON FUNCTION public.sync_order_financials_v1() TO service_role;

DROP TRIGGER IF EXISTS trg_order_financial_sync ON public."order";
CREATE TRIGGER trg_order_financial_sync AFTER INSERT OR UPDATE OF status, total, delivered_at, payment_method ON public."order" FOR EACH ROW EXECUTE FUNCTION sync_order_financials_v1();
