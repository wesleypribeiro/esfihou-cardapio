/* eslint-disable @typescript-eslint/no-explicit-any -- iFood adds fields without a breaking change. */
import {
  getIfoodOrderDetails,
  ifoodRequest,
  IfoodApiError,
  startIfoodOrderPreparation,
} from "@/lib/ifood.server";

const STATUS_RANK: Record<string, number> = {
  novo: 0,
  preparo: 1,
  pronto: 2,
  saiu: 3,
  entregue: 4,
  cancelado: 99,
};

export function statusForIfoodEvent(code: string) {
  const normalized = code.toUpperCase();
  if (normalized.includes("CANCELLATION_REQUEST_FAILED")) return null;
  if (normalized.includes("CANCELLATION_REQUESTED")) return null;
  if (normalized.includes("CANCEL")) return "cancelado";
  if (normalized.includes("CONCLUD") || normalized.includes("DELIVER")) return "entregue";
  if (normalized.includes("DISPATCH")) return "saiu";
  if (normalized.includes("READY") || normalized.includes("SEPARATION_ENDED")) return "pronto";
  if (normalized.includes("PREPAR") || normalized.includes("SEPARATION_STARTED")) return "preparo";
  if (normalized.includes("CONFIRM")) return "preparo";
  if (normalized.includes("PLACED")) return "novo";
  return null;
}

function amount(input: unknown) {
  const value = Number(input ?? 0);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function safeText(input: unknown, max = 500) {
  return String(input || "")
    .trim()
    .slice(0, max);
}

function validDate(input: unknown) {
  if (typeof input !== "string") return null;
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeAddress(detail: any) {
  const address = detail?.delivery?.deliveryAddress || detail?.deliveryAddress;
  if (!address || typeof address !== "object") return null;
  const street = safeText(address.streetName || address.street || address.address, 180);
  const number = safeText(address.streetNumber || address.number, 40);
  const neighborhood = safeText(address.neighborhood || address.district, 120);
  const complement = safeText(address.complement, 120);
  const reference = safeText(address.reference, 180);
  const city = safeText(address.city, 120);
  const state = safeText(address.state, 40);
  const postalCode = safeText(address.postalCode || address.zipCode || address.zipcode, 20);
  const formatted = safeText(address.formattedAddress || address.line, 300);
  return {
    line:
      formatted ||
      [
        [street, number].filter(Boolean).join(", "),
        neighborhood,
        [city, state].filter(Boolean).join("/") || "",
      ]
        .filter(Boolean)
        .join(" · "),
    street,
    number,
    neighborhood,
    complement,
    reference,
    city,
    state,
    postalCode,
    coordinates: address.coordinates || null,
  };
}

function normalizePayment(detail: any) {
  const payments = detail?.payments || {};
  const methods = Array.isArray(payments.methods) ? payments.methods : [];
  const prepaid = amount(payments.prepaid);
  const pending = amount(payments.pending);
  const main = methods.find((method: any) => amount(method?.value) > 0) || methods[0] || {};
  return {
    paymentStatus: pending > 0 ? "pendente" : prepaid > 0 ? "pago" : "pendente",
    changeFor: amount(main?.cash?.changeFor) || null,
    summary: {
      prepaid,
      pending,
      method: safeText(main?.method, 60),
      type: safeText(main?.type, 40),
      cardBrand: safeText(main?.card?.brand, 80),
      wallet: safeText(main?.wallet?.name, 80),
      methods,
    },
  };
}

function normalizeItems(detail: any) {
  const items = Array.isArray(detail?.items) ? detail.items : [];
  return items.slice(0, 100).map((item: any) => {
    const quantity = Math.max(1, Math.min(50, Number(item?.quantity || 1)));
    const itemTotal = amount(item?.totalPrice ?? item?.total ?? item?.price);
    const unitPrice = amount(item?.unitPrice ?? item?.price ?? itemTotal / quantity);
    const options = Array.isArray(item?.options) ? item.options : [];
    return {
      externalProductId: safeText(item?.productId || item?.externalCode || item?.id, 200),
      name: safeText(item?.name || "Item iFood", 160),
      qty: quantity,
      unitPrice,
      total: itemTotal || unitPrice * quantity,
      extras: options.slice(0, 100).map((option: any) => ({
        name: safeText(option?.name || "Adicional", 160),
        price: amount(option?.unitPrice ?? option?.price),
        qty: Math.max(1, Math.min(50, Number(option?.quantity || 1))),
        externalId: safeText(option?.id || option?.externalCode, 200) || null,
      })),
      notes: safeText(item?.observations, 500) || null,
    };
  });
}

async function refreshUnmappedOrderItems(db: any, orderId: string, items: any[]) {
  const { data, error } = await db.rpc("replace_unmapped_ifood_order_items_v1", {
    _order_id: orderId,
    _items: items,
  });
  if (error) throw error;
  return data === true;
}

export function normalizeIfoodOrder(detail: any) {
  const customerName = safeText(detail?.customer?.name || "Cliente iFood", 120);
  const phone = safeText(detail?.customer?.phone?.number || detail?.customer?.phone, 30)
    .replace(/\D/g, "")
    .slice(0, 16);
  const orderTypeRaw = safeText(detail?.orderType || detail?.type || "DELIVERY", 30).toUpperCase();
  const type =
    orderTypeRaw === "DELIVERY" ? "delivery" : orderTypeRaw === "DINE_IN" ? "dine_in" : "pickup";
  const items = normalizeItems(detail);
  const subtotal = amount(
    detail?.total?.subTotal || items.reduce((sum: number, item: any) => sum + item.total, 0),
  );
  const deliveryFee = amount(detail?.total?.deliveryFee);
  const discount = amount(detail?.total?.benefits);
  const additionalFees = amount(detail?.total?.additionalFees);
  const total = amount(
    detail?.total?.orderAmount ?? subtotal + deliveryFee + additionalFees - discount,
  );
  const payment = normalizePayment(detail);
  const deliveryAt = validDate(detail?.delivery?.deliveryDateTime);
  const etaMinutes = deliveryAt
    ? Math.max(0, Math.round((new Date(deliveryAt).getTime() - Date.now()) / 60_000))
    : null;
  const scheduledFor =
    safeText(detail?.orderTiming, 30).toUpperCase() === "SCHEDULED"
      ? validDate(detail?.preparationStartDateTime || detail?.scheduling?.preparationStartDateTime)
      : null;
  const notes = [
    safeText(detail?.extraInfo || detail?.additionalInfo, 500),
    safeText(detail?.delivery?.observations, 500),
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 1000);
  return {
    customerName,
    customerPhone: phone || "0000000000",
    customerAddress: normalizeAddress(detail),
    type,
    paymentStatus: payment.paymentStatus,
    paymentChangeFor: payment.changeFor,
    subtotal,
    deliveryFee,
    discount,
    total,
    scheduledFor,
    etaMinutes,
    notes: notes || null,
    createdAt: validDate(detail?.createdAt),
    serviceLabel:
      type === "delivery"
        ? "iFood · Entrega"
        : type === "dine_in"
          ? "iFood · Salão"
          : "iFood · Retirada",
    displayId: safeText(detail?.displayId, 60),
    paymentSummary: payment.summary,
    items,
  };
}

async function persistPolledEvents(db: any, connection: any) {
  const response = await ifoodRequest("/order/v1.0/orders:polling?limit=100", {
    headers: {
      "x-polling-merchants": connection.merchant_id,
    },
  });
  if (response.status === 204) return 0;
  if (!response.ok) throw new Error(`iFood polling ${response.status}`);
  const payload: any = await response.json();
  const events = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.events)
      ? payload.events
      : [];
  const acknowledgedEventIds: string[] = [];
  for (const event of events.slice(0, 100)) {
    const eventId = safeText(event?.id, 200);
    if (!eventId) continue;
    const { error } = await db.from("external_order_event").upsert(
      {
        company_id: connection.company_id,
        provider: "ifood",
        provider_event_id: eventId,
        provider_order_id: safeText(event?.orderId, 200) || null,
        event_code: safeText(event?.fullCode || event?.code || "UNKNOWN", 120),
        event_created_at: validDate(event?.createdAt),
        payload: event,
      },
      { onConflict: "provider,provider_event_id", ignoreDuplicates: true },
    );
    if (!error) acknowledgedEventIds.push(eventId);
  }
  if (acknowledgedEventIds.length) {
    const acknowledgment = await ifoodRequest("/order/v1.0/orders:acknowledgment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acknowledgedEventIds }),
    });
    if (!acknowledgment.ok) throw new Error(`iFood acknowledgment ${acknowledgment.status}`);
  }
  return acknowledgedEventIds.length;
}

async function processEvent(db: any, event: any) {
  if (!event.provider_order_id) return { kind: "ignored" as const };
  const nextStatus = statusForIfoodEvent(event.event_code);
  const { data: existing } = await db
    .from("order")
    .select("id,status,external_payload")
    .eq("company_id", event.company_id)
    .eq("source", "ifood")
    .eq("external_order_id", event.provider_order_id)
    .maybeSingle();

  if (existing) {
    const canAdvance =
      nextStatus === "cancelado" ||
      (nextStatus !== null &&
        Number(STATUS_RANK[nextStatus] ?? 0) >= Number(STATUS_RANK[existing.status] ?? 0));
    const eventCode = String(event.event_code).toUpperCase();
    const cancellationFailed = eventCode.includes("CANCELLATION_REQUEST_FAILED");
    const patched = eventCode.includes("ORDER_PATCHED");
    const refreshedDetail = patched ? await getIfoodOrderDetails(event.provider_order_id) : null;
    const refreshed = refreshedDetail ? normalizeIfoodOrder(refreshedDetail) : null;
    const externalPayload = {
      ...(existing.external_payload || {}),
      ...(refreshedDetail || {}),
      integration: {
        ...((existing.external_payload || {}).integration || {}),
        ...(refreshed
          ? {
              displayId: refreshed.displayId,
              payment: refreshed.paymentSummary,
              orderPatchedAt: event.event_created_at || new Date().toISOString(),
            }
          : {}),
      },
      lastEvent: event.payload,
      lastEventAt: event.event_created_at || new Date().toISOString(),
      ...(nextStatus === "cancelado" || cancellationFailed ? { pendingCancellation: null } : {}),
      ...(cancellationFailed ? { cancellationError: event.payload } : {}),
    };
    const timestamp = event.event_created_at || new Date().toISOString();
    const statusTimestamps: Record<string, string> = {
      preparo: "preparation_started_at",
      pronto: "ready_at",
      saiu: "dispatched_at",
      entregue: "delivered_at",
      cancelado: "cancelled_at",
    };
    const timestampColumn = nextStatus ? statusTimestamps[nextStatus] : null;
    const { error } = await db
      .from("order")
      .update({
        ...(canAdvance ? { status: nextStatus } : {}),
        ...(canAdvance && timestampColumn ? { [timestampColumn]: timestamp } : {}),
        ...(canAdvance && nextStatus === "preparo" ? { accepted_at: timestamp } : {}),
        ...(refreshed
          ? {
              customer_name: refreshed.customerName,
              customer_phone: refreshed.customerPhone,
              customer_address: refreshed.customerAddress,
              payment_status: refreshed.paymentStatus,
              payment_change_for: refreshed.paymentChangeFor,
              subtotal: refreshed.subtotal,
              delivery_fee: refreshed.deliveryFee,
              discount: refreshed.discount,
              total: refreshed.total,
              notes: refreshed.notes,
            }
          : {}),
        external_payload: externalPayload,
      })
      .eq("id", existing.id);
    if (error) throw error;
    if (patched && refreshed) {
      const itemsRefreshed = await refreshUnmappedOrderItems(db, existing.id, refreshed.items);
      if (!itemsRefreshed) {
        await db
          .from("order")
          .update({
            external_payload: {
              ...externalPayload,
              integration: {
                ...externalPayload.integration,
                mappedItemsRequireReview: true,
              },
            },
          })
          .eq("id", existing.id);
      }
    }
    if (
      String(event.event_code).toUpperCase().includes("CONFIRM") &&
      existing.status === "preparo"
    ) {
      try {
        await startIfoodOrderPreparation(event.provider_order_id);
      } catch (error) {
        console.error(
          "[foodcontrol.ifood-start-preparation]",
          error instanceof Error ? error.message : error,
        );
      }
    }
    return { kind: "updated" as const };
  }

  if (nextStatus === "cancelado") return { kind: "ignored" as const };
  const detail = await getIfoodOrderDetails(event.provider_order_id);
  const normalized = normalizeIfoodOrder(detail);
  const externalProductIds = normalized.items
    .map((item: any) => item.externalProductId)
    .filter(Boolean);
  const { data: productMaps } = externalProductIds.length
    ? await db
        .from("external_product_map")
        .select("external_product_id,menu_item_id")
        .eq("company_id", event.company_id)
        .eq("provider", "ifood")
        .in("external_product_id", externalProductIds)
    : { data: [] };
  const menuItemByExternalId = new Map(
    (productMaps ?? []).map((entry: any) => [entry.external_product_id, entry.menu_item_id]),
  );
  const orderId = crypto.randomUUID();
  const eventTimestamp = event.event_created_at || normalized.createdAt || new Date().toISOString();
  const initialTimestamps = {
    ...(nextStatus === "preparo"
      ? { accepted_at: eventTimestamp, preparation_started_at: eventTimestamp }
      : {}),
    ...(nextStatus === "pronto" ? { ready_at: eventTimestamp } : {}),
    ...(nextStatus === "saiu" ? { dispatched_at: eventTimestamp } : {}),
    ...(nextStatus === "entregue" ? { delivered_at: eventTimestamp } : {}),
  };
  const { error: insertError } = await db.from("order").insert({
    id: orderId,
    company_id: event.company_id,
    customer_name: normalized.customerName,
    customer_phone: normalized.customerPhone,
    customer_address: normalized.customerAddress,
    type: normalized.type,
    status: nextStatus || "novo",
    payment_method: "ifood",
    payment_status: normalized.paymentStatus,
    payment_change_for: normalized.paymentChangeFor,
    subtotal: normalized.subtotal,
    delivery_fee: normalized.deliveryFee,
    discount: normalized.discount,
    total: normalized.total,
    source: "ifood",
    external_order_id: event.provider_order_id,
    external_payload: {
      ...detail,
      integration: {
        displayId: normalized.displayId,
        payment: normalized.paymentSummary,
        receivedEvent: event.payload,
      },
    },
    service_label: normalized.serviceLabel,
    scheduled_for: normalized.scheduledFor,
    eta_minutes: normalized.etaMinutes,
    notes: normalized.notes,
    pricing_version: 5,
    ...initialTimestamps,
    ...(normalized.createdAt ? { created_at: normalized.createdAt } : {}),
  });
  if (insertError) throw insertError;
  if (normalized.items.length) {
    const { error: itemError } = await db.from("order_item").insert(
      normalized.items.map((item: any) => ({
        order_id: orderId,
        menu_item_id: menuItemByExternalId.get(item.externalProductId) || null,
        name: item.name,
        qty: item.qty,
        unit_price: item.unitPrice,
        total: item.total,
        extras: item.extras,
        notes: item.notes,
      })),
    );
    if (itemError) throw itemError;
  }
  return { kind: "imported" as const };
}

export async function runIfoodEventSync(input: {
  db: any;
  companyId?: string;
  merchantId?: string;
  forcePoll?: boolean;
}) {
  let connectionQuery = input.db
    .from("external_channel_connection")
    .select("company_id,merchant_id,last_sync_at")
    .eq("provider", "ifood")
    .in("status", ["homologating", "connected"])
    .not("merchant_id", "is", null);
  if (input.companyId) connectionQuery = connectionQuery.eq("company_id", input.companyId);
  if (input.merchantId) connectionQuery = connectionQuery.eq("merchant_id", input.merchantId);
  const { data: connections, error: connectionError } = await connectionQuery;
  if (connectionError) throw connectionError;

  let polled = 0;
  for (const connection of connections ?? []) {
    const lastSyncAt = connection.last_sync_at ? new Date(connection.last_sync_at).getTime() : 0;
    const shouldPoll = input.forcePoll || Date.now() - lastSyncAt >= 4 * 60_000;
    if (!shouldPoll) continue;
    try {
      polled += await persistPolledEvents(input.db, connection);
      await input.db
        .from("external_channel_connection")
        .update({ last_sync_at: new Date().toISOString(), last_error: null })
        .eq("company_id", connection.company_id)
        .eq("provider", "ifood");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha no polling iFood";
      await input.db
        .from("external_channel_connection")
        .update({ last_error: message.slice(0, 500) })
        .eq("company_id", connection.company_id)
        .eq("provider", "ifood");
    }
  }

  const now = new Date().toISOString();
  let eventQuery = input.db
    .from("external_order_event")
    .select(
      "id,company_id,provider_order_id,event_code,event_created_at,payload,attempt_count,created_at",
    )
    .eq("provider", "ifood")
    .is("processed_at", null)
    .is("dead_lettered_at", null)
    .or(`next_attempt_at.is.null,next_attempt_at.lte."${now}"`)
    .order("created_at")
    .limit(50);
  if (input.companyId) eventQuery = eventQuery.eq("company_id", input.companyId);
  const { data: events, error: eventError } = await eventQuery;
  if (eventError) throw eventError;

  let imported = 0;
  let updated = 0;
  let ignored = 0;
  let failed = 0;
  for (const event of events ?? []) {
    try {
      const result = await processEvent(input.db, event);
      if (result.kind === "imported") imported += 1;
      else if (result.kind === "updated") updated += 1;
      else ignored += 1;
      await input.db
        .from("external_order_event")
        .update({
          processed_at: new Date().toISOString(),
          processing_error: null,
          last_attempt_at: new Date().toISOString(),
        })
        .eq("id", event.id);
      if (event.provider_order_id) {
        const connectedAt = new Date().toISOString();
        const { data: currentConnection } = await input.db
          .from("external_channel_connection")
          .select("first_order_at,connected_at")
          .eq("company_id", event.company_id)
          .eq("provider", "ifood")
          .maybeSingle();
        await input.db
          .from("external_channel_connection")
          .update({
            status: "connected",
            first_order_at: currentConnection?.first_order_at || connectedAt,
            connected_at: currentConnection?.connected_at || connectedAt,
            last_event_at: connectedAt,
            last_error: null,
          })
          .eq("company_id", event.company_id)
          .eq("provider", "ifood");
      }
    } catch (error) {
      failed += 1;
      const message = error instanceof Error ? error.message : "processing failed";
      const attempts = Number(event.attempt_count || 0) + 1;
      const ageMs = Date.now() - new Date(event.created_at).getTime();
      const shouldStop = attempts >= 10 || ageMs > 10 * 60_000;
      const retrySeconds = Math.min(60, Math.max(5, 2 ** Math.min(attempts, 6)));
      console.error("[foodcontrol.ifood-event]", message);
      await input.db
        .from("external_order_event")
        .update({
          processing_error: message.slice(0, 500),
          attempt_count: attempts,
          last_attempt_at: new Date().toISOString(),
          next_attempt_at: shouldStop
            ? null
            : new Date(Date.now() + retrySeconds * 1000).toISOString(),
          dead_lettered_at: shouldStop ? new Date().toISOString() : null,
        })
        .eq("id", event.id);
      await input.db
        .from("external_channel_connection")
        .update({ last_error: message.slice(0, 500) })
        .eq("company_id", event.company_id)
        .eq("provider", "ifood");
      if (error instanceof IfoodApiError && error.status === 401) break;
    }
  }
  return { polled, processed: (events ?? []).length, imported, updated, ignored, failed };
}
