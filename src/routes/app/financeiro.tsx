/* eslint-disable @typescript-eslint/no-explicit-any -- V2.3 fields are typed after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";
import { brl } from "@/lib/format";
import { Plus, TrendingDown, TrendingUp } from "lucide-react";
import { subMonths, format, startOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/app/financeiro")({ component: Page });

const CATEGORIAS_ENTRADA = ["Vendas", "Outras receitas"];
const CATEGORIAS_SAIDA = [
  "Ingredientes",
  "Embalagens",
  "Energia",
  "Aluguel",
  "Pessoal",
  "Marketing",
  "Manutenção",
  "Impostos",
];

type Entry = {
  id: string;
  date: string;
  description: string | null;
  type: string;
  category: string | null;
  amount: number;
  status: string;
  due_date: string | null;
  paid_at: string | null;
  payment_method: string | null;
  notes: string | null;
  reference_order_id: string | null;
};

function Page() {
  const { companyId } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    type: "entrada",
    category: "Vendas",
    description: "",
    amount: "",
    date: format(new Date(), "yyyy-MM-dd"),
    dueDate: format(new Date(), "yyyy-MM-dd"),
    status: "confirmado",
    paymentMethod: "pix",
    notes: "",
  });

  const { data: entries = [] } = useQuery({
    queryKey: ["fin", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("financial_entry")
        .select("*")
        .eq("company_id", companyId!)
        .order("date", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
  });

  const stats = useMemo(() => {
    const confirmed = entries.filter((entry) => entry.status === "confirmado");
    const ent = confirmed
      .filter((e) => e.type === "entrada")
      .reduce((s, e) => s + Number(e.amount), 0);
    const sai = confirmed
      .filter((e) => e.type === "saida")
      .reduce((s, e) => s + Number(e.amount), 0);
    const pending = entries.filter((entry) => entry.status === "pendente");
    const pendingTotal = pending.reduce((sum, entry) => sum + Number(entry.amount), 0);
    const today = format(new Date(), "yyyy-MM-dd");
    const overdue = pending.filter((entry) => entry.due_date && entry.due_date < today).length;
    const monthly = Array.from({ length: 6 }).map((_, i) => {
      const m = startOfMonth(subMonths(new Date(), 5 - i));
      const key = format(m, "yyyy-MM");
      const ents = entries.filter((e) => e.date.startsWith(key));
      const entradas = ents
        .filter((e) => e.type === "entrada")
        .reduce((s, e) => s + Number(e.amount), 0);
      const saidas = ents
        .filter((e) => e.type === "saida")
        .reduce((s, e) => s + Number(e.amount), 0);
      return {
        label: format(m, "MMM", { locale: ptBR }),
        entradas,
        saidas,
        lucro: entradas - saidas,
      };
    });
    return {
      ent,
      sai,
      saldo: ent - sai,
      margem: ent > 0 ? ((ent - sai) / ent) * 100 : 0,
      pendingTotal,
      overdue,
      monthly,
    };
  }, [entries]);

  const create = useMutation({
    mutationFn: async () => {
      const amount = Number(form.amount);
      if (!Number.isFinite(amount) || amount <= 0)
        throw new Error("Informe um valor maior que zero.");
      if (form.description.trim().length < 2) throw new Error("Informe a descrição do lançamento.");
      const { error } = await (supabase as any).from("financial_entry").insert({
        company_id: companyId!,
        type: form.type,
        category: form.category,
        description: form.description.trim(),
        amount,
        date: form.date,
        due_date: form.dueDate || null,
        status: form.status,
        paid_at: form.status === "confirmado" ? new Date().toISOString() : null,
        payment_method: form.paymentMethod || null,
        notes: form.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["fin"] });
      setOpen(false);
      setForm({ ...form, description: "", amount: "", notes: "" });
      toast.success("Lançamento adicionado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const markPaid = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("financial_entry")
        .update({ status: "confirmado", paid_at: new Date().toISOString() })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["fin"] });
      toast.success("Lançamento marcado como pago.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const ent = entries.filter((e) => e.type === "entrada");
  const sai = entries.filter((e) => e.type === "saida");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Financeiro"
        description="Fluxo de caixa, contas a pagar e receber e resultado"
        actions={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-1" />
                Novo lançamento
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Novo lançamento</DialogTitle>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <Select
                  value={form.type}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      type: v,
                      category: v === "entrada" ? "Vendas" : "Ingredientes",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="entrada">Entrada</SelectItem>
                    <SelectItem value="saida">Saída</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm({ ...form, category: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(form.type === "entrada" ? CATEGORIAS_ENTRADA : CATEGORIAS_SAIDA).map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  className="col-span-2"
                  placeholder="Descrição"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Valor"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                />
                <Select
                  value={form.status}
                  onValueChange={(value) => setForm({ ...form, status: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="confirmado">Já pago / recebido</SelectItem>
                    <SelectItem value="pendente">Pendente</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={form.paymentMethod}
                  onValueChange={(value) => setForm({ ...form, paymentMethod: value })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pix">Pix</SelectItem>
                    <SelectItem value="cash">Dinheiro</SelectItem>
                    <SelectItem value="card">Cartão</SelectItem>
                    <SelectItem value="bank">Banco</SelectItem>
                    <SelectItem value="other">Outro</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
                <div>
                  <div className="mb-1 text-xs text-muted-foreground">Vencimento</div>
                  <Input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  />
                </div>
                <Textarea
                  className="col-span-2"
                  placeholder="Observações, nota fiscal, fornecedor…"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
              <DialogFooter>
                <Button onClick={() => create.mutate()} disabled={!form.amount}>
                  Salvar
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        }
      />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-6">
        <KpiCard label="Entradas" value={brl(stats.ent)} />
        <KpiCard label="Saídas" value={brl(stats.sai)} />
        <KpiCard label="Saldo" value={brl(stats.saldo)} />
        <KpiCard label="Margem" value={`${stats.margem.toFixed(1)}%`} />
        <KpiCard
          label="Pendentes"
          value={brl(stats.pendingTotal)}
          hint={`${stats.overdue} vencidos`}
        />
        <KpiCard label="Lançamentos" value={entries.length} />
      </div>

      <Card className="border-emerald-500/25 bg-emerald-500/5 p-4 text-sm">
        <strong className="text-emerald-800">Vendas sem retrabalho.</strong> Pedidos concluídos
        entram automaticamente como receita. Use “Novo lançamento” para contas, despesas e outras
        receitas que não vieram dos pedidos.
      </Card>

      <Card className="p-5">
        <h3 className="font-semibold mb-3">Últimos 6 meses</h3>
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={stats.monthly}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" />
              <YAxis />
              <Tooltip formatter={(v: number) => brl(v)} />
              <Legend />
              <Bar dataKey="entradas" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="saidas" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="lucro" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Tabs defaultValue="todos">
        <TabsList>
          <TabsTrigger value="todos">Todos</TabsTrigger>
          <TabsTrigger value="entradas">Entradas</TabsTrigger>
          <TabsTrigger value="saidas">Saídas</TabsTrigger>
        </TabsList>
        {[
          { key: "todos", list: entries },
          { key: "entradas", list: ent },
          { key: "saidas", list: sai },
        ].map(({ key, list }) => (
          <TabsContent key={key} value={key}>
            <Card className="p-0 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-3">Data</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Categoria</th>
                    <th className="p-3">Descrição</th>
                    <th className="p-3">Situação</th>
                    <th className="p-3 text-right">Valor</th>
                    <th className="p-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((e) => (
                    <tr key={e.id} className="border-t">
                      <td className="p-3 text-muted-foreground">
                        {format(new Date(`${e.date}T12:00:00`), "dd/MM/yyyy")}
                      </td>
                      <td className="p-3">
                        <Badge
                          variant="outline"
                          className={
                            e.type === "entrada"
                              ? "bg-emerald-500/15 text-emerald-700 border-emerald-500/30"
                              : "bg-red-500/15 text-red-700 border-red-500/30"
                          }
                        >
                          {e.type === "entrada" ? (
                            <TrendingUp className="h-3 w-3 mr-1" />
                          ) : (
                            <TrendingDown className="h-3 w-3 mr-1" />
                          )}
                          {e.type === "entrada" ? "Entrada" : "Saída"}
                        </Badge>
                      </td>
                      <td className="p-3">{e.category}</td>
                      <td className="p-3">{e.description}</td>
                      <td className="p-3">
                        <Badge
                          variant={
                            e.status === "confirmado"
                              ? "default"
                              : e.due_date && e.due_date < format(new Date(), "yyyy-MM-dd")
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {e.status === "confirmado"
                            ? "Pago"
                            : e.due_date && e.due_date < format(new Date(), "yyyy-MM-dd")
                              ? "Vencido"
                              : "Pendente"}
                        </Badge>
                        {e.due_date && (
                          <div className="mt-1 text-[11px] text-muted-foreground">
                            Vence {format(new Date(`${e.due_date}T12:00:00`), "dd/MM")}
                          </div>
                        )}
                      </td>
                      <td
                        className={`p-3 text-right font-semibold ${e.type === "entrada" ? "text-emerald-700" : "text-red-700"}`}
                      >
                        {e.type === "saida" ? "-" : "+"}
                        {brl(e.amount)}
                      </td>
                      <td className="p-3 text-right">
                        {e.status !== "confirmado" && (
                          <Button size="sm" variant="outline" onClick={() => markPaid.mutate(e.id)}>
                            Dar baixa
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {list.length === 0 && (
                    <tr>
                      <td className="p-8 text-center text-muted-foreground" colSpan={7}>
                        Sem lançamentos.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
