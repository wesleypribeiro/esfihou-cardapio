# Esfihou! — cardápio com pedidos e painel

Cópia do sistema do Café da Ane (base FoodControl) para o Esfihou! (delivery de esfihas, Capivari, Campos do Jordão).

- Endereço: koinoniadev.com.br/esfihou-campos-do-jordao/cardapio (painel em `/cardapio/entrar`). O app mora nesse prefixo (`src/lib/base-path.ts`, `base` do Vite) e o `next.config.ts` do koinonia.tech faz o rewrite para o vercel.app.
- Banco: Supabase próprio, projeto qavspygwdywpwnnbedst (us-west-2, grátis). `supabase/schema.sql` recria o schema; depois rodam as migrações `20261124*` e `20261126*`, e o cadastro sai de `python3 scripts/seed-esfihou.py`.
- Cardápio: `scripts/cardapio_esfihou.py` (preços do cardápio online em 26/11/2026). Fotos em `public/esfihou/fotos`.
- Variáveis: ver `.env.example` (a chave secreta do Supabase só no `.env.local` e na Vercel).

Build: `npm install --legacy-peer-deps` e `npm run build:vercel`.
