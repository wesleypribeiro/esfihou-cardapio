/* eslint-disable @typescript-eslint/no-explicit-any -- Migration types are regenerated after cloud apply. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const querySchema = z.object({
  slug: z.string().trim().min(1).max(120),
  orderId: z.string().uuid(),
});

export const Route = createFileRoute("/api/public/order-status")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const parsed = querySchema.safeParse({
          slug: url.searchParams.get("slug"),
          orderId: url.searchParams.get("orderId"),
        });
        if (!parsed.success) {
          return Response.json({ error: "Pedido inválido." }, { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: company, error: companyError } = await db
          .from("company")
          .select("id,name,slug,cor_primaria,logo_url,satisfaction_enabled")
          .eq("slug", parsed.data.slug.toLowerCase())
          .in("status", ["trial", "active"])
          .maybeSingle();
        if (companyError) {
          console.error("[foodcontrol.order-status.company]", companyError.message);
          return Response.json({ error: "Não foi possível consultar o pedido." }, { status: 500 });
        }
        if (!company) {
          return Response.json({ error: "Pedido não encontrado." }, { status: 404 });
        }

        const { data: order, error: orderError } = await db
          .from("order")
          .select(
            "id,status,total,subtotal,delivery_fee,discount,cashback_earned,cashback_redeemed,payment_method,payment_change_for,scheduled_for,eta_minutes,created_at,type,order_item(name,qty,total,extras)",
          )
          .eq("id", parsed.data.orderId)
          .eq("company_id", company.id)
          .maybeSingle();
        if (orderError) {
          console.error("[foodcontrol.order-status.order]", orderError.message);
          return Response.json({ error: "Não foi possível consultar o pedido." }, { status: 500 });
        }
        if (!order) {
          return Response.json({ error: "Pedido não encontrado." }, { status: 404 });
        }

        let feedbackSubmitted = false;
        if (order.status === "entregue" && company.satisfaction_enabled) {
          const { data: feedback, error: feedbackError } = await db
            .from("order_feedback")
            .select("id")
            .eq("company_id", company.id)
            .eq("order_id", order.id)
            .maybeSingle();
          if (feedbackError) {
            console.error("[foodcontrol.order-status.feedback]", feedbackError.message);
            return Response.json(
              { error: "Não foi possível consultar o pedido." },
              { status: 500 },
            );
          }
          feedbackSubmitted = !!feedback;
        }

        return Response.json(
          {
            restaurant: {
              name: company.name,
              color: company.cor_primaria,
              logoUrl: company.logo_url,
              satisfactionEnabled: company.satisfaction_enabled,
            },
            order,
            feedbackSubmitted,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
      },
    },
  },
});
