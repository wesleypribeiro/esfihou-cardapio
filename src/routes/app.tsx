import { createFileRoute, Outlet, Navigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { TenantMobileHeader, TenantSidebar } from "@/components/TenantSidebar";
import { TrialBanner } from "@/components/TrialBanner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { canAccessTenantPath, tenantHomeForRole } from "@/lib/tenant-access";

export const Route = createFileRoute("/app")({ component: Layout });

function Layout() {
  const { loading, session, membership, signOut } = useAuth();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Carregando…
      </div>
    );
  if (!session) return <Navigate to="/entrar" />;
  // Sistema exclusivo do Esfihou!: toda conta nova já entra no Esfihou (gatilho no banco).
  if (!membership) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f7f7f5] p-4">
        <Card className="w-full max-w-md p-6 text-center">
          <h1 className="text-xl font-bold">Conta sem acesso ao painel</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Esta conta ainda não está ligada ao Esfihou!. Fale com o administrador do sistema.
          </p>
          <Button variant="outline" className="mt-5" onClick={() => signOut()}>
            Sair
          </Button>
        </Card>
      </div>
    );
  }
  if (pathname === "/app/onboarding") {
    return <Navigate to={tenantHomeForRole(membership.role)} />;
  }
  if (membership && !["trial", "active"].includes(membership.company?.status ?? "inactive")) {
    if (membership.role === "admin" || membership.role === "super_admin") {
      if (!pathname.startsWith("/app/configuracoes")) {
        return <Navigate to="/app/configuracoes" />;
      }
    } else {
      return (
        <div className="grid min-h-screen place-items-center bg-[#f7f7f5] p-4">
          <Card className="w-full max-w-md p-6 text-center">
            <h1 className="text-xl font-bold">Acesso temporariamente indisponível</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              O administrador do restaurante precisa regularizar ou reativar a operação.
            </p>
            <Button variant="outline" className="mt-5" onClick={() => signOut()}>
              Sair
            </Button>
          </Card>
        </div>
      );
    }
  }
  if (membership && !canAccessTenantPath(membership.role, pathname)) {
    return <Navigate to={tenantHomeForRole(membership.role)} />;
  }
  if (pathname === "/app/cozinha") {
    return <Outlet />;
  }
  return (
    <div className="flex min-h-screen bg-[#f7f7f5]">
      <TenantSidebar companyName={membership?.company?.name} role={membership?.role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TenantMobileHeader companyName={membership?.company?.name} role={membership?.role} />
        {membership && <TrialBanner membership={membership} />}
        <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
