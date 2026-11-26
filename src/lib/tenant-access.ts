import type { AppRole } from "@/hooks/useAuth";

// Esfihou!: só estas telas ficam abertas no painel. As demais continuam no
// código do FoodControl, mas redirecionam para Pedidos.
const PAINEL = [
  "/app/pedidos",
  "/app/cozinha",
  "/app/entregas",
  "/app/cardapio",
  "/app/configuracoes",
  "/app/onboarding",
] as const;

const routeAccess: Partial<Record<AppRole, readonly string[]>> = {
  garcom: ["/app/pedidos", "/app/atendimento"],
  cozinha: ["/app/pedidos", "/app/cozinha"],
  entregador: ["/app/pedidos", "/app/entregas"],
  caixa: ["/app/pedidos", "/app/entregas"],
  demo: ["/app/pedidos"],
};

const casa = (path: string, lista: readonly string[]) =>
  lista.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));

export function canAccessTenantPath(role: AppRole, path: string) {
  if (!casa(path, PAINEL)) return false;
  if (role === "admin" || role === "super_admin") return true;
  return casa(path, routeAccess[role] ?? []);
}

export function tenantHomeForRole(_role: AppRole) {
  return "/app/pedidos" as const;
}
