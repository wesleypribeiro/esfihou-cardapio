import { createFileRoute, redirect } from "@tanstack/react-router";

// Esfihou!: a raiz abre o cardápio. O painel fica em /entrar.
export const SLUG_CAFE = "esfihou";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/pedir/$slug", params: { slug: SLUG_CAFE } });
  },
});
