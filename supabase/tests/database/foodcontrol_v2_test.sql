begin;

select plan(124);

select has_column('public', 'company', 'timezone', 'company has a restaurant timezone');
select has_column('public', 'order', 'client_token', 'orders have an idempotency token');
select has_table('public', 'coupon', 'coupon table exists');
select has_table('public', 'whatsapp_instances', 'isolated WhatsApp instances table exists');
select has_column('public', 'company', 'menu_banner_text', 'company has a public menu banner');
select has_column('public', 'company', 'satisfaction_enabled', 'company can control satisfaction');
select has_column('public', 'menu_item', 'dietary_tags', 'menu items have dietary badges');
select has_table('public', 'order_feedback', 'post-delivery feedback table exists');
select has_column('public', 'company', 'payment_methods', 'company controls payment methods');
select has_column('public', 'company', 'service_modes', 'company controls service channels');
select has_column('public', 'order', 'delivery_zone_id', 'orders retain the authoritative delivery zone');
select has_table('public', 'dining_table', 'restaurant tables exist');
select has_table('public', 'dining_session', 'open table tabs exist');
select has_column('public', 'menu_item', 'original_price', 'menu items retain the price before a discount');
select has_column('public', 'menu_item', 'is_combo', 'menu items can represent combos');
select has_column('public', 'menu_item', 'cost_price', 'menu items retain unit cost');
select has_column('public', 'menu_item', 'track_stock', 'menu items can enable stock control');
select has_column('public', 'customer', 'tags', 'customers support CRM tags');
select has_column('public', 'financial_entry', 'due_date', 'financial entries support due dates');
select has_table('public', 'supplier', 'supplier registry exists');
select has_table('public', 'inventory_movement', 'inventory audit trail exists');
select has_table('public', 'cash_session', 'daily cash sessions exist');
select has_table('public', 'cash_movement', 'cash movement audit trail exists');
select has_column(
  'public',
  'order',
  'inventory_reserved_at',
  'orders retain when controlled stock was reserved'
);
select ok(
  to_regprocedure('public.attach_internal_order_customer_v1()') is not null,
  'internal orders feed the customer CRM'
);
select ok(
  to_regprocedure('public.apply_order_inventory_delta_v1(uuid,uuid,numeric,text,text)') is not null,
  'atomic inventory delta helper exists'
);
select ok(
  to_regprocedure('public.reserve_order_item_inventory_v1()') is not null,
  'order lines reserve controlled stock'
);
select ok(
  to_regprocedure('public.restore_cancelled_order_inventory_v1()') is not null,
  'cancelled orders restore reserved stock'
);
select ok(
  to_regprocedure('public.rollback_cancelled_order_customer_metrics_v1()') is not null,
  'cancelled orders leave customer revenue and recurrence metrics'
);
select ok(
  not has_function_privilege('anon', 'public.attach_internal_order_customer_v1()', 'EXECUTE'),
  'anonymous users cannot invoke the internal CRM trigger function'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.apply_order_inventory_delta_v1(uuid,uuid,numeric,text,text)',
    'EXECUTE'
  ),
  'anonymous users cannot adjust order inventory'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.apply_order_inventory_delta_v1(uuid,uuid,numeric,text,text)',
    'EXECUTE'
  ),
  'browser clients cannot adjust order inventory directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.rollback_cancelled_order_customer_metrics_v1()',
    'EXECUTE'
  ),
  'browser clients cannot adjust customer metrics directly'
);
select has_trigger(
  'public',
  'order',
  'trg_attach_internal_order_customer',
  'orders attach internal customers before insert'
);
select has_trigger(
  'public',
  'order_item',
  'trg_reserve_order_item_inventory',
  'order items reserve controlled inventory'
);
select has_trigger(
  'public',
  'order',
  'trg_restore_cancelled_order_inventory',
  'order cancellation restores controlled inventory'
);
select has_trigger(
  'public',
  'order',
  'trg_rollback_cancelled_order_customer_metrics',
  'order cancellation rolls back customer metrics'
);
select has_column('public', 'menu_item', 'publication_status', 'menu items support safe draft publication');
select has_table('public', 'menu_option_group', 'reusable menu option groups exist');
select has_table('public', 'menu_option_value', 'menu option values exist');
select has_table('public', 'menu_item_option_group', 'products can attach reusable option groups');
select has_column('public', 'app_config', 'ai_ordering_enabled', 'SuperAdmin controls conversational ordering');
select ok(
  to_regprocedure('public.bootstrap_super_admin()') is not null,
  'clean remixes retain the first-user SuperAdmin bootstrap trigger function'
);
select ok(
  position(
    'ON CONFLICT (singleton) DO UPDATE'
    in pg_get_functiondef('public.bootstrap_super_admin()'::regprocedure)
  ) > 0,
  'SuperAdmin bootstrap recreates a missing app_config singleton atomically'
);
select has_column('public', 'whatsapp_instances', 'recovery_enabled', 'restaurants control cart recovery');
select has_column('public', 'menu_option_group', 'pricing_strategy', 'pizza groups support highest-price rules');
select has_column('public', 'delivery_zone', 'zone_type', 'delivery zones support neighborhoods and radius');
select has_column('public', 'order', 'cashback_redeemed', 'orders retain redeemed cashback');
select has_table('public', 'abandoned_cart', 'consent-bound abandoned carts exist');
select has_table('public', 'promotion_campaign', 'scheduled promotion campaigns exist');
select has_table('public', 'customer_wallet_ledger', 'customer cashback ledger exists');
select has_table('public', 'external_channel_connection', 'external restaurant channels exist');
select has_table('public', 'external_order_event', 'idempotent external event inbox exists');
select has_table('public', 'external_product_map', 'marketplace product mappings exist');
select ok(
  to_regprocedure('public.quote_delivery_radius_v1(text,numeric,numeric)') is not null,
  'server-side radius quote exists'
);
select ok(
  to_regprocedure(
    'public.create_public_order_v5(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb,text,numeric,numeric,numeric,boolean,boolean)'
  ) is not null,
  'atomic delivery V2.7 checkout exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.create_public_order_v5(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb,text,numeric,numeric,numeric,boolean,boolean)',
    'EXECUTE'
  ),
  'anon cannot call the atomic checkout directly'
);

select ok(
  to_regprocedure('public.adjust_inventory_v1(uuid,numeric,text,text,uuid,numeric)') is not null,
  'inventory adjustment function exists'
);
select ok(
  to_regprocedure('public.open_cash_session_v1(numeric,text)') is not null,
  'cash opening function exists'
);
select ok(
  to_regprocedure('public.register_cash_movement_v1(uuid,text,text,numeric,text,text)') is not null,
  'cash movement function exists'
);
select ok(
  to_regprocedure('public.close_cash_session_v1(uuid,numeric,text)') is not null,
  'cash closing function exists'
);
select ok(
  not has_function_privilege('anon', 'public.adjust_inventory_v1(uuid,numeric,text,text,uuid,numeric)', 'EXECUTE'),
  'anon cannot adjust inventory'
);
select ok(
  not has_function_privilege('anon', 'public.open_cash_session_v1(numeric,text)', 'EXECUTE'),
  'anon cannot open a cash session'
);
select ok(
  not has_function_privilege('anon', 'public.register_cash_movement_v1(uuid,text,text,numeric,text,text)', 'EXECUTE'),
  'anon cannot create cash movements'
);
select ok(
  not has_function_privilege('anon', 'public.close_cash_session_v1(uuid,numeric,text)', 'EXECUTE'),
  'anon cannot close a cash session'
);

select ok(
  to_regprocedure(
    'public.create_public_order_v4(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb)'
  ) is not null,
  'professional menu checkout function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.create_public_order_v4(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb)',
    'EXECUTE'
  ),
  'anon cannot call checkout pricing directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.create_public_order_v4(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb)',
    'EXECUTE'
  ),
  'authenticated browser clients cannot call public checkout pricing directly'
);
select ok(
  to_regprocedure('public.save_menu_option_group_v1(uuid,text,text,integer,integer,boolean,jsonb)') is not null,
  'atomic option group editor function exists'
);
select ok(
  to_regprocedure('public.save_menu_item_option_assignments_v1(uuid,uuid[])') is not null,
  'atomic product option assignment function exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.save_menu_option_group_v1(uuid,text,text,integer,integer,boolean,jsonb)',
    'EXECUTE'
  ),
  'anon cannot edit menu option groups'
);
select ok(
  to_regprocedure('public.create_staff_order_v2(text,text,text,uuid,integer,text,text,text,jsonb)') is not null,
  'staff orders support professional menu choices'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.create_staff_order_v2(text,text,text,uuid,integer,text,text,text,jsonb)',
    'EXECUTE'
  ),
  'anon cannot create professional staff orders'
);

select ok(
  to_regprocedure(
    'public.create_public_order_v3(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb)'
  ) is not null,
  'delivery-zone checkout function exists'
);
select ok(
  to_regprocedure(
    'public.create_staff_order_v1(text,text,text,uuid,integer,text,text,text,jsonb)'
  ) is not null,
  'staff order function exists'
);
select ok(
  to_regprocedure('public.close_dining_session_v1(uuid,text,text)') is not null,
  'table checkout function exists'
);
select ok(
  not has_function_privilege('anon', 'public.create_staff_order_v1(text,text,text,uuid,integer,text,text,text,jsonb)', 'EXECUTE'),
  'anon cannot create staff orders'
);

select ok(
  to_regprocedure(
    'public.create_public_order_v2(text,text,text,text,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb)'
  ) is not null,
  'server-side checkout function exists'
);

select ok(
  public.restaurant_open_at(
    '{"sex":"18:00-00:30"}'::jsonb,
    '2026-10-23 22:00:00+00'::timestamptz,
    'America/Sao_Paulo'
  ),
  'restaurant is open during the configured period'
);
select ok(
  public.restaurant_open_at(
    '{"sex":"18:00-00:30"}'::jsonb,
    '2026-10-24 03:15:00+00'::timestamptz,
    'America/Sao_Paulo'
  ),
  'overnight period remains open after midnight'
);
select ok(
  not public.restaurant_open_at(
    '{"sex":"18:00-00:30"}'::jsonb,
    '2026-10-24 03:45:00+00'::timestamptz,
    'America/Sao_Paulo'
  ),
  'overnight period closes at the configured time'
);

select is(
  (
    select count(*)
    from pg_policies
    where schemaname = 'public'
      and tablename in ('order', 'order_item')
      and policyname in (
        'anon can view order by id for active tenants',
        'anon can view order items for active tenants'
      )
  ),
  0::bigint,
  'legacy anonymous order read policies are removed'
);
select ok(
  not has_table_privilege('anon', 'public."order"', 'SELECT'),
  'anon cannot select orders directly'
);
select ok(
  not has_table_privilege('anon', 'public.order_item', 'INSERT'),
  'anon cannot insert order items directly'
);
select ok(
  not has_table_privilege('anon', 'public.order_feedback', 'INSERT'),
  'anon cannot insert feedback directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.order_feedback', 'INSERT'),
  'authenticated clients cannot forge feedback directly'
);

select has_table('public', 'public_api_rate_limit', 'public API rate-limit state exists');
select ok(
  to_regprocedure('public.create_own_company_v1(text,text,text,text,text,text)') is not null,
  'atomic self-onboarding function exists'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.create_own_company_v1(text,text,text,text,text,text)',
    'EXECUTE'
  ),
  'authenticated users can call validated self-onboarding'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.create_own_company_v1(text,text,text,text,text,text)',
    'EXECUTE'
  ),
  'anonymous users cannot create a restaurant'
);
select ok(
  not has_table_privilege('anon', 'public.app_config', 'SELECT'),
  'anonymous users cannot read app configuration'
);
select ok(
  has_column_privilege('anon', 'public.company', 'name', 'SELECT'),
  'public menu can read the restaurant name'
);
select ok(
  not has_column_privilege('anon', 'public.company', 'cnpj', 'SELECT'),
  'public menu cannot read company tax identifiers'
);
select ok(
  has_column_privilege('anon', 'public.menu_item', 'name', 'SELECT'),
  'public menu can read product names'
);
select ok(
  not has_column_privilege('anon', 'public.menu_item', 'cost_price', 'SELECT'),
  'public menu cannot read product costs'
);
select ok(
  not has_table_privilege('authenticated', 'public.company', 'INSERT'),
  'browser clients cannot insert companies directly'
);
select ok(
  not has_column_privilege('authenticated', 'public.company', 'plano', 'UPDATE'),
  'restaurant users cannot change their billing plan'
);
select ok(
  has_column_privilege('authenticated', 'public.company', 'name', 'UPDATE'),
  'restaurant admins can update safe profile fields'
);
select ok(
  not has_table_privilege('authenticated', 'public.company_user', 'INSERT'),
  'browser clients cannot self-assign a membership'
);
select ok(
  not has_function_privilege('anon', 'public.quote_delivery_radius_v1(text,numeric,numeric)', 'EXECUTE'),
  'anonymous clients cannot invoke radius pricing directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.quote_delivery_radius_v1(text,numeric,numeric)', 'EXECUTE'),
  'authenticated clients cannot invoke radius pricing directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.apply_delivery_v27_pricing_v1(uuid)', 'EXECUTE'),
  'authenticated clients cannot invoke delivery pricing directly'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.save_menu_option_group_v2(uuid,text,text,integer,integer,boolean,text,text,jsonb)',
    'EXECUTE'
  ),
  'anonymous clients cannot edit professional menu groups'
);
select ok(
  to_regprocedure(
    'public.create_public_order_v6(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb,text,numeric,numeric,numeric,boolean,boolean)'
  ) is not null,
  'plan-enforced public checkout exists'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.create_public_order_v6(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb,text,numeric,numeric,numeric,boolean,boolean)',
    'EXECUTE'
  ),
  'anonymous clients cannot invoke plan-enforced checkout directly'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.create_public_order_v6(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb,text,numeric,numeric,numeric,boolean,boolean)',
    'EXECUTE'
  ),
  'authenticated browser clients cannot invoke plan-enforced checkout directly'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.create_public_order_v6(text,text,text,jsonb,uuid,text,text,numeric,timestamp with time zone,text,text,uuid,jsonb,text,numeric,numeric,numeric,boolean,boolean)',
    'EXECUTE'
  ),
  'server role can create plan-enforced orders'
);
select ok(
  to_regprocedure('public.consume_public_rate_limit_v1(text,text,integer,integer)') is not null,
  'atomic public rate-limit function exists'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.consume_public_rate_limit_v1(text,text,integer,integer)',
    'EXECUTE'
  ),
  'browser clients cannot manipulate rate limits'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.consume_public_rate_limit_v1(text,text,integer,integer)',
    'EXECUTE'
  ),
  'server role can consume public rate limits'
);
select ok(
  not has_table_privilege('anon', 'public.public_api_rate_limit', 'SELECT'),
  'anonymous users cannot inspect rate-limit keys'
);
select is(
  (
    select count(*)
    from pg_policies
    where schemaname = 'public'
      and ((tablename = 'company' and policyname = 'co_insert_auth')
        or (tablename = 'company_user' and policyname = 'cu_insert'))
  ),
  0::bigint,
  'unsafe company and membership insert policies are removed'
);
select ok(
  to_regprocedure('public.current_company_role()') is not null,
  'current tenant role helper exists'
);
select ok(
  not has_function_privilege('anon', 'public.current_company_role()', 'EXECUTE'),
  'anonymous users cannot inspect tenant roles'
);
select ok(
  not has_column_privilege('authenticated', 'public.company', 'status', 'UPDATE'),
  'restaurant users cannot reactivate or suspend themselves'
);

insert into public.company (id, name, slug)
values (
  '10000000-0000-4000-8000-000000000001',
  'Restaurante QA de banco',
  'restaurante-qa-banco'
);

insert into public.menu_item (
  id, company_id, name, price, cost_price, track_stock, stock_quantity, publication_status
) values (
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'Produto QA controlado',
  59.90,
  20,
  true,
  5,
  'published'
);

insert into public."order" (
  id, company_id, customer_name, customer_phone, type, status, payment_method,
  payment_status, subtotal, delivery_fee, discount, total
) values (
  '30000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  'Cliente interno QA',
  '(51) 90000-0099',
  'dine_in',
  'novo',
  'credit_card_on_delivery',
  'pendente',
  59.90,
  0,
  0,
  59.90
);

select ok(
  (select customer_id is not null from public."order"
   where id = '30000000-0000-4000-8000-000000000001'),
  'a dining-room order is linked to the CRM customer'
);
select is(
  (select count(*) from public.customer
   where company_id = '10000000-0000-4000-8000-000000000001' and phone = '51900000099'),
  1::bigint,
  'the internal customer is normalized and created once'
);

insert into public.order_item (
  order_id, menu_item_id, name, qty, unit_price, total, extras
) values (
  '30000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'Produto QA controlado',
  1,
  59.90,
  59.90,
  '[]'::jsonb
);

select is(
  (select stock_quantity from public.menu_item
   where id = '20000000-0000-4000-8000-000000000001'),
  4::numeric,
  'a confirmed order line decrements controlled stock'
);
select ok(
  (select inventory_reserved_at is not null from public."order"
   where id = '30000000-0000-4000-8000-000000000001'),
  'the order records that stock was reserved'
);

update public."order"
set status = 'cancelado'
where id = '30000000-0000-4000-8000-000000000001';

select is(
  (select stock_quantity from public.menu_item
   where id = '20000000-0000-4000-8000-000000000001'),
  5::numeric,
  'cancelling the order restores controlled stock exactly once'
);
select is(
  (select count(*) from public.inventory_movement
   where menu_item_id = '20000000-0000-4000-8000-000000000001'),
  2::bigint,
  'sale and cancellation both leave an inventory audit trail'
);
select is(
  (select total_orders from public.customer
   where company_id = '10000000-0000-4000-8000-000000000001' and phone = '51900000099'),
  0,
  'a cancelled order no longer counts toward customer recurrence'
);
select is(
  (select total_spent from public.customer
   where company_id = '10000000-0000-4000-8000-000000000001' and phone = '51900000099'),
  0::numeric,
  'a cancelled order no longer inflates customer lifetime value'
);

update public."order"
set status = 'cancelado'
where id = '30000000-0000-4000-8000-000000000001';

select is(
  (select total_orders from public.customer
   where company_id = '10000000-0000-4000-8000-000000000001' and phone = '51900000099'),
  0,
  'repeating the cancelled status is idempotent for customer metrics'
);

select * from finish();
rollback;
