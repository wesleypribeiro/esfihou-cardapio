/* eslint-disable @typescript-eslint/no-explicit-any -- Evolution responses vary by provider version. */
import * as QRCode from "qrcode";

function evolutionConfig() {
  const url = process.env.EVOLUTION_API_URL?.replace(/\/+$/, "");
  const key = process.env.EVOLUTION_API_KEY;
  if (!url || !key) {
    throw new Error(
      "Canal WhatsApp ainda não configurado. Defina EVOLUTION_API_URL e EVOLUTION_API_KEY nos segredos do backend.",
    );
  }
  return { url, key };
}

export function getEvolutionRuntimeStatus() {
  const rawUrl = process.env.EVOLUTION_API_URL?.trim().replace(/\/+$/, "") ?? "";
  const hasUrl = rawUrl.length > 0;
  const hasKey = Boolean(process.env.EVOLUTION_API_KEY?.trim());
  let host: string | null = null;
  let validUrl = false;

  if (hasUrl) {
    try {
      const parsed = new URL(rawUrl);
      validUrl = parsed.protocol === "https:" || parsed.hostname === "localhost";
      host = parsed.host;
    } catch {
      validUrl = false;
    }
  }

  return {
    configured: hasUrl && hasKey && validUrl,
    hasUrl,
    hasKey,
    validUrl,
    host,
  };
}

export async function testEvolutionProvider() {
  const data = await evolutionRequest<unknown>("/instance/fetchInstances", { method: "GET" });
  return {
    instances: Array.isArray(data) ? data.length : null,
  };
}

async function evolutionRequest<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { url, key } = evolutionConfig();
  let response: Response;
  try {
    response = await fetch(`${url}${path}`, {
      ...init,
      headers: {
        apikey: key,
        "Content-Type": "application/json",
        ...(init.headers as Record<string, string> | undefined),
      },
      body: init.json === undefined ? init.body : JSON.stringify(init.json),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "falha de rede";
    throw new Error(`Servidor WhatsApp indisponível: ${message}.`);
  }

  const raw = await response.text();
  let data: unknown = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = { raw };
  }
  if (!response.ok) {
    const payload = data as { message?: string; error?: string } | null;
    throw new Error(payload?.message || payload?.error || raw || `HTTP ${response.status}`);
  }
  return data as T;
}

export async function createEvolutionInstance(instanceName: string, webhookUrl: string) {
  return evolutionRequest("/instance/create", {
    method: "POST",
    json: {
      instanceName,
      integration: "WHATSAPP-BAILEYS",
      qrcode: true,
      webhook: {
        url: webhookUrl,
        byEvents: false,
        base64: false,
        events: ["MESSAGES_UPSERT", "MESSAGES_UPDATE"],
      },
    },
  });
}

export async function setEvolutionWebhook(instanceName: string, webhookUrl: string) {
  return evolutionRequest(`/webhook/set/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    json: {
      webhook: {
        enabled: true,
        url: webhookUrl,
        byEvents: false,
        base64: false,
        events: ["MESSAGES_UPSERT", "MESSAGES_UPDATE"],
      },
    },
  });
}

export async function getEvolutionState(instanceName: string) {
  return evolutionRequest<{ instance?: { state?: string }; state?: string }>(
    `/instance/connectionState/${encodeURIComponent(instanceName)}`,
    { method: "GET" },
  );
}

function looksLikeImageBase64(value: string) {
  try {
    const prefix = atob(value.replace(/\s/g, "").slice(0, 64));
    return (
      (prefix.charCodeAt(0) === 0x89 && prefix.slice(1, 4) === "PNG") ||
      (prefix.charCodeAt(0) === 0xff && prefix.charCodeAt(1) === 0xd8) ||
      (prefix.slice(0, 4) === "RIFF" && prefix.slice(8, 12) === "WEBP")
    );
  } catch {
    return false;
  }
}

function imageDataUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const text = value.trim();
  if (text.startsWith("data:image/")) return text;
  const base64 = text.includes("base64,") ? text.split("base64,").pop() : text;
  if (
    !base64 ||
    base64.length < 120 ||
    !/^[A-Za-z0-9+/=\s]+$/.test(base64) ||
    !looksLikeImageBase64(base64)
  )
    return null;
  return `data:image/png;base64,${base64.replace(/\s/g, "")}`;
}

export async function getEvolutionQr(instanceName: string) {
  const payload = await evolutionRequest<any>(
    `/instance/connect/${encodeURIComponent(instanceName)}`,
    { method: "GET" },
  );
  const image =
    imageDataUrl(payload?.base64) ||
    imageDataUrl(payload?.qrcode?.base64) ||
    imageDataUrl(payload?.qr?.base64) ||
    imageDataUrl(payload?.qrcode) ||
    imageDataUrl(payload?.qr);
  const code =
    (typeof payload?.code === "string" && payload.code) ||
    (typeof payload?.qrcode?.code === "string" && payload.qrcode.code) ||
    null;

  return {
    qrBase64:
      image ||
      (code
        ? await QRCode.toDataURL(code, {
            width: 320,
            margin: 2,
            errorCorrectionLevel: "M",
          })
        : null),
    code,
  };
}

export async function sendEvolutionText(instanceName: string, phoneNumber: string, body: string) {
  return evolutionRequest(`/message/sendText/${encodeURIComponent(instanceName)}`, {
    method: "POST",
    json: { number: phoneNumber.replace(/\D/g, ""), text: body },
  });
}

export function evolutionMessageId(payload: any): string | null {
  const value =
    payload?.key?.id || payload?.message?.key?.id || payload?.data?.key?.id || payload?.id || null;
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : null;
}

export async function logoutEvolutionInstance(instanceName: string) {
  return evolutionRequest(`/instance/logout/${encodeURIComponent(instanceName)}`, {
    method: "DELETE",
  });
}

export async function getEvolutionPhone(instanceName: string): Promise<string | null> {
  try {
    const data = await evolutionRequest<any>(
      `/instance/fetchInstances?instanceName=${encodeURIComponent(instanceName)}`,
      { method: "GET" },
    );
    const row = Array.isArray(data) ? data[0] : (data?.[0] ?? data);
    return row?.instance?.owner || row?.owner || row?.number || null;
  } catch {
    return null;
  }
}
