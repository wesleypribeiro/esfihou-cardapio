type RateLimitDb = {
  rpc: (
    name: string,
    args: Record<string, string | number>,
  ) => Promise<{ data: boolean | null; error: { message: string } | null }>;
};

function requestAddress(request: Request) {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function consumePublicRateLimit(input: {
  request: Request;
  db: RateLimitDb;
  scope: string;
  identity?: string;
  limit: number;
  windowSeconds: number;
}) {
  const keyHash = await sha256(
    `${input.scope}|${requestAddress(input.request)}|${input.identity?.trim().toLowerCase() || "-"}`,
  );
  const { data, error } = await input.db.rpc("consume_public_rate_limit_v1", {
    _scope: input.scope,
    _key_hash: keyHash,
    _limit: input.limit,
    _window_seconds: input.windowSeconds,
  });
  if (error) {
    console.error("[foodcontrol.public-rate-limit]", error.message);
    return "unavailable" as const;
  }
  return data === true;
}

export function rateLimitResponse(result: boolean | "unavailable", retryAfterSeconds: number) {
  if (result === true) return null;
  if (result === "unavailable") {
    return Response.json(
      { error: "Serviço temporariamente indisponível. Tente novamente." },
      { status: 503, headers: { "Retry-After": "30" } },
    );
  }
  return Response.json(
    { error: "Muitas tentativas. Aguarde alguns minutos e tente novamente." },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}
