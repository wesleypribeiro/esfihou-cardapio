/* eslint-disable @typescript-eslint/no-explicit-any -- Server aggregates are typed after cloud schema regeneration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CalendarDays,
  CircleDollarSign,
  Clock3,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  Star,
  TrendingUp,
  UsersRound,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getMasterOverview } from "@/lib/master.functions";
import { brl } from "@/lib/format";

export const Route = createFileRoute("/master/painel")({ component: MasterOverviewPage });

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function initialRange(days = 30) {
  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  return { from: isoDate(from), to: isoDate(to) };
}

const statusLabel: Record<string, string> = {
  active: "Ativo",
  trial: "Em teste",
  inadimplente: "Inadimplente",
  suspended: "Suspenso",
  inactive: "Inativo",
};

const attentionTone: Record<string, string> = {
  red: "border-red-200 bg-red-50 text-red-700",
  amber: "border-amber-200 bg-amber-50 text-amber-700",
  blue: "border-sky-200 bg-sky-50 text-sky-700",
  violet: "border-violet-200 bg-violet-50 text-violet-700",
  zinc: "border-zinc-200 bg-zinc-100 text-zinc-700",
};

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  accent = "text-zinc-950",
}: {
  icon: typeof Building2;
  label: string;
  value: string | number;
  detail: string;
  accent?: string;
}) {
  return (
    <Card className="border-zinc-200 bg-white p-5 shadow-sm shadow-zinc-950/[.03]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[.12em] text-zinc-500">{label}</p>
          <p className={`mt-2 text-3xl font-black tracking-[-.05em] ${accent}`}>{value}</p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-zinc-100 text-zinc-600">
          <Icon className="h-4.5 w-4.5" />
        </span>
      </div>
      <p className="mt-3 text-xs leading-5 text-zinc-500">{detail}</p>
    </Card>
  );
}

function MasterOverviewPage() {
  const getOverview = useServerFn(getMasterOverview);
  const [range, setRange] = useState(() => initialRange());
  const query = useQuery({
    queryKey: ["master-overview", range.from, range.to],
    queryFn: () => getOverview({ data: range }),
  });
  const data = query.data;
  const stats = data?.stats;
  const periodDays = useMemo(() => {
    const start = new Date(`${range.from}T00:00:00`).getTime();
    const end = new Date(`${range.to}T00:00:00`).getTime();
    return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
  }, [range]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-5 border-b border-zinc-200 pb-6 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-black uppercase tracking-[.16em] text-red-600">
            <span className="h-2 w-2 rounded-full bg-red-600" /> Central proprietária
          </div>
          <h1 className="text-3xl font-black tracking-[-.045em] sm:text-4xl">
            Visão geral do FoodControl
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">
            Saúde comercial e operacional de todos os restaurantes, sem misturar os dados entre
            estabelecimentos.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex rounded-xl border border-zinc-200 bg-white p-1">
            {[7, 30, 90, 365].map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => setRange(initialRange(days))}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                  periodDays === days ? "bg-zinc-950 text-white" : "text-zinc-500 hover:bg-zinc-100"
                }`}
              >
                {days === 365 ? "1 ano" : `${days}d`}
              </button>
            ))}
          </div>
          <label className="grid gap-1 text-[10px] font-black uppercase tracking-wider text-zinc-500">
            Início
            <Input
              type="date"
              value={range.from}
              max={range.to}
              onChange={(event) => setRange((value) => ({ ...value, from: event.target.value }))}
              className="h-10 w-[142px] bg-white text-xs font-semibold"
            />
          </label>
          <label className="grid gap-1 text-[10px] font-black uppercase tracking-wider text-zinc-500">
            Fim
            <Input
              type="date"
              value={range.to}
              min={range.from}
              onChange={(event) => setRange((value) => ({ ...value, to: event.target.value }))}
              className="h-10 w-[142px] bg-white text-xs font-semibold"
            />
          </label>
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10 bg-white"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            aria-label="Atualizar painel"
          >
            <RefreshCw className={`h-4 w-4 ${query.isFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </header>

      {query.isError && (
        <Card className="border-red-200 bg-red-50 p-5 text-sm font-medium text-red-800">
          Não foi possível carregar o painel. {query.error.message}
        </Card>
      )}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          icon={CircleDollarSign}
          label="MRR da plataforma"
          value={brl(stats?.mrr ?? 0)}
          detail={`${stats?.active ?? 0} restaurantes ativos contribuindo para a receita mensal`}
          accent="text-emerald-700"
        />
        <MetricCard
          icon={Building2}
          label="Restaurantes"
          value={stats?.restaurants ?? 0}
          detail={`${stats?.trial ?? 0} em teste · ${stats?.delinquent ?? 0} em atenção financeira`}
        />
        <MetricCard
          icon={ShoppingBag}
          label={`Pedidos em ${periodDays} dias`}
          value={stats?.orders ?? 0}
          detail="Pedidos válidos somados em toda a base"
          accent="text-red-600"
        />
        <MetricCard
          icon={TrendingUp}
          label={`Volume em ${periodDays} dias`}
          value={brl(stats?.revenue ?? 0)}
          detail={`Ticket médio de ${brl(stats?.averageTicket ?? 0)}`}
          accent="text-violet-700"
        />
        <MetricCard
          icon={UsersRound}
          label="Clientes finais"
          value={stats?.customers ?? 0}
          detail="Cadastros somados nos restaurantes"
        />
        <MetricCard
          icon={MessageCircle}
          label="WhatsApps conectados"
          value={`${stats?.whatsappConnected ?? 0}/${stats?.restaurants ?? 0}`}
          detail="Instâncias com conexão ativa no momento"
        />
        <MetricCard
          icon={ReceiptText}
          label="Ticket por pedido"
          value={brl(stats?.averageTicket ?? 0)}
          detail="Média do valor operacional no período"
        />
        <MetricCard
          icon={Star}
          label="Satisfação média"
          value={stats?.averageRating ? `${stats.averageRating.toFixed(1)}/5` : "—"}
          detail="Avaliações recebidas no período selecionado"
        />
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.65fr_1fr]">
        <Card className="overflow-hidden border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-black">Pedidos e volume transacionado</p>
              <p className="mt-1 text-xs text-zinc-500">
                Evolução real dentro do período selecionado
              </p>
            </div>
            <Badge variant="outline" className="border-zinc-200 bg-zinc-50 text-zinc-600">
              <CalendarDays className="mr-1.5 h-3 w-3" /> {periodDays} dias
            </Badge>
          </div>
          <div className="h-[310px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.series ?? []} margin={{ left: -16, right: 8, top: 8 }}>
                <defs>
                  <linearGradient id="masterOrders" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#dc2626" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#dc2626" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="masterRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7c3aed" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="#7c3aed" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e4e4e7" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "#71717a" }}
                />
                <YAxis
                  yAxisId="orders"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11, fill: "#71717a" }}
                  allowDecimals={false}
                />
                <YAxis
                  yAxisId="revenue"
                  orientation="right"
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tick={{ fontSize: 10, fill: "#7c3aed" }}
                  tickFormatter={(value) =>
                    Number(value) >= 1000
                      ? `R$${Math.round(Number(value) / 1000)}k`
                      : `R$${Math.round(Number(value))}`
                  }
                />
                <Tooltip
                  contentStyle={{ borderRadius: 14, border: "1px solid #e4e4e7", fontSize: 12 }}
                  formatter={(value: number, name: string) =>
                    name === "receita" ? [brl(value), "Volume"] : [value, "Pedidos"]
                  }
                />
                <Area
                  yAxisId="orders"
                  type="monotone"
                  dataKey="pedidos"
                  stroke="#dc2626"
                  strokeWidth={2.5}
                  fill="url(#masterOrders)"
                />
                <Area
                  yAxisId="revenue"
                  type="monotone"
                  dataKey="receita"
                  stroke="#7c3aed"
                  strokeWidth={2}
                  fill="url(#masterRevenue)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="border-zinc-200 bg-zinc-950 p-5 text-white shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-black">Situação da base</p>
              <p className="mt-1 text-xs text-zinc-500">Leitura rápida dos contratos</p>
            </div>
            <Clock3 className="h-4 w-4 text-zinc-600" />
          </div>
          <div className="mt-7 space-y-5">
            {[
              ["Ativos", stats?.active ?? 0, "bg-emerald-400"],
              ["Em teste", stats?.trial ?? 0, "bg-sky-400"],
              ["Inadimplentes", stats?.delinquent ?? 0, "bg-red-400"],
              ["Suspensos/inativos", stats?.suspended ?? 0, "bg-zinc-500"],
            ].map(([label, value, color]) => {
              const total = Math.max(1, stats?.restaurants ?? 0);
              return (
                <div key={String(label)}>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-300">{label}</span>
                    <span className="font-black">{value}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${color}`}
                      style={{ width: `${Math.min(100, (Number(value) / total) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <a
            href="/master/lista-restaurantes"
            className="mt-8 flex items-center justify-between rounded-xl border border-white/10 bg-white/[.05] px-4 py-3 text-xs font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white"
          >
            Ver todos os restaurantes <ArrowUpRight className="h-4 w-4" />
          </a>
        </Card>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1fr_1.2fr]">
        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-black">Pontos de atenção</p>
              <p className="mt-1 text-xs text-zinc-500">
                Prioridades operacionais encontradas automaticamente
              </p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-50 text-amber-700">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="space-y-2.5">
            {(data?.attention ?? []).map((item: any, index: number) => (
              <div
                key={`${item.companyId}-${item.kind}-${index}`}
                className="flex items-start gap-3 rounded-xl border border-zinc-200 p-3.5"
              >
                <Badge
                  className={`${attentionTone[item.tone] ?? attentionTone.zinc} border shadow-none`}
                >
                  {item.kind}
                </Badge>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{item.company}</p>
                  <p className="mt-0.5 text-xs leading-5 text-zinc-500">{item.detail}</p>
                </div>
              </div>
            ))}
            {!query.isLoading && (data?.attention.length ?? 0) === 0 && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">
                Nenhuma pendência crítica encontrada.
              </div>
            )}
          </div>
        </Card>

        <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4">
            <p className="text-sm font-black">Restaurantes com maior volume</p>
            <p className="mt-1 text-xs text-zinc-500">Ranking operacional no período selecionado</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 text-[10px] font-black uppercase tracking-[.12em] text-zinc-500">
                  <th className="pb-3">Restaurante</th>
                  <th className="pb-3">Plano</th>
                  <th className="pb-3 text-right">Pedidos</th>
                  <th className="pb-3 text-right">Volume</th>
                </tr>
              </thead>
              <tbody>
                {(data?.topRestaurants ?? []).map((restaurant: any) => (
                  <tr key={restaurant.id} className="border-b border-zinc-100 last:border-0">
                    <td className="py-3.5">
                      <p className="font-bold">{restaurant.name}</p>
                      <p className="mt-0.5 text-xs text-zinc-500">/{restaurant.slug}</p>
                    </td>
                    <td className="py-3.5 capitalize text-zinc-600">{restaurant.plan}</td>
                    <td className="py-3.5 text-right font-bold">{restaurant.orders}</td>
                    <td className="py-3.5 text-right font-black">{brl(restaurant.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!query.isLoading && (data?.topRestaurants.length ?? 0) === 0 && (
            <p className="py-8 text-center text-sm text-zinc-500">
              Ainda não há pedidos no período.
            </p>
          )}
        </Card>
      </section>

      <Card className="border-zinc-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-4">
          <p className="text-sm font-black">Entradas recentes</p>
          <p className="mt-1 text-xs text-zinc-500">
            Últimos restaurantes cadastrados na plataforma
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(data?.recentRestaurants ?? []).map((restaurant: any) => (
            <div key={restaurant.id} className="rounded-2xl border border-zinc-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-bold">{restaurant.name}</p>
                  <p className="mt-1 truncate text-xs text-zinc-500">
                    {restaurant.email || `/${restaurant.slug}`}
                  </p>
                </div>
                <Badge variant="outline" className="shrink-0 text-[10px]">
                  {statusLabel[restaurant.status] ?? restaurant.status}
                </Badge>
              </div>
              <p className="mt-4 text-[11px] text-zinc-500">
                Criado em {new Date(restaurant.created_at).toLocaleDateString("pt-BR")}
              </p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
