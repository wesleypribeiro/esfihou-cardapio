/* eslint-disable @typescript-eslint/no-explicit-any -- The provider payload is validated before use. */

type AiOrderInput = {
  db: any;
  company: { id: string; name: string; slug: string };
  phoneNumber: string;
  contactName: string | null;
  message: string;
  origin: string;
  model: string;
  prompt: string;
  maxTurns: number;
};

type AiAction = {
  action: "add" | "remove" | "show_cart" | "checkout" | "message";
  menuItemId?: string | null;
  quantity?: number | null;
  customerName?: string | null;
  orderType?: "delivery" | "pickup" | null;
  street?: string | null;
  number?: string | null;
  neighborhood?: string | null;
  complement?: string | null;
  reference?: string | null;
  deliveryZoneId?: string | null;
  paymentMethod?:
    | "cash_on_delivery"
    | "credit_card_on_delivery"
    | "debit_card_on_delivery"
    | "pix_on_delivery"
    | null;
  notes?: string | null;
  reply?: string | null;
};
type MenuContextItem = { id: string; name: string; description: string | null; price: number };
type ZoneContextItem = { id: string; name: string; type: string };

function money(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function outputText(payload: any) {
  if (typeof payload?.output_text === "string") return payload.output_text;
  for (const output of payload?.output ?? []) {
    for (const content of output?.content ?? []) {
      if (typeof content?.text === "string") return content.text;
    }
  }
  return "";
}

async function requestAction(input: {
  apiKey: string;
  model: string;
  system: string;
  message: string;
}) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      input: [
        { role: "system", content: input.system },
        { role: "user", content: input.message },
      ],
      max_output_tokens: 450,
      text: {
        format: {
          type: "json_schema",
          name: "foodcontrol_order_action",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: [
              "action",
              "menuItemId",
              "quantity",
              "customerName",
              "orderType",
              "street",
              "number",
              "neighborhood",
              "complement",
              "reference",
              "deliveryZoneId",
              "paymentMethod",
              "notes",
              "reply",
            ],
            properties: {
              action: { enum: ["add", "remove", "show_cart", "checkout", "message"] },
              menuItemId: { type: ["string", "null"] },
              quantity: { type: ["integer", "null"], minimum: 1, maximum: 20 },
              customerName: { type: ["string", "null"], maxLength: 120 },
              orderType: { enum: ["delivery", "pickup", null] },
              street: { type: ["string", "null"], maxLength: 160 },
              number: { type: ["string", "null"], maxLength: 30 },
              neighborhood: { type: ["string", "null"], maxLength: 120 },
              complement: { type: ["string", "null"], maxLength: 120 },
              reference: { type: ["string", "null"], maxLength: 180 },
              deliveryZoneId: { type: ["string", "null"] },
              paymentMethod: {
                enum: [
                  "cash_on_delivery",
                  "credit_card_on_delivery",
                  "debit_card_on_delivery",
                  "pix_on_delivery",
                  null,
                ],
              },
              notes: { type: ["string", "null"], maxLength: 500 },
              reply: { type: ["string", "null"], maxLength: 500 },
            },
          },
        },
      },
    }),
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`OpenAI respondeu ${response.status}`);
  const payload = await response.json();
  return JSON.parse(outputText(payload)) as AiAction;
}

export async function tryRestaurantAiOrder(input: AiOrderInput): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const [{ data: menu }, { data: zones }, { data: currentSession }] = await Promise.all([
    input.db
      .from("menu_item")
      .select("id,name,description,price")
      .eq("company_id", input.company.id)
      .eq("available", true)
      .eq("publication_status", "published")
      .order("featured", { ascending: false })
      .order("name")
      .limit(60),
    input.db
      .from("delivery_zone")
      .select("id,name,zone_type,min_order,delivery_fee")
      .eq("company_id", input.company.id)
      .eq("active", true)
      .order("sort_order")
      .limit(80),
    input.db
      .from("whatsapp_cart_session")
      .select("id,cart,context,turn_count,state")
      .eq("company_id", input.company.id)
      .eq("phone_number", input.phoneNumber)
      .maybeSingle(),
  ]);

  const cart = Array.isArray(currentSession?.cart) ? currentSession.cart : [];
  const maxTurns = Math.max(1, Math.min(40, input.maxTurns));
  if (Number(currentSession?.turn_count ?? 0) >= maxTurns) {
    await input.db
      .from("whatsapp_contact_state")
      .update({ human_handoff: true, conversation_status: "open" })
      .eq("company_id", input.company.id)
      .eq("phone_number", input.phoneNumber);
    return `Vou chamar a equipe para continuar com você. Enquanto isso, o cardápio está aqui: ${input.origin}/pedir/${input.company.slug}`;
  }

  const menuRows: MenuContextItem[] = (menu ?? []).map((item: any) => ({
    id: item.id,
    name: item.name,
    description: item.description,
    price: Number(item.price),
  }));
  const zoneRows: ZoneContextItem[] = (zones ?? []).map((zone: any) => ({
    id: zone.id,
    name: zone.name,
    type: zone.zone_type,
  }));
  const system = `${input.prompt}\n\nVocê é o atendente de ${input.company.name}. Escolha apenas IDs presentes no catálogo abaixo. Nunca calcule ou invente preço, taxa, desconto, prazo ou disponibilidade. O servidor valida tudo. Produtos com personalizações complexas devem ser finalizados no cardápio seguro. Para checkout delivery, só use checkout quando nome, rua, número, bairro, zona e pagamento estiverem claros. Para retirada, endereço e zona podem ser nulos. Se faltar algo, use message e faça uma única pergunta objetiva.\nCATÁLOGO=${JSON.stringify(menuRows)}\nZONAS=${JSON.stringify(zoneRows)}\nCARRINHO=${JSON.stringify(cart)}`;

  let action: AiAction;
  try {
    action = await requestAction({
      apiKey,
      model: input.model,
      system,
      message: input.message,
    });
  } catch (error) {
    console.error("[foodcontrol.ai-order]", error instanceof Error ? error.message : error);
    return null;
  }

  const byId = new Map<string, MenuContextItem>(
    menuRows.map((item: MenuContextItem) => [item.id, item]),
  );
  let nextCart = [...cart];
  let state = currentSession?.state || "browsing";
  let reply = "";

  if (action.action === "add" || action.action === "remove") {
    const item = action.menuItemId ? byId.get(action.menuItemId) : null;
    if (!item)
      return `Não encontrei esse item no cardápio. Veja as opções: ${input.origin}/pedir/${input.company.slug}`;
    const quantity = Math.max(1, Math.min(20, Number(action.quantity || 1)));
    const existing = nextCart.find((line: any) => line.menu_item_id === item.id);
    if (action.action === "remove") {
      nextCart = nextCart.filter((line: any) => line.menu_item_id !== item.id);
      reply = `${item.name} foi removido. Quer acrescentar mais alguma coisa?`;
    } else if (existing) {
      existing.qty = Math.min(50, Number(existing.qty || 0) + quantity);
      reply = `${item.name} foi atualizado para ${existing.qty} unidade(s). Quer mais alguma coisa?`;
    } else {
      nextCart.push({ menu_item_id: item.id, qty: quantity, extras: [], options: [], notes: "" });
      reply = `${quantity}x ${item.name} entrou no carrinho. Quer mais alguma coisa?`;
    }
  } else if (action.action === "show_cart") {
    if (!nextCart.length) reply = "Seu carrinho está vazio. O que você gostaria de pedir?";
    else {
      const lines = nextCart
        .map((line: any) => {
          const item = byId.get(line.menu_item_id);
          return item ? `${line.qty}x ${item.name} (${money(item.price * line.qty)})` : null;
        })
        .filter(Boolean);
      reply = `Seu carrinho:\n${lines.join("\n")}\nOs valores finais, promoções e entrega são validados na confirmação.`;
    }
  } else if (action.action === "checkout") {
    if (!nextCart.length) return "Seu carrinho está vazio. Diga o item que deseja pedir.";
    const name = action.customerName?.trim() || input.contactName?.trim() || "";
    const orderType = action.orderType;
    const payment = action.paymentMethod;
    const zoneValid =
      action.deliveryZoneId &&
      zoneRows.some((zone: ZoneContextItem) => zone.id === action.deliveryZoneId);
    const deliveryComplete =
      orderType === "pickup" ||
      (action.street?.trim() && action.number?.trim() && action.neighborhood?.trim() && zoneValid);
    if (name.length < 2 || !orderType || !payment || !deliveryComplete) {
      state = "collecting_address";
      reply =
        action.reply?.trim() ||
        "Para confirmar, preciso do seu nome, entrega ou retirada, endereço/bairro e pagamento na entrega.";
    } else {
      const clientToken = crypto.randomUUID();
      const { data: orderId, error } = await input.db.rpc("create_public_order_v6", {
        _slug: input.company.slug,
        _customer_name: name,
        _customer_phone: input.phoneNumber,
        _customer_address:
          orderType === "delivery"
            ? {
                street: action.street,
                number: action.number,
                neighborhood: action.neighborhood,
                complement: action.complement || "",
                reference: action.reference || "",
              }
            : {},
        _delivery_zone_id: orderType === "delivery" ? action.deliveryZoneId : null,
        _order_type: orderType,
        _payment_method: payment,
        _payment_change_for: null,
        _scheduled_for: null,
        _notes: action.notes || "Pedido feito pelo WhatsApp com assistência de IA",
        _coupon_code: null,
        _client_token: clientToken,
        _lines: nextCart,
        _source: "whatsapp",
        _delivery_latitude: null,
        _delivery_longitude: null,
        _delivery_distance_km: null,
        _whatsapp_opt_in: true,
        _use_cashback: false,
      });
      if (error) {
        console.error("[foodcontrol.whatsapp-ai-order]", error.message);
        reply = `Ainda não consegui confirmar o pedido. Revise os dados ou finalize com segurança aqui: ${input.origin}/pedir/${input.company.slug}`;
      } else {
        nextCart = [];
        state = "converted";
        reply = `Pedido #${String(orderId).slice(0, 8).toUpperCase()} confirmado! O pagamento será na entrega. Acompanhe: ${input.origin}/pedir/${input.company.slug}/status/${orderId}`;
      }
    }
  } else {
    reply =
      action.reply?.trim() ||
      `Veja o cardápio completo: ${input.origin}/pedir/${input.company.slug}`;
  }

  await input.db.from("whatsapp_cart_session").upsert(
    {
      company_id: input.company.id,
      phone_number: input.phoneNumber,
      customer_name: input.contactName,
      state,
      cart: nextCart,
      context: {},
      turn_count: Number(currentSession?.turn_count ?? 0) + 1,
      last_message_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    },
    { onConflict: "company_id,phone_number" },
  );
  return reply.slice(0, 3000);
}
