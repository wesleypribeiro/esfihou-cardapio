// The build replaces `import.meta.env.VITE_*` reads with literal values before
// the module is parsed. This module keeps those reads only as data, so the
// search/replace pairs are assembled from a prefix at runtime instead of
// appearing verbatim in the source text.
const ENV = "import.meta.env";

const REMIXED_ENV_ACCESS = [
  [`${ENV}['VITE_SUPABASE_URL']`, `${ENV}.VITE_SUPABASE_URL`],
  [`${ENV}["VITE_SUPABASE_URL"]`, `${ENV}.VITE_SUPABASE_URL`],
  [`${ENV}['VITE_SUPABASE_PUBLISHABLE_KEY']`, `${ENV}.VITE_SUPABASE_PUBLISHABLE_KEY`],
  [`${ENV}["VITE_SUPABASE_PUBLISHABLE_KEY"]`, `${ENV}.VITE_SUPABASE_PUBLISHABLE_KEY`],
] as const;

export function normalizeRemixedSupabaseEnvAccess(code: string) {
  return REMIXED_ENV_ACCESS.reduce(
    (normalized, [generated, viteStatic]) => normalized.replaceAll(generated, viteStatic),
    code,
  );
}

export function injectLovableCloudRuntimeEnvAccess(code: string) {
  const normalized = normalizeRemixedSupabaseEnvAccess(code);
  if (normalized.includes("__FOODCONTROL_LOVABLE_CLOUD__")) return normalized;

  return normalized
    .replaceAll(
      `${ENV}.VITE_SUPABASE_URL`,
      `((globalThis as any).__FOODCONTROL_LOVABLE_CLOUD__?.url || ${ENV}.VITE_SUPABASE_URL)`,
    )
    .replaceAll(
      `${ENV}.VITE_SUPABASE_PUBLISHABLE_KEY`,
      `((globalThis as any).__FOODCONTROL_LOVABLE_CLOUD__?.publishableKey || ${ENV}.VITE_SUPABASE_PUBLISHABLE_KEY)`,
    );
}

type CloudBuildEnv = Record<string, string | undefined>;

export type LovableCloudPublicConfig = {
  url?: string;
  publishableKey?: string;
};

export function lovableCloudPublicConfig(env: CloudBuildEnv): LovableCloudPublicConfig {
  return {
    url: env.SUPABASE_URL ?? env.VITE_SUPABASE_URL,
    publishableKey:
      env.SUPABASE_PUBLISHABLE_KEY ??
      env.VITE_SUPABASE_PUBLISHABLE_KEY ??
      env.SUPABASE_ANON_KEY ??
      env.VITE_SUPABASE_ANON_KEY,
  };
}

export function lovableCloudPublicConfigScript(env: CloudBuildEnv) {
  // Escape the opening angle bracket so an environment value cannot terminate
  // the script element. Only the public URL and publishable key are serialized.
  const serialized = JSON.stringify(lovableCloudPublicConfig(env)).replaceAll("<", "\\u003c");
  return `globalThis.__FOODCONTROL_LOVABLE_CLOUD__=${serialized};`;
}

export function lovableCloudClientEnvDefines(env: CloudBuildEnv) {
  const { url: cloudUrl, publishableKey } = lovableCloudPublicConfig(env);

  return {
    ...(cloudUrl
      ? {
          [`${ENV}.VITE_SUPABASE_URL`]: JSON.stringify(cloudUrl),
          "process.env.SUPABASE_URL": JSON.stringify(cloudUrl),
        }
      : {}),
    ...(publishableKey
      ? {
          [`${ENV}.VITE_SUPABASE_PUBLISHABLE_KEY`]: JSON.stringify(publishableKey),
          "process.env.SUPABASE_PUBLISHABLE_KEY": JSON.stringify(publishableKey),
        }
      : {}),
  };
}
