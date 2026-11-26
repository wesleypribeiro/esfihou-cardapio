/* eslint-disable @typescript-eslint/no-explicit-any -- New RPC type is generated after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { normalizeBrazilPhone } from "@/lib/input-format";
import { consumePublicRateLimit, rateLimitResponse } from "@/lib/public-rate-limit.server";

const requestSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  customer: z.object({
    name: z.string().trim().min(2).max(120),
    phone: z
      .string()
      .trim()
      .max(30)
      .transform(normalizeBrazilPhone)
      .refine((value) => /^\d{10,11}$/.test(value)),
    address: z
      .union([
        z.object({
          street: z.string().trim().max(160).default(""),
          number: z.string().trim().max(30).default(""),
          complement: z.string().trim().max(120).default(""),
          neighborhood: z.string().trim().max(120).default(""),
          reference: z.string().trim().max(180).default(""),
          latitude: z.number().min(-90).max(90).nullable().optional(),
          longitude: z.number().min(-180).max(180).nullable().optional(),
        }),
        z.string().trim().max(500),
      ])
      .transform((value) =>
        typeof value === "string"
          ? {
              street: value,
              number: "s/n",
              complement: "",
              neighborhood: "Não informado",
              reference: "",
              latitude: null,
              longitude: null,
            }
          : value,
      ),
    notes: z.string().trim().max(800).default(""),
  }),
  orderType: z.enum(["delivery", "pickup", "dine_in"]),
  // Café da Ane: código do QR Code da mesa (dining_table.qr_token), só no pedido do salão.
  tableToken: z.string().uuid().nullable().default(null),
  deliveryZoneId: z.string().uuid().nullable().default(null),
  paymentMethod: z.enum([
    "cash_on_delivery",
    "credit_card_on_delivery",
    "debit_card_on_delivery",
    "pix_on_delivery",
    "card_on_delivery",
  ]),
  changeFor: z.number().positive().nullable(),
  scheduledFor: z.string().datetime().nullable(),
  couponCode: z.string().trim().max(40).nullable().default(null),
  useCashback: z.boolean().default(false),
  whatsappOptIn: z.boolean().default(false),
  orderToken: z.string().uuid(),
  lines: z
    .array(
      z.object({
        menuItemId: z.string().uuid(),
        qty: z.number().int().min(1).max(50),
        extras: z
          .array(
            z.object({
              id: z.string().uuid(),
              qty: z.number().int().min(1).max(20),
            }),
          )
          .max(30),
        options: z
          .array(
            z.object({
              id: z.string().uuid(),
              qty: z.number().int().min(1).max(20),
            }),
          )
          .max(50)
          .default([]),
        notes: z.string().trim().max(500).default(""),
      }),
    )
    .min(1)
    .max(50),
});

const SAFE_DATABASE_ERRORS = [
  "Mesa inválida",
  "Restaurante indisponível",
  "Informe seu nome",
  "Informe um telefone válido",
  "Tipo de pedido inválido",
  "Esta modalidade está indisponível",
  "Informe o endereço completo de entrega",
  "Escolha um bairro atendido",
  "Forma de pagamento indisponível",
  "Agende entre",
  "O restaurante está fechado no horário escolhido",
  "Este restaurante não aceita pedidos agendados",
  "Carrinho inválido",
  "Quantidade inválida",
  "Um item do carrinho",
  "Um adicional do carrinho",
  "Uma personalização do carrinho",
  "Escolha as opções obrigatórias",
  "O pedido mínimo é",
  "Cupom inválido ou expirado",
  "Este cupom exige",
  "O valor para troco",
  "Os dados do pedido excedem",
  "A observação de um item excede",
  "Identificador do pedido inválido",
  "Limite mensal de pedidos atingido",
];

function safeOrderError(message: string | undefined) {
  const normalized = message?.trim() || "";
  return SAFE_DATABASE_ERRORS.some((prefix) => normalized.startsWith(prefix))
    ? normalized
    : "Não foi possível criar o pedido.";
}

export const Route = createFileRoute("/api/public/orders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 64_000) {
          return Response.json({ error: "Pedido muito grande." }, { status: 413 });
        }
        let input: unknown = null;
        try {
          input = JSON.parse(raw);
        } catch {
          // The validation response below intentionally stays generic.
        }
        const parsed = requestSchema.safeParse(input);
        if (!parsed.success) {
          return Response.json({ error: "Revise os dados do pedido." }, { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const payload = parsed.data;
        const db = supabaseAdmin as any;
        const ipLimit = await consumePublicRateLimit({
          request,
          db,
          scope: "public-order-ip",
          identity: payload.slug,
          limit: 30,
          windowSeconds: 15 * 60,
        });
        const ipLimitResponse = rateLimitResponse(ipLimit, 15 * 60);
        if (ipLimitResponse) return ipLimitResponse;
        const phoneLimit = await consumePublicRateLimit({
          request,
          db,
          scope: "public-order-phone",
          identity: `${payload.slug}|${payload.customer.phone}`,
          limit: 8,
          windowSeconds: 15 * 60,
        });
        const phoneLimitResponse = rateLimitResponse(phoneLimit, 15 * 60);
        if (phoneLimitResponse) return phoneLimitResponse;
        let deliveryZoneId = payload.deliveryZoneId;
        let deliveryDistanceKm: number | null = null;
        if (
          payload.orderType === "delivery" &&
          typeof payload.customer.address !== "string" &&
          payload.customer.address.latitude != null &&
          payload.customer.address.longitude != null
        ) {
          const { data: quote, error: quoteError } = await (supabaseAdmin as any).rpc(
            "quote_delivery_radius_v1",
            {
              _slug: payload.slug,
              _latitude: payload.customer.address.latitude,
              _longitude: payload.customer.address.longitude,
            },
          );
          const selectedQuote = Array.isArray(quote) ? quote[0] : null;
          if (quoteError || !selectedQuote) {
            return Response.json(
              { error: "Este endereço está fora da área de entrega." },
              { status: 400 },
            );
          }
          deliveryZoneId = selectedQuote.zone_id;
          deliveryDistanceKm = Number(selectedQuote.distance_km);
        }
        const address =
          typeof payload.customer.address === "string" ? null : payload.customer.address;
        if (payload.orderType === "dine_in" && !payload.tableToken) {
          return Response.json(
            { error: "Leia o QR Code da mesa para pedir no salão." },
            { status: 400 },
          );
        }
        const linhas = payload.lines.map((line) => ({
          menu_item_id: line.menuItemId,
          qty: line.qty,
          extras: line.extras,
          options: line.options,
          notes: line.notes,
        }));
        const { data, error } =
          payload.orderType === "dine_in"
            ? await db.rpc("create_public_table_order_v1", {
                _slug: payload.slug,
                _qr_token: payload.tableToken,
                _customer_name: payload.customer.name,
                _customer_phone: payload.customer.phone,
                _payment_method: payload.paymentMethod,
                _notes: payload.customer.notes,
                _client_token: payload.orderToken,
                _lines: linhas,
              })
            : await db.rpc("create_public_order_v6", {
                _slug: payload.slug,
                _customer_name: payload.customer.name,
                _customer_phone: payload.customer.phone,
                _customer_address: payload.customer.address,
                _delivery_zone_id: deliveryZoneId,
                _order_type: payload.orderType,
                _payment_method: payload.paymentMethod,
                _payment_change_for: payload.changeFor,
                _scheduled_for: payload.scheduledFor,
                _notes: payload.customer.notes,
                _coupon_code: payload.couponCode,
                _client_token: payload.orderToken,
                _source: "cardapio",
                _delivery_latitude: address?.latitude ?? null,
                _delivery_longitude: address?.longitude ?? null,
                _delivery_distance_km: deliveryDistanceKm,
                _whatsapp_opt_in: payload.whatsappOptIn,
                _use_cashback: payload.useCashback,
                _lines: linhas,
              });

        if (error) {
          console.error("[foodcontrol.public-order]", error.message);
          return Response.json({ error: safeOrderError(error.message) }, { status: 400 });
        }
        const orderId = String(data);
        if (payload.whatsappOptIn) {
          try {
            const { data: orderOwner, error: ownerError } = await (supabaseAdmin as any)
              .from("order")
              .select("company_id")
              .eq("id", orderId)
              .single();
            if (ownerError || !orderOwner) throw ownerError || new Error("Pedido sem restaurante.");
            const { sendOrderStatusWhatsapp } = await import("@/lib/order-whatsapp.server");
            await sendOrderStatusWhatsapp({
              db: supabaseAdmin as any,
              companyId: orderOwner.company_id,
              orderId,
              orderStatus: "novo",
              origin: new URL(request.url).origin,
            });
          } catch (consentError) {
            console.error(
              "[foodcontrol.whatsapp-order-consent]",
              consentError instanceof Error ? consentError.message : consentError,
            );
          }
        }
        return Response.json({ orderId }, { status: 201 });
      },
    },
  },
});
