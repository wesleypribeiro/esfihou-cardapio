import { createFileRoute, Outlet, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { MasterMobileHeader, MasterSidebar } from "@/components/MasterSidebar";

export const Route = createFileRoute("/master")({ component: Layout });

function Layout() {
  const { loading, session, isSuperAdmin } = useAuth();
  if (loading)
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f6f2] text-sm font-medium text-zinc-500">
        Validando acesso administrativo…
      </div>
    );
  if (!session) return <Navigate to="/superadmin" />;
  if (!isSuperAdmin) return <Navigate to="/app/pedidos" />;
  return (
    <div className="flex min-h-screen bg-[#f7f6f2] text-zinc-950">
      <MasterSidebar />
      <div className="min-w-0 flex-1">
        <MasterMobileHeader />
        <main className="mx-auto w-full max-w-[1580px] p-4 sm:p-6 lg:p-8 xl:p-10">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
