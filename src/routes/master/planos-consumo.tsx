/* eslint-disable @typescript-eslint/no-explicit-any -- Aggregated billing rows are typed after cloud schema sync. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { AlertTriangle, CalendarDays, Gauge, Pencil, ReceiptText, ShoppingBag } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { brl } from "@/lib/format";
import { getMasterOrderUsage, updateMasterOrderPlan } from "@/lib/master.functions";

export const Route = createFileRoute("/master/planos-consumo")({ component: OrderPlansPage });

const planLabels: Record<string, string> = {
  starter: "Até 150 pedidos",
  pro: "Até 250 pedidos",
  enterprise: "Faixa personalizada",
};

function UsageBadge({ status }: { status: string }) {
  if (status === "unlimited") return <Badge className="bg-violet-600">Ilimitado</Badge>;
  if (status === "over") return <Badge variant="destructive">Excedido</Badge>;
  if (status === "attention") return <Badge className="bg-amber-500 text-amber-950">Atenção</Badge>;
  return <Badge className="bg-emerald-600">Dentro da faixa</Badge>;
}

function OrderPlansPage() {
  const queryClient = useQueryClient();
  const getUsage = useServerFn(getMasterOrderUsage);
  const updatePlan = useServerFn(updateMasterOrderPlan);
  const [selected, setSelected] = useState<any | null>(null);
  const [form, setForm] = useState({
    plan: "starter",
    monthlyValue: "99.99",
    billingCycle: "monthly",
    monthlyOrderLimit: "150",
    ordersUnlimited: false,
    billingDay: "1",
    overageAllowed: true,
    notes: "",
  });

  const query = useQuery({ queryKey: ["master-order-usage"], queryFn: () => getUsage() });
  const rows = query.data?.rows ?? [];
  const stats = query.data?.stats;
  const mutation = useMutation({
    mutationFn: () =>
      updatePlan({
        data: {
          companyId: selected.id,
          plan: form.plan as "starter" | "pro" | "enterprise",
          monthlyValue: Number(form.monthlyValue),
          billingCycle: form.billingCycle as "monthly" | "annual",
          monthlyOrderLimit: Number(form.monthlyOrderLimit),
          ordersUnlimited: form.ordersUnlimited,
          billingDay: Number(form.billingDay),
          overageAllowed: form.overageAllowed,
          notes: form.notes,
        },
      }),
    onSuccess: async () => {
      toast.success("Plano e faixa de pedidos atualizados.");
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ["master-order-usage"] });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o plano."),
  });

  function edit(row: any) {
    setSelected(row);
    setForm({
      plan: row.plano || "starter",
      monthlyValue: String(Number(row.valor_mensal ?? 0)),
      billingCycle: row.billing_cycle || "monthly",
      monthlyOrderLimit: String(Number(row.monthly_order_limit || 150)),
      ordersUnlimited: row.orders_unlimited === true,
      billingDay: String(Number(row.billing_day || 1)),
      overageAllowed: row.overage_allowed !== false,
      notes: row.plan_notes || "",
    });
  }

  return (
    <div className="space-y-6">
      <header className="border-b border-zinc-200 pb-6">
        <p className="text-xs font-black uppercase tracking-[.16em] text-red-600">Planos SaaS</p>
        <h1 className="mt-2 text-3xl font-black tracking-[-.045em] sm:text-4xl">
          Pedidos e consumo
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-zinc-600">
          Controle cada assinatura pela quantidade real de pedidos do mês — sem créditos. Pedidos
          cancelados não entram no consumo.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          [ShoppingBag, "Pedidos no mês", stats?.orders ?? 0],
          [ReceiptText, "MRR contratado", brl(stats?.mrr ?? 0)],
          [Gauge, "Próximos do limite", stats?.attention ?? 0],
          [AlertTriangle, "Acima da faixa", stats?.over ?? 0],
        ].map(([Icon, label, value]: any) => (
          <Card key={label} className="border-zinc-200 bg-white p-4 shadow-sm">
            <Icon className="h-4 w-4 text-zinc-400" />
            <p className="mt-3 text-2xl font-black tracking-tight">{value}</p>
            <p className="mt-1 text-[10px] font-black uppercase tracking-wider text-zinc-500">
              {label}
            </p>
          </Card>
        ))}
      </section>

      {query.isError && (
        <Card className="border-red-200 bg-red-50 p-5 text-sm font-medium text-red-800">
          Não foi possível calcular o consumo. {query.error.message}
        </Card>
      )}

      <Card className="hidden overflow-hidden border-zinc-200 bg-white p-0 shadow-sm md:block">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1020px] text-left text-sm">
            <thead className="bg-zinc-50 text-[10px] font-black uppercase tracking-[.12em] text-zinc-500">
              <tr>
                <th className="px-5 py-4">Restaurante</th>
                <th className="px-4 py-4">Contrato</th>
                <th className="px-4 py-4">Consumo no mês</th>
                <th className="px-4 py-4 text-right">Projeção</th>
                <th className="px-4 py-4 text-right">Mês anterior</th>
                <th className="px-4 py-4">Situação</th>
                <th className="px-5 py-4 text-right">Controle</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row: any) => {
                const limit = Number(row.monthly_order_limit || 150);
                return (
                  <tr key={row.id} className="border-t border-zinc-100 hover:bg-zinc-50/70">
                    <td className="px-5 py-4">
                      <p className="font-bold">{row.name}</p>
                      <p className="mt-1 text-xs text-zinc-500">/{row.slug}</p>
                    </td>
                    <td className="px-4 py-4">
                      <p className="font-semibold">{planLabels[row.plano] || row.plano}</p>
                      <p className="mt-1 text-xs text-zinc-500">
                        {brl(Number(row.valor_mensal ?? 0))} ·{" "}
                        {row.billing_cycle === "annual" ? "anual" : "mensal"}
                      </p>
                    </td>
                    <td className="w-[250px] px-4 py-4">
                      <div className="flex items-center justify-between text-xs">
                        <strong>{row.ordersMonth} pedidos</strong>
                        <span className="text-zinc-500">
                          {row.orders_unlimited ? "ilimitado" : `de ${limit}`}
                        </span>
                      </div>
                      <Progress
                        value={row.orders_unlimited ? 0 : Math.min(100, row.usagePercent)}
                        className="mt-2 h-2"
                      />
                    </td>
                    <td className="px-4 py-4 text-right font-bold">{row.projectedOrders}</td>
                    <td className="px-4 py-4 text-right text-zinc-600">
                      {row.ordersPreviousMonth}
                    </td>
                    <td className="px-4 py-4">
                      <UsageBadge status={row.usageStatus} />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <Button variant="outline" size="sm" onClick={() => edit(row)}>
                        <Pencil className="mr-2 h-3.5 w-3.5" /> Ajustar
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-3 md:hidden">
        {rows.map((row: any) => (
          <Card key={row.id} className="border-zinc-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-black">{row.name}</p>
                <p className="mt-1 text-xs text-zinc-500">{planLabels[row.plano]}</p>
              </div>
              <UsageBadge status={row.usageStatus} />
            </div>
            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-2xl font-black">{row.ordersMonth}</p>
                <p className="text-xs text-zinc-500">
                  {row.orders_unlimited
                    ? "pedidos · ilimitado"
                    : `de ${row.monthly_order_limit} pedidos`}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => edit(row)}>
                Ajustar
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="text-2xl font-black">Plano de {selected.name}</DialogTitle>
                <DialogDescription>
                  {selected.ordersMonth} pedidos usados neste mês. Ajustes valem imediatamente no
                  painel, sem apagar pedidos ou bloquear a operação atual.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-2 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Faixa comercial</Label>
                  <select
                    value={form.plan}
                    onChange={(event) => setForm({ ...form, plan: event.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="starter">Até 150 pedidos</option>
                    <option value="pro">Até 250 pedidos</option>
                    <option value="enterprise">Faixa personalizada</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Valor contratado (R$)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.monthlyValue}
                    onChange={(event) => setForm({ ...form, monthlyValue: event.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Ciclo</Label>
                  <select
                    value={form.billingCycle}
                    onChange={(event) => setForm({ ...form, billingCycle: event.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="monthly">Mensal</option>
                    <option value="annual">Anual</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label>Dia de cobrança</Label>
                  <Input
                    type="number"
                    min="1"
                    max="28"
                    value={form.billingDay}
                    onChange={(event) => setForm({ ...form, billingDay: event.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Pedidos incluídos por mês</Label>
                  <Input
                    type="number"
                    min="1"
                    disabled={form.ordersUnlimited}
                    value={form.monthlyOrderLimit}
                    onChange={(event) =>
                      setForm({ ...form, monthlyOrderLimit: event.target.value })
                    }
                  />
                </div>
                <div className="space-y-3 rounded-xl border p-3">
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="orders-unlimited">Pedidos ilimitados</Label>
                    <Switch
                      id="orders-unlimited"
                      checked={form.ordersUnlimited}
                      onCheckedChange={(value) => setForm({ ...form, ordersUnlimited: value })}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <Label htmlFor="overage">Permitir excedente</Label>
                    <Switch
                      id="overage"
                      checked={form.overageAllowed}
                      onCheckedChange={(value) => setForm({ ...form, overageAllowed: value })}
                    />
                  </div>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label>Observação interna do contrato</Label>
                  <Textarea
                    rows={3}
                    maxLength={1000}
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                    placeholder="Negociação, condição especial ou próxima revisão"
                  />
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                <CalendarDays className="mr-1.5 inline h-4 w-4" /> O consumo reinicia no primeiro
                dia do mês. “Permitir excedente” registra e sinaliza o excesso sem interromper
                pedidos.
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelected(null)}>
                  Cancelar
                </Button>
                <Button
                  className="bg-zinc-950 text-white hover:bg-zinc-800"
                  disabled={mutation.isPending}
                  onClick={() => mutation.mutate()}
                >
                  {mutation.isPending ? "Salvando…" : "Salvar plano"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
