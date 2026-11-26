/* eslint-disable @typescript-eslint/no-explicit-any -- V2.7 cloud columns are generated after migration. */
import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { z } from "zod";

async function assertSuperAdmin(supabase: SupabaseClient<Database>) {
  const { data, error } = await supabase.rpc("is_super_admin");
  if (error) throw new Error(`Não foi possível validar o acesso administrativo: ${error.message}`);
  if (data !== true) throw new Error("Acesso restrito ao superadmin.");
}

function configured(name: string) {
  return Boolean(process.env[name]?.trim());
}

function missing(names: string[]) {
  return names.filter((name) => !configured(name));
}

const META_SECRET_NAMES = [
  "META_WHATSAPP_ACCESS_TOKEN",
  "META_WHATSAPP_PHONE_NUMBER_ID",
  "META_WHATSAPP_BUSINESS_ACCOUNT_ID",
  "META_WHATSAPP_VERIFY_TOKEN",
  "META_APP_SECRET",
];

const CHECKOUT_SECRET_NAMES = ["CHECKOUT_WEBHOOK_PROVIDER", "CHECKOUT_WEBHOOK_SECRET"];
const IFOOD_SECRET_NAMES = ["IFOOD_CLIENT_ID", "IFOOD_CLIENT_SECRET"];

export const getMasterIntegrationOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase);
    const { getEvolutionRuntimeStatus } = await import("@/lib/evolution.server");
    const evolution = getEvolutionRuntimeStatus();
    const metaMissing = missing(META_SECRET_NAMES);
    const checkoutMissing = missing(CHECKOUT_SECRET_NAMES);
    const ifoodMissing = missing(IFOOD_SECRET_NAMES);
    const { data: config } = await (context.supabase as any)
      .from("app_config")
      .select("ai_ordering_enabled,ai_ordering_model,ai_ordering_prompt,ai_ordering_max_turns")
      .eq("singleton", true)
      .maybeSingle();

    return {
      evolution: {
        ...evolution,
        missing: [
          ...(evolution.hasUrl ? [] : ["EVOLUTION_API_URL"]),
          ...(evolution.hasKey ? [] : ["EVOLUTION_API_KEY"]),
        ],
        webhookReady: true,
      },
      meta: {
        configured: metaMissing.length === 0,
        missing: metaMissing,
        providerImplemented: false,
      },
      checkout: {
        configured: checkoutMissing.length === 0,
        missing: checkoutMissing,
        providerImplemented: false,
      },
      ai: {
        keyConfigured: configured("OPENAI_API_KEY"),
        enabled: config?.ai_ordering_enabled === true,
        model: config?.ai_ordering_model || "gpt-5-mini",
        prompt:
          config?.ai_ordering_prompt ||
          "Atenda com objetividade, confirme cada item e nunca invente produtos, preços, taxas ou prazo.",
        maxTurns: Number(config?.ai_ordering_max_turns || 12),
      },
      ifood: {
        configured: ifoodMissing.length === 0,
        missing: ifoodMissing,
        adapterImplemented: true,
      },
      automation: {
        configured: configured("CRON_SECRET"),
      },
    };
  });

const aiConfigSchema = z.object({
  enabled: z.boolean(),
  model: z.string().trim().min(2).max(80),
  prompt: z.string().trim().min(20).max(4000),
  maxTurns: z.number().int().min(1).max(40),
});

export const saveMasterAiOrderingConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => aiConfigSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertSuperAdmin(context.supabase);
    if (data.enabled && !configured("OPENAI_API_KEY")) {
      throw new Error(
        "Salve OPENAI_API_KEY nos secrets do Lovable Cloud antes de ativar os pedidos com IA.",
      );
    }
    const { data: updated, error } = await (context.supabase as any)
      .from("app_config")
      .update({
        ai_ordering_enabled: data.enabled,
        ai_ordering_model: data.model,
        ai_ordering_prompt: data.prompt,
        ai_ordering_max_turns: data.maxTurns,
      })
      .eq("singleton", true)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`Não foi possível salvar a IA: ${error.message}`);
    if (!updated) throw new Error("Configuração geral não encontrada.");
    return { ok: true };
  });

export const testMasterEvolutionIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase);
    const { getEvolutionRuntimeStatus, testEvolutionProvider } =
      await import("@/lib/evolution.server");
    const runtime = getEvolutionRuntimeStatus();
    if (!runtime.configured) {
      throw new Error(
        "Configure EVOLUTION_API_URL e EVOLUTION_API_KEY nos segredos do backend pelo Lovable antes de testar.",
      );
    }
    const result = await testEvolutionProvider();
    return {
      ok: true,
      host: runtime.host,
      instances: result.instances,
      checkedAt: new Date().toISOString(),
    };
  });

export const testMasterIfoodIntegration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase);
    const ifoodMissing = missing(IFOOD_SECRET_NAMES);
    if (ifoodMissing.length) {
      throw new Error(
        `Configure ${ifoodMissing.join(" e ")} nos secrets do Lovable Cloud antes de testar.`,
      );
    }
    const { listIfoodMerchants } = await import("@/lib/ifood.server");
    const merchants = (await listIfoodMerchants()) as Array<{
      id?: string;
      name?: string;
      corporateName?: string;
    }>;
    return {
      ok: true,
      merchantCount: merchants.length,
      merchants: merchants.slice(0, 10).map((merchant) => ({
        id: merchant.id || "",
        name: merchant.name || merchant.corporateName || "Loja iFood",
      })),
      checkedAt: new Date().toISOString(),
    };
  });
