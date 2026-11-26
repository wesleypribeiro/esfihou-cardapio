/* eslint-disable @typescript-eslint/no-explicit-any -- iFood may add event fields without a breaking change. */
import { createFileRoute } from "@tanstack/react-router";

function equalHex(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1)
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return diff === 0;
}

async function hmacHex(secret: string, body: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const Route = createFileRoute("/api/public/ifood-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 512_000)
          return Response.json({ error: "payload too large" }, { status: 413 });
        const secret = process.env.IFOOD_CLIENT_SECRET?.trim();
        const supplied = request.headers.get("x-ifood-signature")?.trim().toLowerCase() || "";
        if (!secret || !/^[a-f0-9]{64}$/.test(supplied))
          return new Response("unauthorized", { status: 401 });
        const expected = await hmacHex(secret, raw);
        if (!equalHex(expected, supplied)) return new Response("unauthorized", { status: 401 });
        let event: any;
        try {
          event = JSON.parse(raw);
        } catch {
          return Response.json({ error: "invalid payload" }, { status: 400 });
        }
        const eventId = typeof event?.id === "string" ? event.id.slice(0, 200) : "";
        const merchantId =
          typeof event?.merchantId === "string" ? event.merchantId.slice(0, 200) : "";
        const eventCode = String(event?.fullCode || event?.code || "UNKNOWN").slice(0, 120);
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        // The Developer Portal connection test and heartbeat may send a signed
        // presence payload without an order event id. Acknowledge it quickly so
        // the webhook remains healthy, while still rejecting invalid signatures.
        if (!eventId || !merchantId) {
          if (merchantId) {
            await db
              .from("external_channel_connection")
              .update({
                webhook_verified_at: new Date().toISOString(),
                last_event_at: new Date().toISOString(),
                last_error: null,
              })
              .eq("provider", "ifood")
              .eq("merchant_id", merchantId);
          }
          return new Response("accepted", { status: 202 });
        }
        const { data: connection } = await db
          .from("external_channel_connection")
          .select("company_id")
          .eq("provider", "ifood")
          .eq("merchant_id", merchantId)
          .in("status", ["homologating", "connected"])
          .maybeSingle();
        if (!connection) return new Response("accepted", { status: 202 });
        const { error } = await db.from("external_order_event").upsert(
          {
            company_id: connection.company_id,
            provider: "ifood",
            provider_event_id: eventId,
            provider_order_id:
              typeof event?.orderId === "string" ? event.orderId.slice(0, 200) : null,
            event_code: eventCode,
            event_created_at:
              typeof event?.createdAt === "string" && !Number.isNaN(Date.parse(event.createdAt))
                ? new Date(event.createdAt).toISOString()
                : null,
            payload: event,
          },
          { onConflict: "provider,provider_event_id", ignoreDuplicates: true },
        );
        if (error) {
          console.error("[foodcontrol.ifood-webhook]", error.message);
          return Response.json({ error: "event storage failed" }, { status: 500 });
        }
        await db
          .from("external_channel_connection")
          .update({
            last_event_at: new Date().toISOString(),
            webhook_verified_at: new Date().toISOString(),
            last_error: null,
          })
          .eq("company_id", connection.company_id)
          .eq("provider", "ifood");
        return new Response("accepted", { status: 202 });
      },
    },
  },
});
