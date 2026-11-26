/* eslint-disable @typescript-eslint/no-explicit-any -- V2.7 tables are generated after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { consumePublicRateLimit, rateLimitResponse } from "@/lib/public-rate-limit.server";

const lineSchema = z.object({
  menuItemId: z.string().uuid(),
  qty: z.number().int().min(1).max(50),
  extras: z
    .array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) }))
    .max(30),
  options: z
    .array(z.object({ id: z.string().uuid(), qty: z.number().int().min(1).max(20) }))
    .max(50),
  notes: z.string().trim().max(500).default(""),
});
const schema = z.object({
  slug: z.string().trim().min(1).max(120),
  customerName: z.string().trim().min(2).max(120),
  phoneNumber: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .pipe(z.string().min(10).max(16)),
  whatsappOptIn: z.literal(true),
  clientToken: z.string().uuid(),
  lines: z.array(lineSchema).min(1).max(50),
});

export const Route = createFileRoute("/api/public/cart-session")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") || "";
        if (!/^[0-9a-f-]{36}$/i.test(token))
          return Response.json({ error: "Link inválido." }, { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const getLimit = await consumePublicRateLimit({
          request,
          db: supabaseAdmin as any,
          scope: "public-cart-read",
          limit: 60,
          windowSeconds: 15 * 60,
        });
        const getLimitResponse = rateLimitResponse(getLimit, 15 * 60);
        if (getLimitResponse) return getLimitResponse;
        const { data, error } = await (supabaseAdmin as any)
          .from("abandoned_cart")
          .select("customer_name,phone_number,cart,status,client_token,company!inner(slug)")
          .eq("public_token", token)
          .in("status", ["active", "recovered"])
          .gt("expires_at", new Date().toISOString())
          .maybeSingle();
        if (error || !data)
          return Response.json({ error: "Carrinho expirado ou indisponível." }, { status: 404 });
        return Response.json({
          customerName: data.customer_name,
          phoneNumber: data.phone_number,
          cart: data.cart,
          clientToken: data.client_token,
          slug: Array.isArray(data.company) ? data.company[0]?.slug : data.company?.slug,
        });
      },
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 64_000)
          return Response.json({ error: "Carrinho muito grande." }, { status: 413 });
        let input: unknown;
        try {
          input = JSON.parse(raw);
        } catch {
          return Response.json({ error: "Dados inválidos." }, { status: 400 });
        }
        const parsed = schema.safeParse(input);
        if (!parsed.success) return Response.json({ saved: false }, { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const cartLimit = await consumePublicRateLimit({
          request,
          db,
          scope: "public-cart-write",
          identity: `${parsed.data.slug}|${parsed.data.phoneNumber}`,
          limit: 60,
          windowSeconds: 15 * 60,
        });
        const cartLimitResponse = rateLimitResponse(cartLimit, 15 * 60);
        if (cartLimitResponse) return cartLimitResponse;
        const { data: company } = await db
          .from("company")
          .select("id")
          .eq("slug", parsed.data.slug.toLowerCase())
          .in("status", ["trial", "active"])
          .maybeSingle();
        if (!company) return Response.json({ saved: false }, { status: 404 });
        const { data: instance } = await db
          .from("whatsapp_instances")
          .select("recovery_enabled,recovery_delay_minutes")
          .eq("company_id", company.id)
          .maybeSingle();
        if (!instance?.recovery_enabled) return Response.json({ saved: false, reason: "disabled" });
        const ids = [...new Set(parsed.data.lines.map((line) => line.menuItemId))];
        const { data: items, error: itemError } = await db
          .from("menu_item")
          .select("id,price")
          .eq("company_id", company.id)
          .eq("available", true)
          .eq("publication_status", "published")
          .in("id", ids);
        if (itemError || (items ?? []).length !== ids.length) {
          return Response.json({ saved: false }, { status: 400 });
        }
        const prices = new Map((items ?? []).map((item: any) => [item.id, Number(item.price)]));
        const subtotal = parsed.data.lines.reduce(
          (sum, line) => sum + Number(prices.get(line.menuItemId) || 0) * line.qty,
          0,
        );
        const delay = Math.max(15, Math.min(10080, Number(instance.recovery_delay_minutes || 45)));
        const { error: consentError } = await db.from("whatsapp_contact_state").upsert(
          {
            company_id: company.id,
            phone_number: parsed.data.phoneNumber,
            contact_name: parsed.data.customerName,
            opted_out: false,
            transactional_opt_in: true,
            conversation_status: "open",
          },
          { onConflict: "company_id,phone_number" },
        );
        if (consentError) {
          console.error("[foodcontrol.cart-consent]", consentError.message);
          return Response.json({ saved: false }, { status: 500 });
        }
        const { data: row, error } = await db
          .from("abandoned_cart")
          .upsert(
            {
              company_id: company.id,
              customer_name: parsed.data.customerName,
              phone_number: parsed.data.phoneNumber,
              cart: parsed.data.lines,
              subtotal,
              status: "active",
              recovery_due_at: new Date(Date.now() + delay * 60_000).toISOString(),
              expires_at: new Date(Date.now() + 72 * 60 * 60_000).toISOString(),
              client_token: parsed.data.clientToken,
            },
            { onConflict: "company_id,client_token" },
          )
          .select("public_token")
          .single();
        if (error) {
          console.error("[foodcontrol.cart-session]", error.message);
          return Response.json({ saved: false }, { status: 500 });
        }
        return Response.json({ saved: true, token: row.public_token });
      },
    },
  },
});
