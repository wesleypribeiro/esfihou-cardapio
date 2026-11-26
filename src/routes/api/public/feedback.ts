/* eslint-disable @typescript-eslint/no-explicit-any -- Migration types are regenerated after cloud apply. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const feedbackSchema = z.object({
  slug: z.string().trim().min(1).max(120),
  orderId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  comment: z
    .string()
    .trim()
    .max(500)
    .refine((value) => value.length === 0 || value.length >= 2)
    .optional()
    .default(""),
  wouldOrderAgain: z.boolean(),
});

export const Route = createFileRoute("/api/public/feedback")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const contentLength = Number(request.headers.get("content-length") || "0");
        if (contentLength > 4096) {
          return Response.json({ error: "Resposta muito grande." }, { status: 413 });
        }
        const parsed = feedbackSchema.safeParse(await request.json().catch(() => null));
        if (!parsed.success) {
          return Response.json({ error: "Resposta inválida." }, { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: company, error: companyError } = await db
          .from("company")
          .select("id,satisfaction_enabled")
          .eq("slug", parsed.data.slug.toLowerCase())
          .in("status", ["trial", "active"])
          .maybeSingle();
        if (companyError) {
          console.error("[foodcontrol.feedback.company]", companyError.message);
          return Response.json(
            { error: "Não foi possível registrar sua opinião." },
            { status: 500 },
          );
        }
        if (!company || !company.satisfaction_enabled) {
          return Response.json({ error: "Pesquisa indisponível." }, { status: 404 });
        }

        const { data: order, error: orderError } = await db
          .from("order")
          .select("id,status")
          .eq("id", parsed.data.orderId)
          .eq("company_id", company.id)
          .maybeSingle();
        if (orderError) {
          console.error("[foodcontrol.feedback.order]", orderError.message);
          return Response.json(
            { error: "Não foi possível registrar sua opinião." },
            { status: 500 },
          );
        }
        if (!order || order.status !== "entregue") {
          return Response.json(
            { error: "A avaliação fica disponível após a entrega." },
            { status: 409 },
          );
        }

        const { error: insertError } = await db.from("order_feedback").insert({
          company_id: company.id,
          order_id: order.id,
          rating: parsed.data.rating,
          comment: parsed.data.comment || null,
          would_order_again: parsed.data.wouldOrderAgain,
        });
        if (insertError?.code === "23505") {
          return Response.json({ error: "Este pedido já foi avaliado." }, { status: 409 });
        }
        if (insertError) {
          console.error("[foodcontrol.feedback.insert]", insertError.message);
          return Response.json(
            { error: "Não foi possível registrar sua opinião." },
            { status: 500 },
          );
        }
        return Response.json({ ok: true }, { status: 201 });
      },
    },
  },
});
