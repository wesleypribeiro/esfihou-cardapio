// Depois do build da Vercel: põe os arquivos estáticos dentro do caminho em que o app mora
// (koinoniadev.com.br/esfihou-campos-do-jordao/cardapio). O Nitro sempre gera na raiz.
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";

const BASE = "esfihou-campos-do-jordao/cardapio";
const estatico = ".vercel/output/static";
if (!existsSync(estatico)) {
  console.log("sem .vercel/output/static, nada a mover");
  process.exit(0);
}
const destino = join(estatico, BASE);
mkdirSync(destino, { recursive: true });
const primeiro = BASE.split("/")[0];
for (const nome of readdirSync(estatico)) {
  if (nome === primeiro) continue;
  renameSync(join(estatico, nome), join(destino, nome));
}
console.log("estáticos movidos para /" + BASE);
