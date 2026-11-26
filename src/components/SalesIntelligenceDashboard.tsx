import { useMemo } from "react";
import { differenceInCalendarDays, format, parseISO, subDays } from "date-fns";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CalendarDays,
  Clock3,
  Download,
  Lightbulb,
  PackageCheck,
  ReceiptText,
  Repeat2,
  ShoppingBag,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  WalletCards,
} from "lucide-react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { brl } from "@/lib/format";
import { orderPaymentLabel } from "@/lib/order-status";
import {
  type SalesDateRange,
  type SalesIntelligence,
  salesGrowthRecommendations,
} from "@/lib/sales-intelligence";

type Props = {
  data?: SalesIntelligence;
  range: SalesDateRange;
  onRangeChange: (range: SalesDateRange) => void;
  loading?: boolean;
  error?: string | null;
  demo?: boolean;
};

const weekdayLabels = ["", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const channelLabels: Record<string, string> = {
  delivery: "Delivery",
  dine_in: "Salão",
  mesa: "Salão",
  counter: "Balcão",
  balcao: "Balcão",
  pickup: "Retirada",
};
const pieColors = ["#ef4444", "#f97316", "#f59e0b", "#18181b", "#a1a1aa"];

function dateKey(date: Date) {
  return format(date, "yyyy-MM-dd");
}

function Delta({ value }: { value: number | null }) {
  if (value == null) return <span className="text-xs text-muted-foreground">Sem comparação</span>;
  const positive = value >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold ${positive ? "text-emerald-600" : "text-red-600"}`}
    >
      {positive ? (
        <ArrowUpRight className="h-3.5 w-3.5" />
      ) : (
        <ArrowDownRight className="h-3.5 w-3.5" />
      )}
      {Math.abs(value).toFixed(1)}% vs. período anterior
    </span>
  );
}

function MetricCard({
  label,
  value,
  detail,
  delta,
  icon: Icon,
  accent = "red",
}: {
  label: string;
  value: string;
  detail?: string;
  delta?: number | null;
  icon: typeof TrendingUp;
  accent?: "red" | "orange" | "emerald" | "zinc";
}) {
  const accentClasses = {
    red: "bg-red-50 text-red-600",
    orange: "bg-orange-50 text-orange-600",
    emerald: "bg-emerald-50 text-emerald-600",
    zinc: "bg-zinc-100 text-zinc-700",
  }[accent];
  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {label}
          </p>
          <p className="mt-2 text-[1.65rem] font-black leading-tight tracking-tight">{value}</p>
        </div>
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${accentClasses}`}>
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <div className="mt-3 min-h-5">
        {delta !== undefined ? (
          <Delta value={delta} />
        ) : (
          <p className="text-xs text-muted-foreground">{detail}</p>
        )}
      </div>
    </Card>
  );
}

function downloadCsv(data: SalesIntelligence) {
  const rows = [
    ["Produto", "Quantidade", "Faturamento", "Custo estimado", "Margem", "Margem %", "Estoque"],
    ...data.products.map((product) => [
      product.name,
      product.quantity,
      product.revenue.toFixed(2),
      product.estimated_cost.toFixed(2),
      product.margin.toFixed(2),
      product.margin_percent.toFixed(1),
      product.track_stock ? product.stock_quantity : "Não controlado",
    ]),
  ];
  const csv = rows
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(";"))
    .join("\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `foodcontrol-vendas-${data.period.from}-${data.period.to}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
  toast.success("Relatório de produtos exportado.");
}

function RangeControls({ range, onRangeChange }: Pick<Props, "range" | "onRangeChange">) {
  const selectedDays = differenceInCalendarDays(parseISO(range.to), parseISO(range.from)) + 1;
  const applyDays = (days: number) => {
    const to = new Date();
    onRangeChange({ from: dateKey(subDays(to, days - 1)), to: dateKey(to) });
  };
  return (
    <Card className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap gap-2">
        {[
          ["Hoje", 1],
          ["7 dias", 7],
          ["30 dias", 30],
          ["90 dias", 90],
        ].map(([label, days]) => (
          <Button
            key={String(label)}
            variant={Number(days) === selectedDays ? "default" : "outline"}
            size="sm"
            onClick={() => applyDays(Number(days))}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
          <CalendarDays className="h-4 w-4" /> Período
        </span>
        <Input
          aria-label="Data inicial"
          type="date"
          className="h-9 sm:w-36"
          value={range.from}
          max={range.to}
          onChange={(event) => onRangeChange({ ...range, from: event.target.value })}
        />
        <span className="hidden text-xs text-muted-foreground sm:inline">até</span>
        <Input
          aria-label="Data final"
          type="date"
          className="h-9 sm:w-36"
          value={range.to}
          min={range.from}
          max={dateKey(new Date())}
          onChange={(event) => onRangeChange({ ...range, to: event.target.value })}
        />
      </div>
    </Card>
  );
}

function SkeletonDashboard() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="h-36 rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-80 rounded-xl bg-muted" />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="h-72 rounded-xl bg-muted" />
        <div className="h-72 rounded-xl bg-muted" />
      </div>
    </div>
  );
}

export function SalesIntelligenceDashboard({
  data,
  range,
  onRangeChange,
  loading,
  error,
  demo,
}: Props) {
  const recommendations = useMemo(() => (data ? salesGrowthRecommendations(data) : []), [data]);
  const heatmapMax = Math.max(...(data?.heatmap.map((entry) => entry.orders) ?? [1]), 1);
  const heatmapHours = Array.from({ length: 13 }, (_, index) => index + 11);
  const productRevenue = data?.products.reduce((sum, product) => sum + product.revenue, 0) ?? 0;
  const quantityMedian = data?.products.length
    ? [...data.products].sort((a, b) => a.quantity - b.quantity)[
        Math.floor(data.products.length / 2)
      ].quantity
    : 0;
  const marginMedian = data?.products.length
    ? [...data.products].sort((a, b) => a.margin_percent - b.margin_percent)[
        Math.floor(data.products.length / 2)
      ].margin_percent
    : 0;

  return (
    <div className="space-y-6 pb-10">
      <PageHeader
        title="Vendas e desempenho"
        description="Entenda o que vende, quando vende, quanto sobra e onde agir para crescer"
        actions={
          data ? (
            <Button variant="outline" onClick={() => downloadCsv(data)}>
              <Download className="mr-2 h-4 w-4" />
              Exportar CSV
            </Button>
          ) : undefined
        }
      />
      <RangeControls range={range} onRangeChange={onRangeChange} />
      {demo && (
        <div className="flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <Sparkles className="h-4 w-4 shrink-0" />
          Cenário demonstrativo completo. Na conta do restaurante, todos os indicadores usam os
          pedidos reais.
        </div>
      )}
      {loading && <SkeletonDashboard />}
      {error && !loading && (
        <Card className="border-red-200 bg-red-50 p-6 text-red-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5" />
            <div>
              <h3 className="font-bold">Não foi possível carregar a análise</h3>
              <p className="mt-1 text-sm">{error}</p>
            </div>
          </div>
        </Card>
      )}
      {!loading && !error && data && data.summary.orders === 0 && (
        <Card className="p-10 text-center">
          <ShoppingBag className="mx-auto h-10 w-10 text-muted-foreground" />
          <h3 className="mt-3 text-lg font-bold">Nenhum pedido neste período</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Amplie as datas para comparar vendas, margem e produtos.
          </p>
        </Card>
      )}
      {!loading && !error && data && data.summary.orders > 0 && (
        <>
          <div className="rounded-2xl bg-gradient-to-r from-zinc-950 via-zinc-900 to-red-950 p-5 text-white sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Badge className="border-white/10 bg-white/10 text-white hover:bg-white/10">
                  RAIO-X DO PERÍODO
                </Badge>
                <h2 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                  {format(parseISO(data.period.from), "dd/MM/yyyy")} a{" "}
                  {format(parseISO(data.period.to), "dd/MM/yyyy")}
                </h2>
                <p className="mt-1 text-sm text-white/60">
                  {data.period.days} {data.period.days === 1 ? "dia analisado" : "dias analisados"}{" "}
                  · comparação com o período anterior equivalente
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-white/50">
                    Margem estimada
                  </p>
                  <strong className="text-xl text-emerald-400">
                    {data.summary.margin_percent.toFixed(1)}%
                  </strong>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-white/50">Recorrência</p>
                  <strong className="text-xl">{data.summary.repeat_rate.toFixed(1)}%</strong>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-white/50">
                    Cancelamentos
                  </p>
                  <strong className="text-xl">{data.summary.cancellation_rate.toFixed(1)}%</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Faturamento"
              value={brl(data.summary.revenue)}
              delta={data.deltas.revenue}
              icon={TrendingUp}
            />
            <MetricCard
              label="Pedidos"
              value={String(data.summary.orders)}
              delta={data.deltas.orders}
              icon={ReceiptText}
              accent="orange"
            />
            <MetricCard
              label="Ticket médio"
              value={brl(data.summary.average_ticket)}
              delta={data.deltas.average_ticket}
              icon={WalletCards}
              accent="zinc"
            />
            <MetricCard
              label="Margem estimada"
              value={brl(data.summary.margin)}
              detail={`CMV estimado ${brl(data.summary.estimated_cost)}`}
              icon={Target}
              accent="emerald"
            />
            <MetricCard
              label="Clientes ativos"
              value={String(data.summary.active_customers)}
              detail={`${data.summary.new_customers} novos · ${data.summary.returning_customers} recorrentes`}
              icon={Users}
              accent="zinc"
            />
            <MetricCard
              label="Descontos"
              value={brl(data.summary.discounts)}
              detail={`${((data.summary.discounts / Math.max(data.summary.gross_revenue, 1)) * 100).toFixed(1)}% do faturamento bruto`}
              icon={Repeat2}
              accent="orange"
            />
            <MetricCard
              label="Tempo de preparo"
              value={
                data.operations.average_prep_minutes == null
                  ? "—"
                  : `${data.operations.average_prep_minutes.toFixed(0)} min`
              }
              detail="Média dos pedidos com etapas registradas"
              icon={Clock3}
              accent="red"
            />
            <MetricCard
              label="Estoque em risco"
              value={String(data.stock.low_stock_items)}
              detail={`${data.stock.tracked_items} itens acompanhados`}
              icon={Boxes}
              accent={data.stock.low_stock_items ? "red" : "emerald"}
            />
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.55fr_.75fr]">
            <Card className="p-4 sm:p-5">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="font-bold">Evolução das vendas</h3>
                  <p className="text-xs text-muted-foreground">Faturamento e pedidos por dia</p>
                </div>
                <div className="mt-2 flex gap-4 text-xs sm:mt-0">
                  <span className="flex items-center gap-1">
                    <i className="h-2 w-2 rounded-full bg-red-500" /> Faturamento
                  </span>
                  <span className="flex items-center gap-1">
                    <i className="h-2 w-2 rounded-full bg-zinc-900" /> Pedidos
                  </span>
                </div>
              </div>
              <div className="mt-4 h-72 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={data.daily} margin={{ left: 0, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
                    <XAxis
                      dataKey="day"
                      tickFormatter={(value) => format(parseISO(value), "dd/MM")}
                      tick={{ fontSize: 11 }}
                      minTickGap={24}
                    />
                    <YAxis
                      yAxisId="money"
                      tickFormatter={(value) => `R$${Math.round(value / 1000)}k`}
                      tick={{ fontSize: 11 }}
                      width={42}
                    />
                    <YAxis
                      yAxisId="orders"
                      orientation="right"
                      tick={{ fontSize: 11 }}
                      width={30}
                    />
                    <RechartsTooltip
                      labelFormatter={(value) => format(parseISO(String(value)), "dd/MM/yyyy")}
                      formatter={(value: number, name: string) =>
                        name === "revenue" ? [brl(value), "Faturamento"] : [value, "Pedidos"]
                      }
                    />
                    <Bar
                      yAxisId="orders"
                      dataKey="orders"
                      fill="#18181b"
                      opacity={0.16}
                      radius={[4, 4, 0, 0]}
                    />
                    <Line
                      yAxisId="money"
                      type="monotone"
                      dataKey="revenue"
                      stroke="#ef4444"
                      strokeWidth={3}
                      dot={false}
                      activeDot={{ r: 5 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="font-bold">Canais de venda</h3>
              <p className="text-xs text-muted-foreground">Onde seus pedidos acontecem</p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.channels}
                      dataKey="revenue"
                      nameKey="key"
                      innerRadius={46}
                      outerRadius={70}
                      paddingAngle={3}
                    >
                      {data.channels.map((entry, index) => (
                        <Cell key={entry.key} fill={pieColors[index % pieColors.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip formatter={(value: number) => brl(value)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-3">
                {data.channels.map((channel, index) => (
                  <div key={channel.key} className="flex items-center gap-3 text-sm">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: pieColors[index % pieColors.length] }}
                    />
                    <span className="flex-1">{channelLabels[channel.key] ?? channel.key}</span>
                    <span className="text-muted-foreground">{channel.orders} pedidos</span>
                    <strong>{brl(channel.revenue)}</strong>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden p-0">
            <div className="flex flex-col gap-2 border-b p-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-lg font-bold">Produtos que movem o negócio</h3>
                <p className="text-sm text-muted-foreground">
                  Venda, participação, custo, margem e risco de estoque no mesmo lugar
                </p>
              </div>
              <Badge variant="secondary">CMV estimado pelo custo cadastrado</Badge>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-sm">
                <thead className="bg-muted/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-5 py-3">Produto</th>
                    <th className="px-3 py-3 text-right">Qtd.</th>
                    <th className="px-3 py-3 text-right">Faturamento</th>
                    <th className="px-3 py-3 text-right">Participação</th>
                    <th className="px-3 py-3 text-right">Custo</th>
                    <th className="px-3 py-3 text-right">Margem</th>
                    <th className="px-5 py-3">Estoque</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.products.map((product, index) => {
                    const lowStock =
                      product.track_stock && product.stock_quantity <= product.low_stock_threshold;
                    const highVolume = product.quantity >= quantityMedian;
                    const highMargin = product.margin_percent >= marginMedian;
                    const label =
                      highVolume && highMargin
                        ? "Estrela"
                        : highVolume
                          ? "Volume alto"
                          : highMargin
                            ? "Oportunidade"
                            : "Baixa saída";
                    return (
                      <tr
                        key={`${product.menu_item_id}-${product.name}`}
                        className="hover:bg-muted/30"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <span
                              className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-black ${index < 3 ? "bg-red-50 text-red-600" : "bg-muted text-muted-foreground"}`}
                            >
                              {index + 1}
                            </span>
                            <div>
                              <div className="font-semibold">{product.name}</div>
                              <Badge
                                variant={label === "Estrela" ? "default" : "secondary"}
                                className="mt-1 text-[10px]"
                              >
                                {label}
                              </Badge>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4 text-right font-semibold">{product.quantity}</td>
                        <td className="px-3 py-4 text-right">
                          <strong>{brl(product.revenue)}</strong>
                        </td>
                        <td className="px-3 py-4 text-right">
                          {((product.revenue / Math.max(productRevenue, 1)) * 100).toFixed(1)}%
                        </td>
                        <td className="px-3 py-4 text-right text-muted-foreground">
                          {brl(product.estimated_cost)}
                        </td>
                        <td className="px-3 py-4 text-right">
                          <strong className="text-emerald-700">{brl(product.margin)}</strong>
                          <div className="text-xs text-muted-foreground">
                            {product.margin_percent.toFixed(1)}%
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          {product.track_stock ? (
                            <div className={lowStock ? "text-red-600" : ""}>
                              <strong>{product.stock_quantity}</strong> un.
                              {product.stock_coverage_days != null && (
                                <div className="text-xs">~{product.stock_coverage_days} dias</div>
                              )}
                              {lowStock && (
                                <Badge variant="destructive" className="mt-1 text-[10px]">
                                  Repor
                                </Badge>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Não controlado</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h3 className="text-lg font-bold">Mapa de demanda</h3>
                <p className="text-sm text-muted-foreground">
                  Dias e horários com mais pedidos — quanto mais escuro, maior a procura
                </p>
              </div>
              <Badge variant="outline">{data.period.days} dias</Badge>
            </div>
            <div className="mt-5 overflow-x-auto pb-2">
              <div className="min-w-[760px]">
                <div className="grid grid-cols-[46px_repeat(13,minmax(44px,1fr))] gap-1">
                  <span />
                  {heatmapHours.map((hour) => (
                    <span
                      key={hour}
                      className="pb-1 text-center text-[10px] font-semibold text-muted-foreground"
                    >
                      {hour}h
                    </span>
                  ))}
                  {Array.from({ length: 7 }, (_, weekday) => weekday + 1).flatMap((weekday) => [
                    <span
                      key={`day-${weekday}`}
                      className="flex items-center text-xs font-semibold"
                    >
                      {weekdayLabels[weekday]}
                    </span>,
                    ...heatmapHours.map((hour) => {
                      const cell = data.heatmap.find(
                        (entry) => entry.weekday === weekday && entry.hour === hour,
                      );
                      const orders = cell?.orders ?? 0;
                      const intensity = orders / heatmapMax;
                      return (
                        <div
                          key={`${weekday}-${hour}`}
                          title={`${weekdayLabels[weekday]} ${hour}h: ${orders} pedidos`}
                          className="grid h-9 place-items-center rounded-md text-[10px] font-bold transition hover:scale-105"
                          style={{
                            backgroundColor: orders
                              ? `rgba(239, 68, 68, ${0.12 + intensity * 0.82})`
                              : "#f4f4f5",
                            color: intensity > 0.56 ? "white" : "#52525b",
                          }}
                        >
                          {orders || "–"}
                        </div>
                      );
                    }),
                  ])}
                </div>
              </div>
            </div>
          </Card>

          <div className="grid gap-5 xl:grid-cols-3">
            <Card className="p-5 xl:col-span-2">
              <h3 className="font-bold">Clientes que mais compram</h3>
              <p className="text-xs text-muted-foreground">Base para fidelização e campanhas VIP</p>
              <div className="mt-4 divide-y">
                {data.top_customers.map((customer, index) => (
                  <div key={`${customer.phone}-${index}`} className="flex items-center gap-3 py-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-zinc-100 text-xs font-black">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{customer.name}</p>
                      <p className="text-xs text-muted-foreground">{customer.phone}</p>
                    </div>
                    <div className="text-right">
                      <strong>{brl(customer.revenue)}</strong>
                      <p className="text-xs text-muted-foreground">{customer.orders} pedidos</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="font-bold">Formas de pagamento</h3>
              <p className="text-xs text-muted-foreground">Mix financeiro do período</p>
              <div className="mt-5 space-y-4">
                {data.payments.map((payment) => {
                  const share = (payment.revenue / Math.max(data.summary.revenue, 1)) * 100;
                  return (
                    <div key={payment.key}>
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                        <span>{orderPaymentLabel(payment.key)}</span>
                        <strong>{share.toFixed(1)}%</strong>
                      </div>
                      <Progress value={share} />
                      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                        <span>{payment.orders} pedidos</span>
                        <span>{brl(payment.revenue)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.35fr_.65fr]">
            <Card className="border-0 bg-zinc-950 p-5 text-white sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-red-500">
                  <Lightbulb className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-lg font-bold">Plano de ação para crescer</h3>
                  <p className="text-sm text-white/55">
                    Decisões sugeridas a partir dos números deste período
                  </p>
                </div>
              </div>
              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {recommendations.map((item) => (
                  <div
                    key={item.title}
                    className="rounded-xl border border-white/10 bg-white/[.05] p-4"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-1 h-2 w-2 shrink-0 rounded-full ${item.tone === "danger" ? "bg-red-400" : item.tone === "warning" ? "bg-amber-400" : item.tone === "success" ? "bg-emerald-400" : "bg-sky-400"}`}
                      />
                      <div>
                        <h4 className="font-semibold">{item.title}</h4>
                        <p className="mt-1 text-xs leading-5 text-white/60">{item.description}</p>
                        <p className="mt-2 text-xs font-semibold text-white">→ {item.action}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="font-bold">Saúde da operação</h3>
              <div className="mt-5 space-y-5">
                {[
                  {
                    icon: PackageCheck,
                    label: "Pedidos no prazo",
                    value: data.operations.delivered_orders
                      ? (data.operations.on_time_orders / data.operations.delivered_orders) * 100
                      : 0,
                    hint: `${data.operations.on_time_orders} de ${data.operations.delivered_orders}`,
                  },
                  {
                    icon: Repeat2,
                    label: "Clientes recorrentes",
                    value: data.summary.repeat_rate,
                    hint: `${data.summary.returning_customers} clientes`,
                  },
                  {
                    icon: Boxes,
                    label: "Itens com estoque saudável",
                    value: data.stock.tracked_items
                      ? ((data.stock.tracked_items - data.stock.low_stock_items) /
                          data.stock.tracked_items) *
                        100
                      : 0,
                    hint: `${data.stock.low_stock_items} em alerta`,
                  },
                ].map(({ icon: Icon, label, value, hint }) => (
                  <div key={label}>
                    <div className="mb-2 flex items-center gap-2 text-sm">
                      <Icon className="h-4 w-4 text-red-500" />
                      <span className="flex-1">{label}</span>
                      <strong>{value.toFixed(0)}%</strong>
                    </div>
                    <Progress value={value} />
                    <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
                  </div>
                ))}
              </div>
              <div className="mt-5 rounded-xl bg-muted p-4">
                <p className="text-xs text-muted-foreground">Valor estimado em estoque</p>
                <strong className="mt-1 block text-xl">{brl(data.stock.inventory_value)}</strong>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
