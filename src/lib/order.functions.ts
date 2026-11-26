/* eslint-disable @typescript-eslint/no-explicit-any -- New migration types are regenerated after cloud apply. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  canTransitionRestaurantOrderStatus,
  type RestaurantOrderStatus,
  type RestaurantOrderType,
} from "@/lib/order-status";
import { requireCompanyRole } from "@/lib/tenant.server";
import { sendOrderStatusWhatsapp } from "@/lib/order-whatsapp.server";

const updateStatusSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(["novo", "preparo", "pronto", "saiu", "entregue", "cancelado"]),
  ifoodCancellationReason: z.string().trim().min(1).max(50).optional(),
});

const statusTimestamp: Partial<Record<RestaurantOrderStatus, string>> = {
  preparo: "preparation_started_at",
  pronto: "ready_at",
  saiu: "dispatched_at",
  entregue: "delivered_at",
  cancelado: "cancelled_at",
};

export const updateRestaurantOrderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => updateStatusSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, [
      "admin",
      "garcom",
      "cozinha",
      "caixa",
    ]);
    const db = supabase as any;
    const { data: order, error: readError } = await db
      .from("order")
      .select(
        "id,company_id,customer_phone,status,type,rider_id,source,external_order_id,external_payload",
      )
      .eq("id", data.orderId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (readError) throw readError;
    if (!order) throw new Error("Pedido não encontrado.");
    if (
      !canTransitionRestaurantOrderStatus(
        order.status as RestaurantOrderStatus,
        data.status,
        order.type as RestaurantOrderType,
      )
    ) {
      throw new Error("Esta mudança de status não é permitida para o pedido.");
    }

    if (order.source === "ifood" && order.external_order_id) {
      const { requestIfoodOrderCancellation, syncIfoodOrderTransition } =
        await import("@/lib/ifood.server");
      if (data.status === "cancelado") {
        if (!data.ifoodCancellationReason) {
          throw new Error("Escolha um motivo oficial do iFood antes de cancelar.");
        }
        await requestIfoodOrderCancellation(order.external_order_id, data.ifoodCancellationReason);
        const { error: pendingError } = await db
          .from("order")
          .update({
            external_payload: {
              ...(order.external_payload || {}),
              pendingCancellation: {
                reason: data.ifoodCancellationReason,
                requestedAt: new Date().toISOString(),
                requestedBy: userId,
              },
            },
          })
          .eq("id", order.id)
          .eq("company_id", companyId);
        if (pendingError) throw pendingError;
        return {
          ok: true,
          pendingExternalConfirmation: true,
          whatsappNotified: false,
          whatsappReason: "Aguardando a confirmação do cancelamento pelo iFood.",
        };
      }
      await syncIfoodOrderTransition({
        externalOrderId: order.external_order_id,
        currentStatus: order.status,
        nextStatus: data.status,
        externalPayload: order.external_payload,
      });
    }

    const now = new Date().toISOString();
    const timestampColumn = statusTimestamp[data.status];
    const patch: Record<string, string> = { status: data.status };
    if (timestampColumn) patch[timestampColumn] = now;
    if (data.status === "preparo" && order.status === "novo") patch.accepted_at = now;

    const { data: updatedOrder, error: updateError } = await db
      .from("order")
      .update(patch)
      .eq("id", order.id)
      .eq("company_id", companyId)
      .eq("status", order.status)
      .select("id")
      .maybeSingle();
    if (updateError) throw updateError;
    if (!updatedOrder) {
      throw new Error("O pedido foi atualizado em outra tela. Recarregue e tente novamente.");
    }

    if (["entregue", "cancelado"].includes(data.status) && order.rider_id) {
      try {
        await releaseRiderIfIdle({
          db,
          companyId,
          orderId: order.id,
          riderId: order.rider_id,
        });
      } catch (error) {
        console.error(
          "[foodcontrol.rider-release]",
          error instanceof Error ? error.message : error,
        );
      }
    }

    let whatsappNotified = false;
    let whatsappReason: string | null = null;
    try {
      const notification = await sendOrderStatusWhatsapp({
        db,
        companyId,
        orderId: order.id,
        orderStatus: data.status,
      });
      whatsappNotified = notification.sent;
      whatsappReason = notification.reason ?? null;
    } catch (error) {
      console.error("[foodcontrol.order-whatsapp]", error instanceof Error ? error.message : error);
      whatsappReason = "O status foi salvo, mas o aviso não pôde ser processado.";
    }

    return {
      ok: true,
      pendingExternalConfirmation: false,
      whatsappNotified,
      whatsappReason,
    };
  });

const retryWhatsappSchema = z.object({ orderId: z.string().uuid() });

const assignRiderSchema = z.object({
  orderId: z.string().uuid(),
  riderId: z.string().uuid(),
});

async function releaseRiderIfIdle(args: {
  db: any;
  companyId: string;
  orderId: string;
  riderId: string | null;
}) {
  const { db, companyId, orderId, riderId } = args;
  if (!riderId) return;
  const { count, error } = await db
    .from("order")
    .select("id", { count: "exact", head: true })
    .eq("company_id", companyId)
    .eq("rider_id", riderId)
    .eq("status", "saiu")
    .neq("id", orderId);
  if (error) throw error;
  if (Number(count ?? 0) === 0) {
    const { error: riderError } = await db
      .from("rider")
      .update({ availability: "available" })
      .eq("id", riderId)
      .eq("company_id", companyId)
      .eq("availability", "on_route");
    if (riderError) throw riderError;
  }
}

export const assignRestaurantOrderRider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => assignRiderSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin", "garcom", "caixa"]);
    const db = supabase as any;
    const [{ data: order, error: orderError }, { data: rider, error: riderError }] =
      await Promise.all([
        db
          .from("order")
          .select("id,status,type,rider_id")
          .eq("id", data.orderId)
          .eq("company_id", companyId)
          .maybeSingle(),
        db
          .from("rider")
          .select("id,active,availability")
          .eq("id", data.riderId)
          .eq("company_id", companyId)
          .maybeSingle(),
      ]);
    if (orderError) throw orderError;
    if (riderError) throw riderError;
    if (!order) throw new Error("Pedido não encontrado.");
    if (!rider || !rider.active || rider.availability !== "available") {
      throw new Error("Este entregador não está disponível.");
    }
    if (order.type !== "delivery" || !["pronto", "saiu"].includes(order.status)) {
      throw new Error("Somente pedidos de entrega prontos ou em rota podem receber entregador.");
    }
    if (order.rider_id) throw new Error("Este pedido já possui entregador.");

    const nextStatus = order.status === "pronto" ? "saiu" : order.status;
    const orderPatch: Record<string, string> = { rider_id: rider.id };
    if (order.status === "pronto") {
      orderPatch.status = "saiu";
      orderPatch.dispatched_at = new Date().toISOString();
    }
    const { data: assignedOrder, error: assignmentError } = await db
      .from("order")
      .update(orderPatch)
      .eq("id", order.id)
      .eq("company_id", companyId)
      .eq("status", order.status)
      .is("rider_id", null)
      .select("id")
      .maybeSingle();
    if (assignmentError) throw assignmentError;
    if (!assignedOrder) {
      throw new Error(
        "O pedido ou o entregador foi atualizado em outra tela. Recarregue e tente novamente.",
      );
    }

    const { data: reservedRider, error: reserveError } = await db
      .from("rider")
      .update({ availability: "on_route" })
      .eq("id", rider.id)
      .eq("company_id", companyId)
      .eq("availability", "available")
      .select("id")
      .maybeSingle();
    if (reserveError || !reservedRider) {
      const rollbackPatch: Record<string, string | null> = { rider_id: null };
      if (order.status === "pronto") {
        rollbackPatch.status = "pronto";
        rollbackPatch.dispatched_at = null;
      }
      await db
        .from("order")
        .update(rollbackPatch)
        .eq("id", order.id)
        .eq("company_id", companyId)
        .eq("status", nextStatus)
        .eq("rider_id", rider.id);
      throw reserveError || new Error("O entregador acabou de receber outra rota.");
    }

    let whatsappNotified = false;
    let whatsappReason: string | null = null;
    try {
      const notification = await sendOrderStatusWhatsapp({
        db,
        companyId,
        orderId: order.id,
        orderStatus: "saiu",
      });
      whatsappNotified = notification.sent;
      whatsappReason = notification.reason ?? null;
    } catch (error) {
      console.error(
        "[foodcontrol.delivery-whatsapp]",
        error instanceof Error ? error.message : error,
      );
      whatsappReason = "O entregador foi atribuído, mas o aviso não pôde ser processado.";
    }

    return { ok: true, whatsappNotified, whatsappReason };
  });

export const retryRestaurantOrderWhatsapp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => retryWhatsappSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context;
    const { companyId } = await requireCompanyRole(supabase, userId, ["admin", "garcom", "caixa"]);
    const db = supabase as any;
    const { data: order, error } = await db
      .from("order")
      .select("id,status")
      .eq("id", data.orderId)
      .eq("company_id", companyId)
      .maybeSingle();
    if (error) throw error;
    if (!order) throw new Error("Pedido não encontrado.");
    const result = await sendOrderStatusWhatsapp({
      db,
      companyId,
      orderId: order.id,
      orderStatus: order.status,
      forceRetry: true,
    });
    if (!result.sent) throw new Error(result.reason || "Não foi possível enviar o aviso.");
    return { ok: true };
  });
