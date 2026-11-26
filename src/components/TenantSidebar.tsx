import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  ClipboardList,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  MonitorUp,
  RadioTower,
  Settings,
  Bike,
  Sparkles,
  TicketPercent,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  BadgePercent,
  Boxes,
  WalletCards,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import type { AppRole } from "@/hooks/useAuth";
import { canAccessTenantPath } from "@/lib/tenant-access";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { BASE_PATH, caminho } from "@/lib/base-path";

// Esfihou!: o painel mostra só o que o delivery usa no dia a dia.
const groups = [
  {
    label: "Operação",
    items: [
      { to: "/app/pedidos", label: "Pedidos", icon: ClipboardList },
      { to: "/app/cozinha", label: "Tela da cozinha", icon: MonitorUp, badge: "Ao vivo" },
      { to: "/app/entregas", label: "Entregas", icon: Bike },
      { to: "/app/cardapio", label: "Cardápio", icon: UtensilsCrossed },
    ],
  },
  {
    label: "Ajustes",
    items: [{ to: "/app/configuracoes", label: "Configurações", icon: Settings }],
  },
] as const;

function Brand({ companyName }: { companyName?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <img
        src={caminho("/esfihou/logo-180.png")}
        alt=""
        className="h-10 w-10 shrink-0 rounded-2xl"
      />
      <div className="min-w-0">
        <div className="truncate font-extrabold tracking-tight text-white">
          {companyName ?? "Esfihou!"}
        </div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
          Painel do restaurante
        </div>
      </div>
    </div>
  );
}

function Navigation({ mobile = false, role }: { mobile?: boolean; role?: AppRole }) {
  const pathname = useRouterState({ select: (route) => route.location.pathname });
  return (
    <nav className="space-y-5">
      {groups.map((group) => (
        <div key={group.label}>
          <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-600">
            {group.label}
          </div>
          <div className="space-y-1">
            {group.items
              .filter((item) => !role || canAccessTenantPath(role, item.to))
              .map((item) => {
                const active = pathname === item.to || pathname.startsWith(item.to + "/");
                const content = (
                  <Link
                    to={item.to}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-white text-zinc-950 shadow-sm"
                        : "text-zinc-400 hover:bg-white/5 hover:text-white"
                    }`}
                  >
                    <item.icon className={`h-4 w-4 ${active ? "text-red-600" : ""}`} />
                    <span className="flex-1">{item.label}</span>
                    {"badge" in item && item.badge && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${active ? "bg-red-50 text-red-600" : "bg-white/10 text-zinc-400"}`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
                return mobile ? (
                  <SheetClose asChild key={item.to}>
                    {content}
                  </SheetClose>
                ) : (
                  <div key={item.to}>{content}</div>
                );
              })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function AccountFooter({ mobile = false }: { mobile?: boolean }) {
  const { signOut, email } = useAuth();
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.04] p-3">
      <div className="truncate text-xs font-medium text-zinc-300">{email}</div>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2 h-8 w-full justify-start rounded-lg text-xs text-zinc-400 hover:bg-white/10 hover:text-white"
        onClick={() => signOut()}
      >
        <LogOut className="mr-2 h-3.5 w-3.5" /> Sair
      </Button>
      {mobile && (
        <div className="mt-2 text-[10px] leading-4 text-zinc-600">
          Seus dados permanecem separados por restaurante.
        </div>
      )}
    </div>
  );
}

export function TenantSidebar({ companyName, role }: { companyName?: string; role?: AppRole }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-zinc-950 p-4 md:flex">
      <div className="px-2 py-2">
        <Brand companyName={companyName} />
      </div>
      <div className="mt-6 flex-1 overflow-y-auto pr-1">
        <Navigation role={role} />
      </div>
      <AccountFooter />
    </aside>
  );
}

export function TenantMobileHeader({
  companyName,
  role,
}: {
  companyName?: string;
  role?: AppRole;
}) {
  return (
    <div className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <img
          src={caminho("/esfihou/logo-180.png")}
          alt=""
          className="h-9 w-9 shrink-0 rounded-xl"
        />
        <div className="min-w-0">
          <div className="truncate text-sm font-extrabold">{companyName ?? "Esfihou!"}</div>
          <div className="text-[9px] uppercase tracking-[0.15em] text-zinc-500">Painel</div>
        </div>
      </div>
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Abrir menu">
            <Menu className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          className="flex w-[86%] flex-col border-zinc-800 bg-zinc-950 p-4 text-white"
        >
          <SheetTitle className="sr-only">Navegação do restaurante</SheetTitle>
          <div className="px-2 py-2">
            <Brand companyName={companyName} />
          </div>
          <div className="mt-7 flex-1 overflow-y-auto pb-4">
            <Navigation mobile role={role} />
          </div>
          <AccountFooter mobile />
        </SheetContent>
      </Sheet>
    </div>
  );
}
