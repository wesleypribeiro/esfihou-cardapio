-- 20261022233000_foodcontrol_sales_intelligence_v24
-- Reconstructed from the live Lovable Cloud schema (pg catalog) on 2026-11-24.
-- Idempotent: safe to re-run against the existing database.

CREATE OR REPLACE FUNCTION public.sales_intelligence_v1(_date_from date, _date_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.sales_intelligence_v1(date, date) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.sales_intelligence_v1(date, date) TO authenticated;

GRANT EXECUTE ON FUNCTION public.sales_intelligence_v1(date, date) TO service_role;
