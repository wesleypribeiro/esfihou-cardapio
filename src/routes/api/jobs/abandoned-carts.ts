/* eslint-disable @typescript-eslint/no-explicit-any -- V2.7 queue rows are cloud-generated. */
import { createFileRoute } from "@tanstack/react-router";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  return !!secret && request.headers.get("authorization") === `Bearer ${secret}`;
}

export const Route = createFileRoute("/api/jobs/abandoned-carts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!authorized(request)) return new Response("unauthorized", { status: 401 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const now = new Date().toISOString();
        await db
          .from("abandoned_cart")
          .update({ status: "expired" })
          .eq("status", "active")
          .lte("expires_at", now);
        const { data: carts, error } = await db
          .from("abandoned_cart")
          .select("id,company_id,public_token,customer_name,phone_number,recovery_attempts")
          .eq("status", "active")
          .lte("recovery_due_at", now)
          .gt("expires_at", now)
          .lt("recovery_attempts", 3)
          .limit(30);
        if (error) return Response.json({ error: "queue read failed" }, { status: 500 });
        let sent = 0;
        let skipped = 0;
        for (const cart of carts ?? []) {
          const [{ data: instance }, { data: company }, { data: contact }] = await Promise.all([
            db
              .from("whatsapp_instances")
              .select("instance_name,status,recovery_enabled,recovery_message")
              .eq("company_id", cart.company_id)
              .maybeSingle(),
            db.from("company").select("name,slug").eq("id", cart.company_id).maybeSingle(),
            db
              .from("whatsapp_contact_state")
              .select("opted_out,transactional_opt_in")
              .eq("company_id", cart.company_id)
              .eq("phone_number", cart.phone_number)
              .maybeSingle(),
          ]);
          if (
            !company ||
            !instance?.recovery_enabled ||
            instance.status !== "connected" ||
            contact?.opted_out ||
            contact?.transactional_opt_in !== true
          ) {
            await db
              .from("abandoned_cart")
              .update({ status: contact?.opted_out ? "opted_out" : "expired" })
              .eq("id", cart.id);
            skipped += 1;
            continue;
          }
          const link = `${new URL(request.url).origin}/pedir/${company.slug}?recovery=${cart.public_token}`;
          const body = String(instance.recovery_message)
            .replaceAll("{cliente}", cart.customer_name)
            .replaceAll("{restaurante}", company.name)
            .replaceAll("{link}", link)
            .slice(0, 3000);
          await db
            .from("abandoned_cart")
            .update({
              recovery_attempts: cart.recovery_attempts + 1,
              last_recovery_at: new Date().toISOString(),
              status: "recovered",
            })
            .eq("id", cart.id)
            .eq("status", "active");
          try {
            const { evolutionMessageId, sendEvolutionText } =
              await import("@/lib/evolution.server");
            const result = await sendEvolutionText(instance.instance_name, cart.phone_number, body);
            await db.from("whatsapp_message").insert({
              company_id: cart.company_id,
              phone_number: cart.phone_number,
              contact_name: cart.customer_name,
              direction: "outbound",
              author: "automation",
              body,
              provider_message_id: evolutionMessageId(result),
              delivery_status: "sent",
              sent_at: new Date().toISOString(),
            });
            sent += 1;
          } catch (sendError) {
            console.error(
              "[foodcontrol.cart-recovery]",
              sendError instanceof Error ? sendError.message : sendError,
            );
            await db
              .from("abandoned_cart")
              .update({
                status: "active",
                recovery_due_at: new Date(Date.now() + 15 * 60_000).toISOString(),
              })
              .eq("id", cart.id);
          }
        }
        return Response.json({ processed: (carts ?? []).length, sent, skipped });
      },
    },
  },
});
