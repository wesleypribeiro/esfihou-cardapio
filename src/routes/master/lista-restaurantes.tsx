/* eslint-disable @typescript-eslint/no-explicit-any -- Server aggregates are typed after cloud schema regeneration. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  CircleDollarSign,
  Eye,
  Filter,
  Mail,
  MenuSquare,
  MessageCircle,
  Phone,
  Search,
  ShoppingBag,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { brl } from "@/lib/format";
import { formatBrazilPhone, formatCnpj } from "@/lib/input-format";
import { listMasterRestaurants, updateMasterRestaurantStatus } from "@/lib/master.functions";

export const Route = createFileRoute("/master/lista-restaurantes")({
  component: MasterRestaurantsPage,
});

const statusOptions = [
  ["all", "Todos os status"],
  ["active", "Ativos"],
  ["trial", "Em teste"],
  ["inadimplente", "Inadimplentes"],
  ["suspended", "Suspensos"],
  ["inactive", "Inativos"],
] as const;

const planOptions = [
  ["all", "Todos os planos"],
  ["starter", "Starter"],
  ["pro", "Profissional"],
  ["enterprise", "Enterprise"],
] as const;

const statusMeta: Record<string, { label: string; className: string }> = {
  active: { label: "Ativo", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  trial: { label: "Em teste", className: "border-sky-200 bg-sky-50 text-sky-700" },
  inadimplente: { label: "Inadimplente", className: "border-red-200 bg-red-50 text-red-700" },
  suspended: { label: "Suspenso", className: "border-amber-200 bg-amber-50 text-amber-700" },
  inactive: { label: "Inativo", className: "border-zinc-200 bg-zinc-100 text-zinc-600" },
};

function StatusBadge({ status }: { status: string }) {
  const meta = statusMeta[status] ?? { label: status, className: "border-zinc-200 bg-zinc-50" };
  return <Badge className={`${meta.className} border shadow-none`}>{meta.label}</Badge>;
}

function Summary({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: number;
}) {
  return (
    <Card className="border-zinc-200 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-zinc-100 text-zinc-600">
          <Icon className="h-4 w-4" />
        </span>
        <div>
          <p className="text-2xl font-black tracking-tight">{value}</p>
          <p className="text-[10px] font-black uppercase tracking-wider text-zinc-500">{label}</p>
        </div>
      </div>
    </Card>
  );
}

function MasterRestaurantsPage() {
  const queryClient = useQueryClient();
  const listRestaurants = useServerFn(listMasterRestaurants);
  const updateStatus = useServerFn(updateMasterRestaurantStatus);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statusOptions)[number][0]>("all");
  const [plan, setPlan] = useState<(typeof planOptions)[number][0]>("all");
  const [selected, setSelected] = useState<any | null>(null);
  const [nextStatus, setNextStatus] = useState("active");

  const query = useQuery({
    queryKey: ["master-restaurants", search, status, plan],
    queryFn: () => listRestaurants({ data: { search, status, plan } }),
  });
  const rows = query.data?.rows ?? [];
  const stats = query.data?.stats;
  const statusMutation = useMutation({
    mutationFn: () => updateStatus({ data: { companyId: selected.id, status: nextStatus as any } }),
    onSuccess: async () => {
      toast.success("Status do restaurante atualizado.");
      setSelected((current: any) => (current ? { ...current, status: nextStatus } : current));
      await queryClient.invalidateQueries({ queryKey: ["master-restaurants"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar."),
  });

  const openDetails = (restaurant: any) => {
    setSelected(restaurant);
    setNextStatus(restaurant.status);
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-zinc-200 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[.16em] text-red-600">
            Gestão global
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-[-.045em] sm:text-4xl">Restaurantes</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            Operação, plano, atividade e conexão de cada conta em uma única lista.
          </p>
        </div>
        <Button asChild className="bg-zinc-950 text-white hover:bg-zinc-800">
          <a href="/master/novo-restaurante">
            Novo restaurante <ArrowUpRight className="ml-2 h-4 w-4" />
          </a>
        </Button>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Summary icon={Building2} label="Total" value={stats?.total ?? 0} />
        <Summary icon={CheckCircle2} label="Ativos" value={stats?.active ?? 0} />
        <Summary icon={CalendarClock} label="Em teste" value={stats?.trial ?? 0} />
        <Summary icon={CircleDollarSign} label="Atenção" value={stats?.attention ?? 0} />
        <Summary
          icon={MessageCircle}
          label="WhatsApp online"
          value={stats?.whatsappConnected ?? 0}
        />
      </section>

      <Card className="border-zinc-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-[1fr_200px_200px]">
          <label className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar nome, e-mail, telefone ou endereço público"
              className="h-11 pl-10"
            />
          </label>
          <label className="relative">
            <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as typeof status)}
              className="h-11 w-full appearance-none rounded-md border border-input bg-white pl-10 pr-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-zinc-300"
            >
              {statusOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <select
            value={plan}
            onChange={(event) => setPlan(event.target.value as typeof plan)}
            className="h-11 w-full rounded-md border border-input bg-white px-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-zinc-300"
          >
            {planOptions.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {query.isError && (
        <Card className="border-red-200 bg-red-50 p-5 text-sm font-medium text-red-800">
          Não foi possível carregar os restaurantes. {query.error.message}
        </Card>
      )}

      <Card className="hidden overflow-hidden border-zinc-200 bg-white p-0 shadow-sm md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-zinc-50 text-[10px] font-black uppercase tracking-[.12em] text-zinc-500">
              <tr>
                <th className="px-5 py-4">Restaurante</th>
                <th className="px-4 py-4">Plano</th>
                <th className="px-4 py-4">Status</th>
                <th className="px-4 py-4 text-right">Pedidos 30d</th>
                <th className="px-4 py-4 text-right">Volume 30d</th>
                <th className="px-4 py-4">WhatsApp</th>
                <th className="px-5 py-4 text-right">Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((restaurant: any) => (
                <tr
                  key={restaurant.id}
                  className="border-t border-zinc-100 transition hover:bg-zinc-50/70"
                >
                  <td className="px-5 py-4">
                    <p className="font-bold">{restaurant.name}</p>
                    <p className="mt-1 text-xs text-zinc-500">/{restaurant.slug}</p>
                  </td>
                  <td className="px-4 py-4">
                    <p className="font-semibold capitalize">{restaurant.plano}</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {brl(Number(restaurant.valor_mensal ?? 0))}/mês
                    </p>
                  </td>
                  <td className="px-4 py-4">
                    <StatusBadge status={restaurant.status} />
                  </td>
                  <td className="px-4 py-4 text-right font-bold">{restaurant.orders30d}</td>
                  <td className="px-4 py-4 text-right font-black">{brl(restaurant.revenue30d)}</td>
                  <td className="px-4 py-4">
                    {restaurant.whatsapp?.status === "connected" ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        Conectado
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-zinc-400">Desconectado</span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <Button variant="outline" size="sm" onClick={() => openDetails(restaurant)}>
                      <Eye className="mr-2 h-3.5 w-3.5" />
                      Ver
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!query.isLoading && rows.length === 0 && (
          <p className="p-10 text-center text-sm text-zinc-500">
            Nenhum restaurante encontrado com esses filtros.
          </p>
        )}
      </Card>

      <div className="grid gap-3 md:hidden">
        {rows.map((restaurant: any) => (
          <Card
            key={restaurant.id}
            className="border-zinc-200 bg-white p-4 shadow-sm"
            onClick={() => openDetails(restaurant)}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-black">{restaurant.name}</p>
                <p className="mt-1 truncate text-xs text-zinc-500">/{restaurant.slug}</p>
              </div>
              <StatusBadge status={restaurant.status} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-3 text-xs">
              <div>
                <p className="text-zinc-500">Pedidos 30d</p>
                <p className="mt-1 font-black">{restaurant.orders30d}</p>
              </div>
              <div>
                <p className="text-zinc-500">Volume 30d</p>
                <p className="mt-1 font-black">{brl(restaurant.revenue30d)}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto border-zinc-200 p-0">
          {selected && (
            <>
              <DialogHeader className="border-b border-zinc-200 bg-zinc-50 p-6 pr-12">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <DialogTitle className="text-2xl font-black tracking-tight">
                      {selected.name}
                    </DialogTitle>
                    <DialogDescription className="mt-1">
                      /{selected.slug} · cadastrado em{" "}
                      {new Date(selected.created_at).toLocaleDateString("pt-BR")}
                    </DialogDescription>
                  </div>
                  <StatusBadge status={selected.status} />
                </div>
              </DialogHeader>
              <div className="space-y-6 p-6">
                <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    [ShoppingBag, "Pedidos 30d", selected.orders30d],
                    [CircleDollarSign, "Volume 30d", brl(selected.revenue30d)],
                    [UsersRound, "Clientes", selected.customers],
                    [MenuSquare, "Itens ativos", selected.menuItems],
                  ].map(([Icon, label, value]: any) => (
                    <div key={label} className="rounded-2xl border border-zinc-200 p-4">
                      <Icon className="h-4 w-4 text-zinc-400" />
                      <p className="mt-3 text-lg font-black">{value}</p>
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        {label}
                      </p>
                    </div>
                  ))}
                </section>

                <section className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-zinc-200 p-4">
                    <p className="text-xs font-black uppercase tracking-wider text-zinc-500">
                      Contato
                    </p>
                    <div className="mt-4 space-y-3 text-sm">
                      <p className="flex items-center gap-2">
                        <Mail className="h-4 w-4 text-zinc-400" />
                        {selected.email || "Não informado"}
                      </p>
                      <p className="flex items-center gap-2">
                        <Phone className="h-4 w-4 text-zinc-400" />
                        {selected.telefone ? formatBrazilPhone(selected.telefone) : "Não informado"}
                      </p>
                      <p className="text-xs text-zinc-500">
                        CNPJ: {selected.cnpj ? formatCnpj(selected.cnpj) : "não informado"}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-zinc-200 p-4">
                    <p className="text-xs font-black uppercase tracking-wider text-zinc-500">
                      Estrutura
                    </p>
                    <div className="mt-4 space-y-2 text-sm">
                      <p className="flex justify-between">
                        <span className="text-zinc-500">Equipe ativa</span>
                        <strong>{selected.teamMembers}</strong>
                      </p>
                      <p className="flex justify-between">
                        <span className="text-zinc-500">Plano</span>
                        <strong className="capitalize">{selected.plano}</strong>
                      </p>
                      <p className="flex justify-between">
                        <span className="text-zinc-500">Mensalidade</span>
                        <strong>{brl(Number(selected.valor_mensal ?? 0))}</strong>
                      </p>
                      <p className="flex justify-between">
                        <span className="text-zinc-500">WhatsApp</span>
                        <strong>
                          {selected.whatsapp?.status === "connected" ? "Conectado" : "Desconectado"}
                        </strong>
                      </p>
                    </div>
                  </div>
                </section>

                <section className="rounded-2xl border border-zinc-200 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <label className="flex-1 text-xs font-black uppercase tracking-wider text-zinc-500">
                      Status da conta
                      <select
                        value={nextStatus}
                        onChange={(event) => setNextStatus(event.target.value)}
                        className="mt-2 h-10 w-full rounded-md border border-input bg-white px-3 text-sm font-semibold normal-case tracking-normal text-zinc-950"
                      >
                        {statusOptions
                          .filter(([value]) => value !== "all")
                          .map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                      </select>
                    </label>
                    <Button
                      disabled={nextStatus === selected.status || statusMutation.isPending}
                      onClick={() => statusMutation.mutate()}
                      className="bg-zinc-950 text-white hover:bg-zinc-800"
                    >
                      {statusMutation.isPending ? "Salvando…" : "Salvar status"}
                    </Button>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-zinc-500">
                    A mudança de status afeta o acesso do restaurante. Revise antes de salvar.
                  </p>
                </section>
              </div>
              <DialogFooter className="border-t border-zinc-200 bg-zinc-50 p-4 sm:justify-between">
                <Button asChild variant="outline">
                  <a href={`/pedir/${selected.slug}`} target="_blank" rel="noreferrer">
                    Abrir cardápio público <ArrowUpRight className="ml-2 h-4 w-4" />
                  </a>
                </Button>
                <Button variant="ghost" onClick={() => setSelected(null)}>
                  Fechar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
