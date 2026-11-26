/* eslint-disable @typescript-eslint/no-explicit-any -- New migration types are regenerated after cloud apply. */
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireCompanyRole } from "@/lib/tenant.server";

const statusTemplatesSchema = z.object({
  novo: z.string().trim().min(1).max(1000),
  preparo: z.string().trim().min(1).max(1000),
  pronto: z.string().trim().min(1).max(1000),
  saiu: z.string().trim().min(1).max(1000),
  entregue: z.string().trim().min(1).max(1000),
  cancelado: z.string().trim().min(1).max(1000),
});

const settingsSchema = z.object({
  autoReplyEnabled: z.boolean(),
  aiOrderingEnabled: z.boolean(),
  recoveryEnabled: z.boolean(),
  recoveryDelayMinutes: z.number().int().min(15).max(10080),
  recoveryMessage: z.string().trim().min(20).max(1000),
  welcomeMessage: z.string().trim().max(500),
  statusNotificationsEnabled: z.boolean(),
  statusTemplates: statusTemplatesSchema,
});

const phoneSchema = z
  .string()
  .transform((value) => value.replace(/\D/g, ""))
  .pipe(z.string().min(8).max(16));

const messageSchema = z.object({
  phoneNumber: phoneSchema,
  body: z.string().trim().min(1).max(3000),
});

const automationSchema = z.object({
  phoneNumber: phoneSchema,
  enabled: z.boolean(),
});

const conversationSchema = z.object({
  phoneNumber: phoneSchema,
  status: z.enum(["open", "closed"]),
});

const contactDetailsSchema = z.object({
  phoneNumber: phoneSchema,
  notes: z.string().trim().max(2000),
  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(10)
    .transform((tags) => [...new Set(tags.map((tag) => tag.toLocaleLowerCase("pt-BR")))]),
});

function instanceNameFor(companyId: string) {
  return `foodcontrol_${companyId.replace(/-/g, "")}`;
}

function webhookUrl(token: string) {
  const request = getRequest();
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}/api/public/whatsapp-webhook?t=${encodeURIComponent(token)}`;
}

function stateValue(payload: { instance?: { state?: string }; state?: string } | null) {
  return payload?.instance?.state || payload?.state || null;
}

export const connectRestaurantWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const client = supabase as any;
    const { createEvolutionInstance, getEvolutionQr, getEvolutionState, setEvolutionWebhook } =
      await import("@/lib/evolution.server");

    const { data: current, error: currentError } = await client
      .from("whatsapp_instances")
      .select("instance_name,status,phone_number,webhook_token")
      .eq("company_id", companyId)
      .maybeSingle();
    if (currentError) throw currentError;
    const instanceName = current?.instance_name || instanceNameFor(companyId);
    const token = current?.webhook_token || crypto.randomUUID().replace(/-/g, "");
    const callbackUrl = webhookUrl(token);

    if (current) {
      let state: string | null = null;
      try {
        state = stateValue(await getEvolutionState(instanceName));
      } catch {
        // Continue and offer a fresh QR when the provider reports a stale session.
      }
      if (state === "open") {
        await setEvolutionWebhook(instanceName, callbackUrl);
        const { error: updateError } = await client
          .from("whatsapp_instances")
          .update({
            status: "connected",
            webhook_configured_at: new Date().toISOString(),
            last_connected_at: new Date().toISOString(),
          })
          .eq("company_id", companyId);
        if (updateError) throw updateError;
        return { status: "connected", phoneNumber: current.phone_number, qrBase64: null };
      }
    }

    const { error: upsertError } = await client.from("whatsapp_instances").upsert(
      {
        company_id: companyId,
        connected_by: userId,
        instance_name: instanceName,
        status: "connecting",
        webhook_token: token,
      },
      { onConflict: "company_id" },
    );
    if (upsertError) throw upsertError;

    try {
      await createEvolutionInstance(instanceName, callbackUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/already|exists|existente/i.test(message)) throw error;
    }
    await setEvolutionWebhook(instanceName, callbackUrl);

    let qrBase64: string | null = null;
    for (let attempt = 0; attempt < 5 && !qrBase64; attempt += 1) {
      const qr = await getEvolutionQr(instanceName);
      qrBase64 = qr.qrBase64;
      if (!qrBase64) await new Promise((resolve) => setTimeout(resolve, 650));
    }
    if (!qrBase64) throw new Error("Não foi possível gerar o QR Code. Tente novamente.");
    return { status: "connecting", phoneNumber: null, qrBase64 };
  });

export const checkRestaurantWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const client = supabase as any;
    const { data: row, error: readError } = await client
      .from("whatsapp_instances")
      .select(
        "instance_name,status,phone_number,auto_reply_enabled,ai_ordering_enabled,recovery_enabled,recovery_delay_minutes,recovery_message,welcome_message,status_notifications_enabled,status_templates",
      )
      .eq("company_id", companyId)
      .maybeSingle();
    if (readError) throw readError;
    if (!row) {
      return {
        status: "disconnected",
        phoneNumber: null,
        qrBase64: null,
        autoReplyEnabled: true,
        aiOrderingEnabled: false,
        recoveryEnabled: false,
        recoveryDelayMinutes: 45,
        recoveryMessage:
          "Oi, {cliente}! Seu carrinho no {restaurante} ficou salvo. Continue por aqui: {link}",
        welcomeMessage: null,
        statusNotificationsEnabled: true,
        statusTemplates: null,
      };
    }

    const savedSettings = {
      phoneNumber: row.phone_number,
      qrBase64: null,
      autoReplyEnabled: row.auto_reply_enabled,
      aiOrderingEnabled: row.ai_ordering_enabled,
      recoveryEnabled: row.recovery_enabled,
      recoveryDelayMinutes: row.recovery_delay_minutes,
      recoveryMessage: row.recovery_message,
      welcomeMessage: row.welcome_message,
      statusNotificationsEnabled: row.status_notifications_enabled,
      statusTemplates: row.status_templates,
    };
    if (row.status === "disconnected") {
      return { status: "disconnected", ...savedSettings };
    }

    let state: string | null = null;
    let evolution: typeof import("@/lib/evolution.server");
    try {
      evolution = await import("@/lib/evolution.server");
      state = stateValue(await evolution.getEvolutionState(row.instance_name));
    } catch {
      return {
        status: row.status,
        ...savedSettings,
      };
    }

    const status =
      state === "open" ? "connected" : state === "connecting" ? "connecting" : "disconnected";
    let phoneNumber = row.phone_number as string | null;
    if (status === "connected" && !phoneNumber) {
      phoneNumber = await evolution.getEvolutionPhone(row.instance_name);
    }
    if (status !== row.status || phoneNumber !== row.phone_number) {
      const { error: updateError } = await client
        .from("whatsapp_instances")
        .update({
          status,
          phone_number: phoneNumber,
          ...(status === "connected" ? { last_connected_at: new Date().toISOString() } : {}),
        })
        .eq("company_id", companyId);
      if (updateError) throw updateError;
    }
    return {
      status,
      ...savedSettings,
      phoneNumber,
    };
  });

export const disconnectRestaurantWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const client = supabase as any;
    const { data: row, error: readError } = await client
      .from("whatsapp_instances")
      .select("instance_name")
      .eq("company_id", companyId)
      .maybeSingle();
    if (readError) throw readError;
    if (row?.instance_name) {
      const { logoutEvolutionInstance } = await import("@/lib/evolution.server");
      try {
        await logoutEvolutionInstance(row.instance_name);
      } catch {
        // Persist the local disconnected state even if the provider is offline.
      }
      const { error: updateError } = await client
        .from("whatsapp_instances")
        .update({ status: "disconnected", phone_number: null })
        .eq("company_id", companyId);
      if (updateError) throw updateError;
    }
    return { ok: true };
  });

export const saveRestaurantWhatsappSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => settingsSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const client = supabase as any;
    const settings = {
      auto_reply_enabled: !!data.autoReplyEnabled,
      ai_ordering_enabled: !!data.aiOrderingEnabled,
      recovery_enabled: !!data.recoveryEnabled,
      recovery_delay_minutes: data.recoveryDelayMinutes,
      recovery_message: data.recoveryMessage,
      welcome_message: data.welcomeMessage || null,
      status_notifications_enabled: !!data.statusNotificationsEnabled,
      status_templates: data.statusTemplates,
    };
    const { data: current, error: readError } = await client
      .from("whatsapp_instances")
      .select("id")
      .eq("company_id", companyId)
      .maybeSingle();
    if (readError) throw readError;

    const result = current
      ? await client.from("whatsapp_instances").update(settings).eq("company_id", companyId)
      : await client.from("whatsapp_instances").insert({
          company_id: companyId,
          connected_by: userId,
          instance_name: instanceNameFor(companyId),
          status: "disconnected",
          ...settings,
        });
    if (result.error) throw result.error;
    return { ok: true };
  });

export const sendRestaurantWhatsappMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => messageSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const client = supabase as any;
    const phoneNumber = data.phoneNumber;
    const body = data.body;

    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const [instanceResult, contactResult] = await Promise.all([
      client
        .from("whatsapp_instances")
        .select("instance_name,status")
        .eq("company_id", companyId)
        .maybeSingle(),
      client
        .from("whatsapp_contact_state")
        .select("last_inbound_at,opted_out")
        .eq("company_id", companyId)
        .eq("phone_number", phoneNumber)
        .maybeSingle(),
    ]);
    if (instanceResult.error) throw instanceResult.error;
    if (contactResult.error) throw contactResult.error;
    const instance = instanceResult.data;
    const contact = contactResult.data;
    if (!instance || instance.status !== "connected") throw new Error("WhatsApp não conectado.");
    if (!contact?.last_inbound_at || contact.last_inbound_at < since) {
      throw new Error(
        "Só é possível responder contatos que enviaram mensagem nas últimas 24 horas.",
      );
    }
    if (contact.opted_out) throw new Error("Este contato pediu para não receber mensagens.");

    const { evolutionMessageId, sendEvolutionText } = await import("@/lib/evolution.server");
    const providerPayload = await sendEvolutionText(instance.instance_name, phoneNumber, body);
    const providerMessageId = evolutionMessageId(providerPayload);
    const now = new Date().toISOString();
    const [messageResult, contactUpdateResult] = await Promise.all([
      client.from("whatsapp_message").insert({
        company_id: companyId,
        phone_number: phoneNumber,
        direction: "outbound",
        author: "human",
        body,
        provider_message_id: providerMessageId,
        delivery_status: "sent",
        sent_at: now,
      }),
      client
        .from("whatsapp_contact_state")
        .update({
          human_handoff: true,
          last_outbound_at: now,
          last_message_at: now,
          conversation_status: "open",
        })
        .eq("company_id", companyId)
        .eq("phone_number", phoneNumber),
    ]);
    const recorded = !messageResult.error && !contactUpdateResult.error;
    if (!recorded) {
      console.error(
        "[foodcontrol.whatsapp-persistence]",
        messageResult.error?.message || contactUpdateResult.error?.message,
      );
    }
    return { ok: true, recorded };
  });

export const setRestaurantContactAutomation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => automationSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const { data: updated, error } = await (supabase as any)
      .from("whatsapp_contact_state")
      .update({ human_handoff: !data.enabled })
      .eq("company_id", companyId)
      .eq("phone_number", data.phoneNumber)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("Conversa não encontrada.");
    return { ok: true };
  });

export const markRestaurantConversationRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ phoneNumber: phoneSchema }).parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const { error } = await (supabase as any)
      .from("whatsapp_contact_state")
      .update({ unread_count: 0 })
      .eq("company_id", companyId)
      .eq("phone_number", data.phoneNumber);
    if (error) throw error;
    return { ok: true };
  });

export const setRestaurantConversationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => conversationSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const { error } = await (supabase as any)
      .from("whatsapp_contact_state")
      .update({ conversation_status: data.status, unread_count: 0 })
      .eq("company_id", companyId)
      .eq("phone_number", data.phoneNumber);
    if (error) throw error;
    return { ok: true };
  });

export const saveRestaurantContactDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => contactDetailsSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin"]);
    const { error } = await (supabase as any)
      .from("whatsapp_contact_state")
      .update({ contact_notes: data.notes || null, tags: data.tags })
      .eq("company_id", companyId)
      .eq("phone_number", data.phoneNumber);
    if (error) throw error;
    return { ok: true };
  });
