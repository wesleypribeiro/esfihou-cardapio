import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  ClipboardList,
  DollarSign,
  Flame,
  LayoutDashboard,
  Menu,
  Settings,
  Sparkles,
  Store,
  Truck,
  UserCog,
  Users,
  UtensilsCrossed,
  Armchair,
  BriefcaseBusiness,
  TrendingUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const groups = [
  {
    label: "Operação",
    items: [
      { to: "/demo/dashboard", label: "Visão geral", icon: LayoutDashboard },
      { to: "/demo/pedidos", label: "Pedidos", icon: ClipboardList },
      { to: "/demo/atendimento", label: "Salão e balcão", icon: Armchair, badge: "Novo" },
      { to: "/demo/cardapio", label: "Cardápio", icon: UtensilsCrossed },
      { to: "/demo/entregas", label: "Entregas", icon: Truck },
    ],
  },
  {
    label: "Relacionamento",
    items: [
      { to: "/demo/clientes", label: "Clientes", icon: Users },
      { to: "/demo/ai-growth", label: "Crescimento", icon: Sparkles, badge: "Dados" },
    ],
  },
  {
    label: "Gestão",
    items: [
      { to: "/demo/vendas", label: "Vendas e desempenho", icon: TrendingUp, badge: "Novo" },
      { to: "/demo/gestao", label: "Gestão do negócio", icon: BriefcaseBusiness, badge: "V2.3" },
      { to: "/demo/financeiro", label: "Financeiro", icon: DollarSign },
      { to: "/demo/relatorios", label: "Relatórios", icon: BarChart3 },
      { to: "/demo/equipe", label: "Equipe", icon: UserCog },
      { to: "/demo/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
] as const;

function DemoBrand() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-red-500 to-orange-400 text-white shadow-lg shadow-red-950/30">
        <Flame className="h-5 w-5" />
      </span>
      <div>
        <div className="font-extrabold tracking-tight text-white">FoodControl</div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
          Ambiente demonstrativo
        </div>
      </div>
    </div>
  );
}

function DemoNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = useRouterState({ select: (route) => route.location.pathname });
  return (
    <nav className="space-y-5">
      {groups.map((group) => (
        <div key={group.label}>
          <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-600">
            {group.label}
          </div>
          <div className="space-y-1">
            {group.items.map((item) => {
              const active = pathname === item.to;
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

export function DemoSidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-zinc-950 p-4 md:flex">
      <div className="px-2 py-2">
        <DemoBrand />
      </div>
      <div className="mt-6 flex-1 overflow-y-auto pr-1">
        <DemoNavigation />
      </div>
      <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.04] p-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Store className="h-3.5 w-3.5 text-orange-400" /> Hamburgueria do Zé
        </div>
        <p className="mt-1.5 text-[10px] leading-4 text-zinc-500">
          Dados fictícios. Nenhuma alteração afeta um restaurante real.
        </p>
        <Button
          asChild
          size="sm"
          variant="secondary"
          className="mt-3 h-8 w-full rounded-lg text-xs"
        >
          <Link to="/pedir/$slug" params={{ slug: "hamburgueria-ze" }}>
            Ver cardápio do cliente
          </Link>
        </Button>
      </div>
    </aside>
  );
}

export function DemoMobileHeader() {
  return (
    <div className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:hidden">
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-red-500 to-orange-400 text-white">
          <Flame className="h-4 w-4" />
        </span>
        <div>
          <div className="text-sm font-extrabold">FoodControl</div>
          <div className="text-[9px] uppercase tracking-[0.15em] text-zinc-500">Demo</div>
        </div>
      </div>
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Abrir menu">
            <Menu className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[86%] border-zinc-800 bg-zinc-950 p-4 text-white">
          <SheetTitle className="sr-only">Navegação da demonstração</SheetTitle>
          <div className="px-2 py-2">
            <DemoBrand />
          </div>
          <div className="mt-7">
            <DemoNavigation mobile />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
