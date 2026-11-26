-- 20261023210000_foodcontrol_inventory_sales
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

ALTER TABLE public."order" ADD COLUMN IF NOT EXISTS inventory_reserved_at timestamptz;

CREATE OR REPLACE FUNCTION public.apply_order_inventory_delta_v1(_company_id uuid, _menu_item_id uuid, _delta numeric, _reason text, _notes text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.apply_order_inventory_delta_v1(uuid, uuid, numeric, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.apply_order_inventory_delta_v1(uuid, uuid, numeric, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.attach_internal_order_customer_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.attach_internal_order_customer_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.attach_internal_order_customer_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_order_item_inventory_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.reserve_order_item_inventory_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.reserve_order_item_inventory_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.restore_cancelled_order_inventory_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.restore_cancelled_order_inventory_v1() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.restore_cancelled_order_inventory_v1() TO service_role;

DROP TRIGGER IF EXISTS trg_reserve_order_item_inventory ON public.order_item;
CREATE TRIGGER trg_reserve_order_item_inventory AFTER INSERT ON public.order_item FOR EACH ROW EXECUTE FUNCTION reserve_order_item_inventory_v1();

DROP TRIGGER IF EXISTS trg_restore_cancelled_order_inventory ON public."order";
CREATE TRIGGER trg_restore_cancelled_order_inventory AFTER UPDATE OF status ON public."order" FOR EACH ROW EXECUTE FUNCTION restore_cancelled_order_inventory_v1();

DROP TRIGGER IF EXISTS trg_attach_internal_order_customer ON public."order";
CREATE TRIGGER trg_attach_internal_order_customer BEFORE INSERT ON public."order" FOR EACH ROW EXECUTE FUNCTION attach_internal_order_customer_v1();
