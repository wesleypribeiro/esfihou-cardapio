/* eslint-disable @typescript-eslint/no-explicit-any -- New migration types are regenerated after cloud apply. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const schema = z.object({
  slug: z.string().trim().min(1).max(120),
  code: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/),
});

export const Route = createFileRoute("/api/public/coupons/validate")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 8_000) {
          return Response.json({ error: "Solicitação muito grande." }, { status: 413 });
        }
        let input: unknown = null;
        try {
          input = JSON.parse(raw);
        } catch {
          // The validation response below intentionally stays generic.
        }
        const parsed = schema.safeParse(input);
        if (!parsed.success) return Response.json({ error: "Cupom inválido." }, { status: 400 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: company, error: companyError } = await db
          .from("company")
          .select("id")
          .eq("slug", parsed.data.slug)
          .in("status", ["trial", "active"])
          .maybeSingle();
        if (companyError) {
          console.error("[foodcontrol.coupon.company]", companyError.message);
          return Response.json({ error: "Não foi possível validar o cupom." }, { status: 500 });
        }
        if (!company) return Response.json({ error: "Restaurante indisponível." }, { status: 404 });

        const now = new Date().toISOString();
        const normalizedCode = parsed.data.code.toUpperCase();
        const { data: coupon, error: couponError } = await db
          .from("coupon")
          .select(
            "code,discount_type,discount_value,min_order,max_uses,uses_count,starts_at,ends_at",
          )
          .eq("company_id", company.id)
          .eq("code", normalizedCode)
          .eq("active", true)
          .maybeSingle();
        if (couponError) {
          console.error("[foodcontrol.coupon.lookup]", couponError.message);
          return Response.json({ error: "Não foi possível validar o cupom." }, { status: 500 });
        }
        if (
          !coupon ||
          (coupon.starts_at && coupon.starts_at > now) ||
          (coupon.ends_at && coupon.ends_at < now) ||
          (coupon.max_uses !== null && coupon.uses_count >= coupon.max_uses)
        ) {
          return Response.json({ error: "Cupom inválido ou expirado." }, { status: 400 });
        }
        return Response.json({
          code: coupon.code,
          type: coupon.discount_type,
          value: Number(coupon.discount_value),
          minOrder: Number(coupon.min_order),
        });
      },
    },
  },
});
