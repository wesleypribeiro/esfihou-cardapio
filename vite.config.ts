// Configuração para a Vercel: TanStack Start + Nitro (preset vercel no build da Vercel).
// Substitui o @lovable.dev/vite-tanstack-config, que publicava só na Cloudflare.
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import {
  injectLovableCloudRuntimeEnvAccess,
  lovableCloudClientEnvDefines,
  normalizeRemixedSupabaseEnvAccess,
} from "./src/lib/remix-env.ts";

// Mantido da base: normaliza a leitura das variáveis públicas do Supabase nos
// arquivos de integração gerados, para o Vite trocar pelos valores no build.
function normalizeRemixedCloudEnvAccess() {
  return {
    name: "foodcontrol-normalize-remixed-cloud-env",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      if (!id.includes("/src/integrations/supabase/")) return null;
      const normalized = id.split("?")[0].endsWith("/client.ts")
        ? injectLovableCloudRuntimeEnvAccess(code)
        : normalizeRemixedSupabaseEnvAccess(code);
      return normalized === code ? null : { code: normalized, map: null };
    },
  };
}

export default defineConfig({
  // Mora em koinoniadev.com.br/esfihou-campos-do-jordao/cardapio (ver src/lib/base-path.ts)
  base: "/esfihou-campos-do-jordao/cardapio/",
  server: { port: 3010 },
  resolve: { dedupe: ["react", "react-dom", "@tanstack/react-router"] },
  define: lovableCloudClientEnvDefines(process.env),
  plugins: [
    normalizeRemixedCloudEnvAccess(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    tailwindcss(),
    tanstackStart({ server: { entry: "server" } }),
    nitro(),
    viteReact(),
  ],
});
