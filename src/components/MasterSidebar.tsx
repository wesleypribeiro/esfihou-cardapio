import { Link, useRouterState } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Building2,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  ReceiptText,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const groups = [
  {
    label: "Gestão global",
    items: [
      { to: "/master/painel", label: "Visão geral", icon: LayoutDashboard },
      { to: "/master/lista-restaurantes", label: "Restaurantes", icon: Building2 },
      { to: "/master/planos-consumo", label: "Planos e consumo", icon: ReceiptText },
    ],
  },
  {
    label: "Implantação",
    items: [
      { to: "/master/novo-restaurante", label: "Novo restaurante", icon: PlusCircle },
      { to: "/master/integracoes", label: "Integrações", icon: Unplug },
    ],
  },
] as const;

function MasterBrand() {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-red-600 to-orange-400 text-white shadow-lg shadow-red-950/30">
        <ShieldCheck className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <div className="truncate font-extrabold tracking-tight text-white">FoodControl</div>
        <div className="text-[10px] font-bold uppercase tracking-[.18em] text-red-400">
          Superadmin
        </div>
      </div>
    </div>
  );
}

function MasterNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = useRouterState({ select: (route) => route.location.pathname });
  return (
    <nav className="space-y-6">
      {groups.map((group) => (
        <div key={group.label}>
          <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-zinc-600">
            {group.label}
          </div>
          <div className="space-y-1">
            {group.items.map((item) => {
              const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
              const link = (
                <Link
                  to={item.to}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                    active
                      ? "bg-white text-zinc-950 shadow-sm"
                      : "text-zinc-400 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <item.icon className={`h-4 w-4 ${active ? "text-red-600" : ""}`} />
                  <span>{item.label}</span>
                </Link>
              );
              return mobile ? (
                <SheetClose asChild key={item.to}>
                  {link}
                </SheetClose>
              ) : (
                <div key={item.to}>{link}</div>
              );
            })}
          </div>
        </div>
      ))}
      <div>
        <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-zinc-600">
          Atalhos
        </div>
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-zinc-400 transition hover:bg-white/5 hover:text-white"
        >
          <Flame className="h-4 w-4" />
          <span className="flex-1">Abrir produto</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </div>
    </nav>
  );
}

function MasterAccount({ mobile = false }: { mobile?: boolean }) {
  const { email, signOut } = useAuth();
  const name = (email || "Master").split("@")[0];
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.04] p-3">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-red-500/15 text-xs font-black uppercase text-red-400 ring-1 ring-red-400/20">
          {name.slice(0, 1)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-bold text-zinc-200">{name}</div>
          <div className="truncate text-[10px] font-semibold text-red-400">Superadmin</div>
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="mt-2 h-8 w-full justify-start rounded-lg text-xs text-zinc-400 hover:bg-white/10 hover:text-white"
        onClick={async () => {
          await signOut();
          window.location.href = "/superadmin";
        }}
      >
        <LogOut className="mr-2 h-3.5 w-3.5" /> Sair
      </Button>
      {mobile && (
        <p className="mt-2 text-[10px] leading-4 text-zinc-600">
          A central proprietária é separada do painel dos restaurantes.
        </p>
      )}
    </div>
  );
}

export function MasterSidebar() {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-zinc-950 p-4 md:flex">
      <div className="px-2 py-2">
        <MasterBrand />
      </div>
      <div className="mt-7 flex-1 overflow-y-auto pr-1">
        <MasterNavigation />
      </div>
      <MasterAccount />
    </aside>
  );
}

export function MasterMobileHeader() {
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-red-600 to-orange-400 text-white">
          <ShieldCheck className="h-4 w-4" />
        </span>
        <div>
          <div className="text-sm font-extrabold">FoodControl</div>
          <div className="text-[9px] font-bold uppercase tracking-[.15em] text-red-600">
            Superadmin
          </div>
        </div>
      </div>
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="outline" size="icon" aria-label="Abrir menu administrativo">
            <Menu className="h-4 w-4" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="left"
          className="flex w-[86%] flex-col border-zinc-800 bg-zinc-950 p-4 text-white"
        >
          <SheetTitle className="sr-only">Navegação do superadmin</SheetTitle>
          <div className="px-2 py-2">
            <MasterBrand />
          </div>
          <div className="mt-7 flex-1 overflow-y-auto pb-4">
            <MasterNavigation mobile />
          </div>
          <MasterAccount mobile />
        </SheetContent>
      </Sheet>
    </header>
  );
}
