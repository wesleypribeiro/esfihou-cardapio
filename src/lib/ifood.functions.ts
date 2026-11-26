/* eslint-disable @typescript-eslint/no-explicit-any -- Cloud migration types are regenerated after apply. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireCompanyRole } from "@/lib/tenant.server";

const merchantSchema = z.object({
  merchantId: z.string().trim().min(5).max(200),
});

const orderSchema = z.object({ orderId: z.string().uuid() });

export const saveRestaurantIfoodMerchant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => merchantSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { companyId } = await requireCompanyRole(context.supabase, context.userId, ["admin"]);
    const db = context.supabase as any;
    const { data: current, error: readError } = await db
      .from("external_channel_connection")
      .select("merchant_id")
      .eq("company_id", companyId)
      .eq("provider", "ifood")
      .maybeSingle();
    if (readError) throw readError;
    const merchantChanged = current?.merchant_id && current.merchant_id !== data.merchantId;
    const { error } = await db.from("external_channel_connection").upsert(
      {
        company_id: companyId,
        provider: "ifood",
        merchant_id: data.merchantId,
        status: "configured",
        last_error: null,
        ...(merchantChanged
          ? {
              merchant_name: null,
              merchant_status: null,
              credential_verified_at: null,
              webhook_verified_at: null,
              first_order_at: null,
              connected_at: null,
            }
          : {}),
      },
      { onConflict: "company_id,provider" },
    );
    if (error) throw error;
    return { ok: true };
  });

export const testRestaurantIfoodMerchant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => merchantSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { companyId } = await requireCompanyRole(context.supabase, context.userId, ["admin"]);
    const { getIfoodMerchant, getIfoodMerchantStatus } = await import("@/lib/ifood.server");
    try {
      const [merchant, merchantStatus] = await Promise.all([
        getIfoodMerchant(data.merchantId),
        getIfoodMerchantStatus(data.merchantId),
      ]);
      const merchantName = String(merchant.name || merchant.corporateName || "Loja iFood").slice(
        0,
        200,
      );
      const { error } = await (context.supabase as any)
        .from("external_channel_connection")
        .update({
          merchant_name: merchantName,
          merchant_status: merchantStatus,
          credential_verified_at: new Date().toISOString(),
          status: "homologating",
          last_sync_at: new Date().toISOString(),
          last_error: null,
        })
        .eq("company_id", companyId)
        .eq("provider", "ifood")
        .eq("merchant_id", data.merchantId);
      if (error) throw error;
      return { ok: true, merchantName };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao validar o merchant iFood.";
      await (context.supabase as any)
        .from("external_channel_connection")
        .update({ status: "error", last_error: message.slice(0, 500) })
        .eq("company_id", companyId)
        .eq("provider", "ifood");
      throw new Error(message);
    }
  });

export const syncRestaurantIfoodNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { companyId } = await requireCompanyRole(context.supabase, context.userId, ["admin"]);
    const { data: connection, error } = await (context.supabase as any)
      .from("external_channel_connection")
      .select("merchant_id,status,credential_verified_at")
      .eq("company_id", companyId)
      .eq("provider", "ifood")
      .maybeSingle();
    if (error) throw error;
    if (!connection?.merchant_id || !connection.credential_verified_at) {
      throw new Error("Valide as credenciais e o Merchant ID antes de sincronizar.");
    }
    const { runIfoodEventSync } = await import("@/lib/ifood-sync.server");
    return runIfoodEventSync({
      db: context.supabase as any,
      companyId,
      merchantId: connection.merchant_id,
      forcePoll: true,
    });
  });

export const getRestaurantIfoodCancellationReasons = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => orderSchema.parse(input))
  .handler(async ({ context, data }) => {
    const { companyId } = await requireCompanyRole(context.supabase, context.userId, [
      "admin",
      "garcom",
      "cozinha",
      "caixa",
    ]);
    const { data: order, error } = await (context.supabase as any)
      .from("order")
      .select("source,external_order_id")
      .eq("id", data.orderId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (error) throw error;
    if (!order || order.source !== "ifood" || !order.external_order_id) {
      throw new Error("Este pedido não possui um vínculo válido com o iFood.");
    }
    const { getIfoodCancellationReasons } = await import("@/lib/ifood.server");
    const reasons = await getIfoodCancellationReasons(order.external_order_id);
    if (!reasons.length) throw new Error("O iFood não permite cancelar este pedido agora.");
    return { reasons };
  });
