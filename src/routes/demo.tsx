import { createFileRoute, Outlet, Link, redirect } from "@tanstack/react-router";
import { ArrowUpRight, CirclePlay } from "lucide-react";
import { DemoMobileHeader, DemoSidebar } from "@/components/DemoSidebar";

export const Route = createFileRoute("/demo")({
  // Esfihou!: sem a demonstração do produto.
  beforeLoad: () => {
    throw redirect({ to: "/entrar" });
  },
  component: Layout,
});

function Layout() {
  return (
    <div className="flex min-h-screen bg-[#f7f7f5]">
      <DemoSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <DemoMobileHeader />
        <div className="flex flex-col items-start gap-1.5 border-b border-orange-200 bg-orange-50 px-4 py-2.5 text-xs text-orange-950 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6">
          <span className="flex min-w-0 items-center gap-2 font-medium">
            <CirclePlay className="h-4 w-4 shrink-0 text-orange-600" />
            <span>Ambiente demonstrativo · dados fictícios.</span>
          </span>
          <Link
            to="/"
            className="flex shrink-0 items-center gap-1 font-bold text-orange-700 hover:text-orange-900"
          >
            Conhecer o produto <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <main className="mx-auto w-full max-w-[1480px] flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
