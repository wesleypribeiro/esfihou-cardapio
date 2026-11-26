import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { AuthProvider } from "@/hooks/useAuth";
import { Toaster } from "@/components/ui/sonner";
import { lovableCloudPublicConfigScript } from "@/lib/remix-env";

import appCss from "../styles.css?url";
import { BASE_PATH, caminho } from "@/lib/base-path";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const message = error instanceof Error ? error.message : "Erro inesperado";
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Algo deu errado</h1>
        <p className="mt-2 text-sm text-muted-foreground">{message}</p>
        <div className="mt-6">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Esfihou!" },
      { name: "description", content: "Cardápio e pedidos do Esfihou!, esfihas delivery no Capivari, Campos do Jordão" },
      { property: "og:title", content: "Esfihou!" },
      { name: "twitter:title", content: "Esfihou!" },
      {
        property: "og:description",
        content: "Cardápio e pedidos do Esfihou!, esfihas delivery no Capivari, Campos do Jordão",
      },
      {
        name: "twitter:description",
        content: "Cardápio e pedidos do Esfihou!, esfihas delivery no Capivari, Campos do Jordão",
      },
      {
        property: "og:image",
        content: caminho("/esfihou/og.jpg"),
      },
      {
        name: "twitter:image",
        content: caminho("/esfihou/og.jpg"),
      },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "icon", href: caminho("/esfihou/favicon.ico"), sizes: "any" },
      { rel: "apple-touch-icon", href: caminho("/esfihou/logo-180.png") },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Lilita+One&family=Outfit:wght@400;500;600;700&family=Space+Mono:wght@400;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  const cloudConfigScript =
    typeof document === "undefined"
      ? lovableCloudPublicConfigScript(typeof process === "undefined" ? {} : process.env)
      : "";

  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <script
          id="foodcontrol-lovable-cloud-config"
          suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: cloudConfigScript }}
        />
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <Outlet />
        <Toaster richColors position="top-right" />
      </AuthProvider>
    </QueryClientProvider>
  );
}
