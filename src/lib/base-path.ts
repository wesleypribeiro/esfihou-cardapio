// Esfihou!: o sistema mora em koinoniadev.com.br/esfihou-campos-do-jordao/cardapio.
// O site da Koinonia repassa esse caminho para este app na Vercel.
export const BASE_PATH = "/esfihou-campos-do-jordao/cardapio";

/** Prefixa um caminho absoluto do app ("/api/...", "/esfihou/...") com o BASE_PATH. */
export function caminho(path: string) {
  if (!path.startsWith("/") || path.startsWith(BASE_PATH + "/") || path === BASE_PATH) return path;
  return BASE_PATH + path;
}
