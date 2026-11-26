/* eslint-disable @typescript-eslint/no-explicit-any -- External webhook and new migration payloads are provider-defined. */
import { createFileRoute } from "@tanstack/react-router";
import {
  classifyWhatsappIntent,
  evolutionDeliveryStatus,
  isEvolutionMessageUpdateEvent,
  isEvolutionMessageUpsertEvent,
  orderStatusLabel,
  whatsappNumberFromRemoteJid,
} from "@/lib/whatsapp-automation";

export const Route = createFileRoute("/api/public/whatsapp-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 256_000) return new Response("payload too large", { status: 413 });
        let payload: any = {};
        try {
          payload = JSON.parse(raw);
        } catch {
          return new Response("invalid payload", { status: 400 });
        }
        const isMessageUpdate = isEvolutionMessageUpdateEvent(payload?.event);
        if (!isEvolutionMessageUpsertEvent(payload?.event) && !isMessageUpdate) {
          return new Response("ignored", { status: 200 });
        }

        if (isMessageUpdate) {
          const updateData = Array.isArray(payload?.data)
            ? payload.data[0]
            : (payload?.data ?? payload);
          const rawInstanceName =
            payload?.instance || payload?.instanceName || updateData?.instance;
          const instanceName =
            typeof rawInstanceName === "string" ? rawInstanceName.trim().slice(0, 80) : "";
          const providerMessageId = String(
            updateData?.key?.id || updateData?.message?.key?.id || "",
          ).slice(0, 200);
          const status = evolutionDeliveryStatus(
            updateData?.update?.status || updateData?.status || updateData?.ack,
          );
          const suppliedToken =
            new URL(request.url).searchParams.get("t") ||
            request.headers.get("x-webhook-token") ||
            "";
          if (!instanceName || !providerMessageId || !status || suppliedToken.length < 32) {
            return new Response("ignored", { status: 200 });
          }
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const db = supabaseAdmin as any;
          const { data: instance } = await db
            .from("whatsapp_instances")
            .select("company_id")
            .eq("instance_name", instanceName)
            .eq("webhook_token", suppliedToken)
            .maybeSingle();
          if (!instance) return new Response("invalid webhook", { status: 401 });
          const now = new Date().toISOString();
          const timestampPatch =
            status === "read"
              ? { read_at: now, delivered_at: now }
              : status === "delivered"
                ? { delivered_at: now }
                : status === "failed"
                  ? { failed_at: now }
                  : { sent_at: now };
          const notificationTimestampPatch =
            status === "read"
              ? { read_at: now, delivered_at: now }
              : status === "delivered"
                ? { delivered_at: now }
                : status === "sent"
                  ? { sent_at: now }
                  : {};
          await Promise.all([
            db
              .from("whatsapp_message")
              .update({ delivery_status: status, ...timestampPatch })
              .eq("company_id", instance.company_id)
              .eq("provider_message_id", providerMessageId),
            db
              .from("whatsapp_order_notification")
              .update({ status, ...notificationTimestampPatch })
              .eq("company_id", instance.company_id)
              .eq("provider_message_id", providerMessageId),
          ]);
          return new Response("ok", { status: 200 });
        }

        const rawInstanceName =
          payload?.instance || payload?.instanceName || payload?.data?.instance;
        const instanceName =
          typeof rawInstanceName === "string" ? rawInstanceName.trim().slice(0, 80) : "";
        const messageData = payload?.data ?? payload;
        const key = messageData?.key ?? {};
        const remoteJid = String(key.remoteJid || "");
        if (!instanceName || !remoteJid || key.fromMe || remoteJid.endsWith("@g.us")) {
          return new Response("ignored", { status: 200 });
        }

        const message = messageData?.message ?? {};
        const mediaFallback = message.audioMessage
          ? "[Áudio recebido — envie sua solicitação por texto]"
          : message.documentMessage
            ? "[Documento recebido — envie sua solicitação por texto]"
            : message.imageMessage
              ? "[Imagem recebida sem legenda — envie uma breve descrição por texto]"
              : message.videoMessage
                ? "[Vídeo recebido sem legenda — envie uma breve descrição por texto]"
                : message.stickerMessage
                  ? "[Figurinha recebida]"
                  : "";
        const body = String(
          message.conversation ||
            message.extendedTextMessage?.text ||
            message.imageMessage?.caption ||
            message.videoMessage?.caption ||
            mediaFallback,
        )
          .trim()
          .slice(0, 5000);
        if (!body) return new Response("no text", { status: 200 });

        const phoneNumber = whatsappNumberFromRemoteJid(remoteJid);
        if (!phoneNumber) {
          return new Response("invalid number", { status: 200 });
        }
        const contactName =
          String(messageData?.pushName || "")
            .trim()
            .slice(0, 120) || null;
        const providerMessageId = typeof key.id === "string" ? key.id.slice(0, 200) : null;
        const suppliedToken =
          new URL(request.url).searchParams.get("t") ||
          request.headers.get("x-webhook-token") ||
          "";
        if (suppliedToken.length < 32 || suppliedToken.length > 128) {
          return new Response("invalid webhook", { status: 401 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const db = supabaseAdmin as any;
        const { data: instance, error: instanceError } = await db
          .from("whatsapp_instances")
          .select("company_id,instance_name,auto_reply_enabled,welcome_message,ai_ordering_enabled")
          .eq("instance_name", instanceName)
          .eq("webhook_token", suppliedToken)
          .maybeSingle();
        if (instanceError) {
          console.error("[foodcontrol.whatsapp.instance]", instanceError.message);
          return new Response("storage failed", { status: 500 });
        }
        if (!instance) return new Response("invalid webhook", { status: 401 });

        if (providerMessageId) {
          const { data: duplicate, error: duplicateError } = await db
            .from("whatsapp_message")
            .select("id")
            .eq("company_id", instance.company_id)
            .eq("provider_message_id", providerMessageId)
            .maybeSingle();
          if (duplicateError) {
            console.error("[foodcontrol.whatsapp.dedupe]", duplicateError.message);
            return new Response("storage failed", { status: 500 });
          }
          if (duplicate) return new Response("duplicate", { status: 200 });
        }

        const now = new Date().toISOString();
        const { error: insertError } = await db.from("whatsapp_message").insert({
          company_id: instance.company_id,
          phone_number: phoneNumber,
          contact_name: contactName,
          direction: "inbound",
          author: "contact",
          body,
          provider_message_id: providerMessageId,
          delivery_status: "received",
        });
        if (insertError?.code === "23505") return new Response("duplicate", { status: 200 });
        if (insertError) {
          console.error("[foodcontrol.whatsapp.store]", insertError.message);
          return new Response("storage failed", { status: 500 });
        }
        const { error: contactError } = await db.from("whatsapp_contact_state").upsert(
          {
            company_id: instance.company_id,
            phone_number: phoneNumber,
            contact_name: contactName,
            last_inbound_at: now,
          },
          { onConflict: "company_id,phone_number" },
        );
        if (contactError) {
          console.error("[foodcontrol.whatsapp.contact]", contactError.message);
          return new Response("storage failed", { status: 500 });
        }

        const { data: contact, error: contactReadError } = await db
          .from("whatsapp_contact_state")
          .select("human_handoff,opted_out,unread_count")
          .eq("company_id", instance.company_id)
          .eq("phone_number", phoneNumber)
          .maybeSingle();
        if (contactReadError) {
          console.error("[foodcontrol.whatsapp.contact-read]", contactReadError.message);
          return new Response("storage failed", { status: 500 });
        }
        const { error: inboxStateError } = await db
          .from("whatsapp_contact_state")
          .update({
            unread_count: Math.min(Number(contact?.unread_count ?? 0) + 1, 100000),
            last_message_at: now,
            conversation_status: "open",
          })
          .eq("company_id", instance.company_id)
          .eq("phone_number", phoneNumber);
        if (inboxStateError) {
          console.error("[foodcontrol.whatsapp.inbox]", inboxStateError.message);
        }
        if (!instance.auto_reply_enabled || contact?.human_handoff || contact?.opted_out) {
          return new Response("stored", { status: 200 });
        }

        const { data: company, error: companyError } = await db
          .from("company")
          .select("name,slug")
          .eq("id", instance.company_id)
          .maybeSingle();
        if (companyError) {
          console.error("[foodcontrol.whatsapp.company]", companyError.message);
          return new Response("storage failed", { status: 500 });
        }
        if (!company) return new Response("company missing", { status: 200 });

        const intent = classifyWhatsappIntent(body);
        const origin = new URL(request.url).origin;
        let reply = "";

        if (intent === "opt_out") {
          const { error: optOutError } = await db
            .from("whatsapp_contact_state")
            .update({ opted_out: true })
            .eq("company_id", instance.company_id)
            .eq("phone_number", phoneNumber);
          if (optOutError) {
            console.error("[foodcontrol.whatsapp.opt-out]", optOutError.message);
            return new Response("storage failed", { status: 500 });
          }
          reply = "Tudo certo. As respostas automáticas foram desativadas para este número.";
        } else if (intent === "human") {
          const { error: handoffError } = await db
            .from("whatsapp_contact_state")
            .update({ human_handoff: true })
            .eq("company_id", instance.company_id)
            .eq("phone_number", phoneNumber);
          if (handoffError) {
            console.error("[foodcontrol.whatsapp.handoff]", handoffError.message);
            return new Response("storage failed", { status: 500 });
          }
          reply = "Certo! A equipe do restaurante foi avisada e continuará o atendimento por aqui.";
        } else if (intent === "status") {
          const recentOrderThreshold = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString();
          const { data: order, error: orderError } = await db
            .from("order")
            .select("id,status,created_at")
            .eq("company_id", instance.company_id)
            .eq("customer_phone", phoneNumber)
            .gte("created_at", recentOrderThreshold)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (orderError) {
            console.error("[foodcontrol.whatsapp.order]", orderError.message);
            return new Response("storage failed", { status: 500 });
          }
          reply = order
            ? `Seu pedido #${order.id.slice(0, 8).toUpperCase()} está ${orderStatusLabel(order.status)}. Acompanhe aqui: ${origin}/pedir/${company.slug}/status/${order.id}`
            : `Não encontrei um pedido recente neste número. Você pode pedir por aqui: ${origin}/pedir/${company.slug}`;
        } else {
          const menuUrl = `${origin}/pedir/${company.slug}`;
          let aiReply: string | null = null;
          if (instance.ai_ordering_enabled) {
            const { data: appConfig } = await db
              .from("app_config")
              .select(
                "ai_ordering_enabled,ai_ordering_model,ai_ordering_prompt,ai_ordering_max_turns",
              )
              .eq("singleton", true)
              .maybeSingle();
            if (appConfig?.ai_ordering_enabled) {
              const { tryRestaurantAiOrder } = await import("@/lib/restaurant-ai.server");
              aiReply = await tryRestaurantAiOrder({
                db,
                company,
                phoneNumber,
                contactName,
                message: body,
                origin,
                model: appConfig.ai_ordering_model,
                prompt: appConfig.ai_ordering_prompt,
                maxTurns: appConfig.ai_ordering_max_turns,
              });
            }
          }
          reply =
            aiReply ||
            (instance.welcome_message?.trim()
              ? `${instance.welcome_message.trim()}\n\nVeja o cardápio e faça seu pedido: ${menuUrl}`
              : `Olá! 👋 Você está falando com ${company.name}. Veja o cardápio, monte o pedido e escolha o pagamento na entrega: ${menuUrl}`);
        }

        try {
          const { evolutionMessageId, sendEvolutionText } = await import("@/lib/evolution.server");
          const providerPayload = await sendEvolutionText(
            instance.instance_name,
            phoneNumber,
            reply,
          );
          const replyProviderMessageId = evolutionMessageId(providerPayload);
          const sentAt = new Date().toISOString();
          const { error: replyInsertError } = await db.from("whatsapp_message").insert({
            company_id: instance.company_id,
            phone_number: phoneNumber,
            contact_name: contactName,
            direction: "outbound",
            author: "automation",
            body: reply,
            provider_message_id: replyProviderMessageId,
            delivery_status: "sent",
            sent_at: sentAt,
          });
          const { error: outboundStateError } = await db
            .from("whatsapp_contact_state")
            .update({ last_outbound_at: sentAt, last_message_at: sentAt })
            .eq("company_id", instance.company_id)
            .eq("phone_number", phoneNumber);
          if (replyInsertError || outboundStateError) {
            console.error(
              "[foodcontrol.whatsapp.reply-persistence]",
              replyInsertError?.message || outboundStateError?.message,
            );
          }
        } catch (error) {
          console.error(
            "[foodcontrol.whatsapp.reply]",
            error instanceof Error ? error.message : error,
          );
        }

        return new Response("ok", { status: 200 });
      },
    },
  },
});
