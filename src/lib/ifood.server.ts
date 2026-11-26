/* eslint-disable @typescript-eslint/no-explicit-any -- iFood schemas are open-ended. */
const IFOOD_API = "https://merchant-api.ifood.com.br";

type CachedToken = { value: string; expiresAt: number };
let cachedToken: CachedToken | null = null;

export class IfoodApiError extends Error {
  status: number;
  code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = "IfoodApiError";
    this.status = status;
    this.code = code;
  }
}

function credentials() {
  const clientId = process.env.IFOOD_CLIENT_ID?.trim();
  const clientSecret = process.env.IFOOD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new Error("Credenciais do iFood não configuradas.");
  return { clientId, clientSecret };
}

async function errorFromResponse(response: Response, fallback: string) {
  let code: string | null = null;
  let message = fallback;
  try {
    const payload = (await response.clone().json()) as {
      code?: string;
      message?: string;
      error?: { code?: string; message?: string };
    };
    code = payload.code || payload.error?.code || null;
    message = payload.message || payload.error?.message || fallback;
  } catch {
    // Some iFood responses intentionally have no body.
  }
  if (response.status === 429) message = "O iFood limitou as chamadas. Aguarde e tente novamente.";
  return new IfoodApiError(message, response.status, code);
}

export async function getIfoodAccessToken(forceRefresh = false) {
  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  const { clientId, clientSecret } = credentials();
  const response = await fetch(`${IFOOD_API}/authentication/v1.0/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grantType: "client_credentials", clientId, clientSecret }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    cachedToken = null;
    throw await errorFromResponse(response, `O iFood recusou a autenticação (${response.status}).`);
  }
  const payload = (await response.json()) as { accessToken?: string; expiresIn?: number };
  if (!payload.accessToken) throw new Error("O iFood não retornou um token válido.");
  const expiresIn = Math.max(120, Number(payload.expiresIn || 10_800));
  cachedToken = { value: payload.accessToken, expiresAt: Date.now() + expiresIn * 1000 };
  return payload.accessToken;
}

export async function ifoodRequest(path: string, init: RequestInit = {}, retryAuth = true) {
  const token = await getIfoodAccessToken();
  const response = await fetch(`${IFOOD_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      accept: "application/json",
      ...init.headers,
    },
    signal: init.signal || AbortSignal.timeout(10_000),
  });
  if (response.status === 401 && retryAuth) {
    await getIfoodAccessToken(true);
    return ifoodRequest(path, init, false);
  }
  return response;
}

async function expectOk(response: Response, message: string) {
  if (!response.ok) throw await errorFromResponse(response, `${message} (${response.status}).`);
  return response;
}

export async function listIfoodMerchants() {
  const response = await expectOk(
    await ifoodRequest("/merchant/v1.0/merchants?page=1&size=100"),
    "Não foi possível listar as lojas autorizadas no iFood",
  );
  const payload = (await response.json()) as unknown;
  return Array.isArray(payload) ? payload : [];
}

export async function getIfoodMerchant(merchantId: string) {
  const response = await expectOk(
    await ifoodRequest(`/merchant/v1.0/merchants/${encodeURIComponent(merchantId)}`),
    "Não foi possível validar a loja no iFood",
  );
  return (await response.json()) as Record<string, unknown>;
}

export async function getIfoodMerchantStatus(merchantId: string) {
  const response = await expectOk(
    await ifoodRequest(`/merchant/v1.0/merchants/${encodeURIComponent(merchantId)}/status`),
    "Não foi possível consultar o status da loja no iFood",
  );
  return (await response.json()) as unknown;
}

export async function getIfoodOrderDetails(orderId: string) {
  const response = await expectOk(
    await ifoodRequest(`/order/v1.0/orders/${encodeURIComponent(orderId)}`),
    "Não foi possível consultar os detalhes do pedido iFood",
  );
  return (await response.json()) as Record<string, any>;
}

export async function getIfoodCancellationReasons(orderId: string) {
  const response = await ifoodRequest(
    `/order/v1.0/orders/${encodeURIComponent(orderId)}/cancellationReasons`,
  );
  if (response.status === 204) return [];
  await expectOk(response, "Não foi possível consultar os motivos de cancelamento do iFood");
  const payload = (await response.json()) as {
    reasons?: Array<{ code?: string; description?: string }>;
  };
  return (payload.reasons || [])
    .map((reason) => ({
      code: String(reason.code || "").trim(),
      description: String(reason.description || "Motivo não informado").trim(),
    }))
    .filter((reason) => reason.code.length > 0);
}

async function postOrderAction(orderId: string, action: string, body?: unknown) {
  const response = await ifoodRequest(
    `/order/v1.0/orders/${encodeURIComponent(orderId)}/${action}`,
    {
      method: "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  await expectOk(response, "O iFood recusou a atualização do pedido");
}

export async function startIfoodOrderPreparation(orderId: string) {
  await postOrderAction(orderId, "startPreparation");
}

export async function requestIfoodOrderCancellation(orderId: string, reason: string) {
  await postOrderAction(orderId, "requestCancellation", { reason });
}

function confirmedInPayload(payload: Record<string, unknown> | null) {
  const status = String(payload?.status || "").toUpperCase();
  const lastEvent = payload?.lastEvent as { code?: unknown; fullCode?: unknown } | undefined;
  const event = String(lastEvent?.fullCode || lastEvent?.code || "").toUpperCase();
  return (
    status.includes("CONFIRM") ||
    status.includes("PREPAR") ||
    status.includes("READY") ||
    status.includes("DISPATCH") ||
    event.includes("CONFIRM") ||
    event.includes("PREPAR") ||
    event.includes("READY") ||
    event.includes("DISPATCH")
  );
}

export async function syncIfoodOrderTransition(input: {
  externalOrderId: string;
  currentStatus: string;
  nextStatus: string;
  externalPayload: Record<string, unknown> | null;
}) {
  if (input.currentStatus === "novo" && input.nextStatus === "preparo") {
    if (confirmedInPayload(input.externalPayload)) {
      await postOrderAction(input.externalOrderId, "startPreparation");
      return { action: "startPreparation", awaitingEvent: true };
    }
    await postOrderAction(input.externalOrderId, "confirm");
    return { action: "confirm", awaitingEvent: true };
  }
  if (input.nextStatus === "pronto") {
    await postOrderAction(input.externalOrderId, "readyToPickup");
    return { action: "readyToPickup", awaitingEvent: true };
  }
  if (input.nextStatus === "saiu") {
    const delivery = input.externalPayload?.delivery as { deliveredBy?: string } | undefined;
    if (String(delivery?.deliveredBy || "").toUpperCase() !== "MERCHANT") {
      throw new Error("Este pedido usa entrega do iFood; aguarde o evento do entregador.");
    }
    await postOrderAction(input.externalOrderId, "dispatch", { deliveredBy: "MERCHANT" });
    return { action: "dispatch", awaitingEvent: true };
  }
  if (input.nextStatus === "entregue") {
    throw new Error("A conclusão deste pedido será confirmada pelo evento CONCLUDED do iFood.");
  }
  if (input.nextStatus === "cancelado") {
    throw new Error("Escolha um motivo oficial do iFood antes de solicitar o cancelamento.");
  }
  return { action: null, awaitingEvent: false };
}
