/* eslint-disable @typescript-eslint/no-explicit-any -- RPC types follow the cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const schema = z.object({
  slug: z.string().trim().min(1).max(120),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const Route = createFileRoute("/api/public/delivery-quote")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 5000) return Response.json({ error: "Dados inválidos." }, { status: 413 });
        let input: unknown;
        try {
          input = JSON.parse(raw);
        } catch {
          return Response.json({ error: "Dados inválidos." }, { status: 400 });
        }
        const parsed = schema.safeParse(input);
        if (!parsed.success)
          return Response.json({ error: "Localização inválida." }, { status: 400 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await (supabaseAdmin as any).rpc("quote_delivery_radius_v1", {
          _slug: parsed.data.slug,
          _latitude: parsed.data.latitude,
          _longitude: parsed.data.longitude,
        });
        if (error) {
          console.error("[foodcontrol.delivery-quote]", error.message);
          return Response.json({ error: "Não foi possível calcular a entrega." }, { status: 500 });
        }
        const quote = Array.isArray(data) ? data[0] : null;
        return quote
          ? Response.json({ quote })
          : Response.json(
              { error: "Este endereço está fora da área de entrega." },
              { status: 404 },
            );
      },
    },
  },
});
