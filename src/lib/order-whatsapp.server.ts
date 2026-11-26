/* eslint-disable @typescript-eslint/no-explicit-any -- Provider and post-migration rows are dynamic. */
import { getRequest } from "@tanstack/react-start/server";
import { renderOrderStatusTemplate } from "@/lib/whatsapp-automation";

function cleanError(error: unknown) {
  return (error instanceof Error ? error.message : String(error || "Falha desconhecida")).slice(
    0,
    500,
  );
}

export async function sendOrderStatusWhatsapp(args: {
  db: any;
  companyId: string;
  orderId: string;
  orderStatus: string;
  forceRetry?: boolean;
  origin?: string;
}) {
  const { db, companyId, orderId, orderStatus, forceRetry = false } = args;
  const [{ data: order, error: orderError }, { data: instance, error: instanceError }] =
    await Promise.all([
      db
        .from("order")
        .select("id,customer_name,customer_phone,type,whatsapp_opt_in")
        .eq("id", orderId)
        .eq("company_id", companyId)
        .maybeSingle(),
      db
        .from("whatsapp_instances")
        .select("instance_name,status,status_notifications_enabled,status_templates")
        .eq("company_id", companyId)
        .maybeSingle(),
    ]);
  if (orderError) throw orderError;
  if (instanceError) throw instanceError;
  if (!order) return { sent: false, reason: "Pedido não encontrado." };
  if (!order.whatsapp_opt_in) return { sent: false, reason: "Cliente não autorizou os avisos." };

  const phoneNumber = String(order.customer_phone || "").replace(/\D/g, "");
  if (phoneNumber.length < 8) return { sent: false, reason: "Telefone inválido." };

  const [{ data: company, error: companyError }, { data: contact, error: contactError }] =
    await Promise.all([
      db.from("company").select("name,slug").eq("id", companyId).maybeSingle(),
      db
        .from("whatsapp_contact_state")
        .select("opted_out,transactional_opt_in")
        .eq("company_id", companyId)
        .eq("phone_number", phoneNumber)
        .maybeSingle(),
    ]);
  if (companyError) throw companyError;
  if (contactError) throw contactError;
  if (!company) return { sent: false, reason: "Restaurante não encontrado." };
  if (contact?.opted_out) return { sent: false, reason: "Contato optou por não receber." };

  const { data: existing, error: existingError } = await db
    .from("whatsapp_order_notification")
    .select("id,status,attempts")
    .eq("company_id", companyId)
    .eq("order_id", orderId)
    .eq("order_status", orderStatus)
    .maybeSingle();
  if (existingError) throw existingError;
  if (!forceRetry && existing && ["sent", "delivered", "read"].includes(existing.status)) {
    return { sent: false, reason: "Aviso já enviado.", alreadySent: true };
  }

  const attempts = Number(existing?.attempts ?? 0) + 1;
  const { data: notification, error: notificationError } = await db
    .from("whatsapp_order_notification")
    .upsert(
      {
        company_id: companyId,
        order_id: orderId,
        order_status: orderStatus,
        phone_number: phoneNumber,
        status: "queued",
        attempts,
        last_error: null,
      },
      { onConflict: "company_id,order_id,order_status" },
    )
    .select("id")
    .single();
  if (notificationError) throw notificationError;

  if (
    !instance ||
    instance.status !== "connected" ||
    instance.status_notifications_enabled === false
  ) {
    const reason =
      instance?.status_notifications_enabled === false
        ? "Avisos de pedido estão desativados."
        : "WhatsApp do restaurante não está conectado.";
    await db
      .from("whatsapp_order_notification")
      .update({ status: "failed", last_error: reason })
      .eq("id", notification.id);
    return { sent: false, reason };
  }

  const requestOrigin = args.origin || new URL(getRequest().url).origin;
  const trackingUrl = `${requestOrigin}/pedir/${company.slug}/status/${order.id}`;
  const templates = (instance.status_templates ?? {}) as Record<string, string>;
  const body = renderOrderStatusTemplate(templates[orderStatus], {
    customerName: order.customer_name || "cliente",
    orderId: order.id,
    restaurantName: company.name,
    status: orderStatus,
    trackingUrl,
  });

  try {
    const { evolutionMessageId, sendEvolutionText } = await import("@/lib/evolution.server");
    const providerPayload = await sendEvolutionText(instance.instance_name, phoneNumber, body);
    const providerMessageId = evolutionMessageId(providerPayload);
    const now = new Date().toISOString();
    const { data: message, error: messageError } = await db
      .from("whatsapp_message")
      .insert({
        company_id: companyId,
        phone_number: phoneNumber,
        contact_name: order.customer_name || null,
        direction: "outbound",
        author: "automation",
        body,
        provider_message_id: providerMessageId,
        order_id: order.id,
        delivery_status: "sent",
        sent_at: now,
      })
      .select("id")
      .single();
    if (messageError) throw messageError;

    const persistence = await Promise.all([
      db
        .from("whatsapp_order_notification")
        .update({
          message_id: message.id,
          provider_message_id: providerMessageId,
          status: "sent",
          sent_at: now,
          last_error: null,
        })
        .eq("id", notification.id),
      db
        .from("whatsapp_contact_state")
        .update({
          transactional_opt_in: true,
          last_outbound_at: now,
          last_message_at: now,
          conversation_status: "open",
        })
        .eq("company_id", companyId)
        .eq("phone_number", phoneNumber),
      db
        .from("order")
        .update({
          whatsapp_last_notified_status: orderStatus,
          whatsapp_last_notified_at: now,
        })
        .eq("id", orderId)
        .eq("company_id", companyId),
    ]);
    const persistenceError = persistence.find((result) => result.error)?.error;
    if (persistenceError) throw persistenceError;
    return { sent: true, reason: null };
  } catch (error) {
    const reason = cleanError(error);
    await db
      .from("whatsapp_order_notification")
      .update({ status: "failed", last_error: reason })
      .eq("id", notification.id);
    return { sent: false, reason };
  }
}
