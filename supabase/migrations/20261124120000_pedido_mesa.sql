-- Café da Ane: o cliente faz o pedido da mesa pelo QR Code impresso nela.
-- Reaproveita create_public_order_v6 (preços recalculados no banco, limite mensal,
-- idempotência pelo _client_token) e depois marca o pedido como salão, na mesa certa.

CREATE OR REPLACE FUNCTION public.create_public_table_order_v1(
  _slug text,
  _qr_token uuid,
  _customer_name text,
  _customer_phone text,
  _payment_method text,
  _notes text,
  _client_token uuid,
  _lines jsonb
)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
$function$;

REVOKE ALL ON FUNCTION public.create_public_table_order_v1(text, uuid, text, text, text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_public_table_order_v1(text, uuid, text, text, text, text, uuid, jsonb) TO service_role;

-- Nome da mesa para o cardápio público mostrar "Mesa 3" a partir do QR.
CREATE OR REPLACE FUNCTION public.get_public_table_v1(_slug text, _qr_token uuid)
 RETURNS TABLE(name text)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT t.name
  FROM public.dining_table t
  JOIN public.company c ON c.id = t.company_id
  WHERE c.slug = _slug AND t.qr_token = _qr_token AND t.active;
$function$;

REVOKE ALL ON FUNCTION public.get_public_table_v1(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_table_v1(text, uuid) TO anon, authenticated, service_role;
