/* eslint-disable @typescript-eslint/no-explicit-any -- V2.3 tables are typed after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  Calculator,
  LockKeyhole,
  Plus,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/format";
import { orderPaymentLabel } from "@/lib/order-status";

export const Route = createFileRoute("/app/caixa")({ component: CashPage });

type CashSession = {
  id: string;
  status: "open" | "closed";
  opening_amount: number;
  expected_amount: number | null;
  counted_amount: number | null;
  discrepancy: number | null;
  opened_at: string;
  closed_at: string | null;
};

type CashMovement = {
  id: string;
  movement_type: string;
  direction: "in" | "out";
  amount: number;
  description: string;
  payment_method: string | null;
  created_at: string;
};

function CashPage() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const [openDialog, setOpenDialog] = useState<"open" | "movement" | "close" | null>(null);
  const [openingAmount, setOpeningAmount] = useState("0");
  const [openingNotes, setOpeningNotes] = useState("");
  const [countedAmount, setCountedAmount] = useState("");
  const [closingNotes, setClosingNotes] = useState("");
  const [movement, setMovement] = useState({
    direction: "in" as "in" | "out",
    type: "supply",
    amount: "",
    description: "",
    paymentMethod: "cash",
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ["cash-sessions", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("cash_session")
        .select(
          "id,status,opening_amount,expected_amount,counted_amount,discrepancy,opened_at,closed_at",
        )
        .eq("company_id", companyId)
        .order("opened_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as CashSession[];
    },
  });
  const current = sessions.find((session) => session.status === "open") ?? null;

  const { data: movements = [] } = useQuery({
    queryKey: ["cash-movements", current?.id],
    enabled: !!current?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("cash_movement")
        .select("id,movement_type,direction,amount,description,payment_method,created_at")
        .eq("cash_session_id", current!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CashMovement[];
    },
  });

  const totals = useMemo(() => {
    const inflow = movements
      .filter((item) => item.direction === "in")
      .reduce((sum, item) => sum + Number(item.amount), 0);
    const outflow = movements
      .filter((item) => item.direction === "out")
      .reduce((sum, item) => sum + Number(item.amount), 0);
    const expected = Number(current?.opening_amount ?? 0) + inflow - outflow;
    return { inflow, outflow, expected };
  }, [current, movements]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["cash-sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["cash-movements"] });
  };

  const openCash = useMutation({
    mutationFn: async () => {
      const amount = Number(openingAmount);
      if (!Number.isFinite(amount) || amount < 0)
        throw new Error("Informe um saldo inicial válido.");
      const { error } = await (supabase as any).rpc("open_cash_session_v1", {
        _opening_amount: amount,
        _notes: openingNotes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setOpenDialog(null);
      refresh();
      toast.success("Caixa aberto.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const addMovement = useMutation({
    mutationFn: async () => {
      if (!current) throw new Error("Abra o caixa antes de registrar movimentações.");
      const amount = Number(movement.amount);
      if (!Number.isFinite(amount) || amount <= 0)
        throw new Error("Informe um valor maior que zero.");
      if (movement.description.trim().length < 2) throw new Error("Informe a descrição.");
      const { error } = await (supabase as any).rpc("register_cash_movement_v1", {
        _cash_session_id: current.id,
        _movement_type: movement.type,
        _direction: movement.direction,
        _amount: amount,
        _description: movement.description.trim(),
        _payment_method: movement.paymentMethod || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setOpenDialog(null);
      setMovement({
        direction: "in",
        type: "supply",
        amount: "",
        description: "",
        paymentMethod: "cash",
      });
      refresh();
      toast.success("Movimentação registrada.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const closeCash = useMutation({
    mutationFn: async () => {
      if (!current) throw new Error("Não existe caixa aberto.");
      const amount = Number(countedAmount);
      if (!Number.isFinite(amount) || amount < 0) throw new Error("Informe o valor contado.");
      const { error } = await (supabase as any).rpc("close_cash_session_v1", {
        _cash_session_id: current.id,
        _counted_amount: amount,
        _notes: closingNotes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setOpenDialog(null);
      setCountedAmount("");
      refresh();
      toast.success("Caixa fechado e conciliado.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caixa diário"
        description="Abertura, sangrias, suprimentos e conferência por turno"
        actions={
          current ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpenDialog("movement")}>
                <Plus className="mr-1 h-4 w-4" />
                Movimentar
              </Button>
              <Button
                onClick={() => {
                  setCountedAmount(String(totals.expected.toFixed(2)));
                  setOpenDialog("close");
                }}
              >
                <LockKeyhole className="mr-1 h-4 w-4" />
                Fechar caixa
              </Button>
            </div>
          ) : (
            <Button onClick={() => setOpenDialog("open")}>
              <Wallet className="mr-1 h-4 w-4" />
              Abrir caixa
            </Button>
          )
        }
      />

      <Card
        className={`overflow-hidden border-0 p-6 text-white ${current ? "bg-gradient-to-br from-zinc-950 to-zinc-800" : "bg-gradient-to-br from-slate-700 to-slate-900"}`}
      >
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <Badge className={current ? "bg-emerald-500 text-white" : "bg-white/15 text-white"}>
              {current ? "CAIXA ABERTO" : "CAIXA FECHADO"}
            </Badge>
            <h2 className="mt-3 text-2xl font-bold">
              {current
                ? `Turno iniciado às ${format(new Date(current.opened_at), "HH:mm")}`
                : "Abra o caixa para iniciar o turno"}
            </h2>
            <p className="mt-1 text-sm text-white/65">
              {current
                ? format(new Date(current.opened_at), "EEEE, dd 'de' MMMM", { locale: ptBR })
                : "O histórico dos fechamentos permanece disponível abaixo."}
            </p>
          </div>
          {current && (
            <div className="text-left md:text-right">
              <div className="text-xs uppercase tracking-widest text-white/60">Saldo esperado</div>
              <div className="text-4xl font-black">{brl(totals.expected)}</div>
            </div>
          )}
        </div>
      </Card>

      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Fundo inicial" value={brl(Number(current?.opening_amount ?? 0))} />
        <KpiCard label="Entradas do turno" value={brl(totals.inflow)} />
        <KpiCard label="Saídas do turno" value={brl(totals.outflow)} />
        <KpiCard label="Movimentações" value={movements.length} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card className="overflow-hidden p-0">
          <div className="border-b p-4">
            <h3 className="font-semibold">Movimentos do caixa atual</h3>
          </div>
          <div className="divide-y">
            {movements.map((item) => (
              <div key={item.id} className="flex items-center gap-3 p-4">
                <span
                  className={`grid h-10 w-10 place-items-center rounded-full ${item.direction === "in" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}
                >
                  {item.direction === "in" ? (
                    <ArrowUpCircle className="h-5 w-5" />
                  ) : (
                    <ArrowDownCircle className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{item.description}</div>
                  <div className="text-xs text-muted-foreground">
                    {format(new Date(item.created_at), "HH:mm")} ·{" "}
                    {orderPaymentLabel(item.payment_method)}
                  </div>
                </div>
                <div
                  className={`font-bold ${item.direction === "in" ? "text-emerald-600" : "text-red-600"}`}
                >
                  {item.direction === "in" ? "+" : "−"} {brl(Number(item.amount))}
                </div>
              </div>
            ))}
            {!movements.length && (
              <div className="p-10 text-center text-sm text-muted-foreground">
                {current
                  ? "Nenhuma movimentação manual neste turno."
                  : "Abra um caixa para registrar entradas e saídas."}
              </div>
            )}
          </div>
        </Card>

        <Card className="overflow-hidden p-0">
          <div className="border-b p-4">
            <h3 className="font-semibold">Últimos fechamentos</h3>
          </div>
          <div className="divide-y">
            {sessions
              .filter((session) => session.status === "closed")
              .slice(0, 8)
              .map((session) => (
                <div key={session.id} className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">
                      {format(new Date(session.opened_at), "dd/MM/yy")}
                    </span>
                    <span className="font-semibold">{brl(Number(session.counted_amount))}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {format(new Date(session.opened_at), "HH:mm")}–
                      {session.closed_at ? format(new Date(session.closed_at), "HH:mm") : "—"}
                    </span>
                    <span
                      className={
                        Number(session.discrepancy) === 0 ? "text-emerald-600" : "text-amber-700"
                      }
                    >
                      Diferença {brl(Number(session.discrepancy))}
                    </span>
                  </div>
                </div>
              ))}
            {!sessions.some((session) => session.status === "closed") && (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Nenhum fechamento ainda.
              </div>
            )}
          </div>
        </Card>
      </div>

      <Dialog open={openDialog === "open"} onOpenChange={(open) => !open && setOpenDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Abrir caixa</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Fundo de troco</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={openingAmount}
                onChange={(event) => setOpeningAmount(event.target.value)}
              />
            </div>
            <div>
              <Label>Observação do turno</Label>
              <Textarea
                value={openingNotes}
                onChange={(event) => setOpeningNotes(event.target.value)}
                placeholder="Ex.: abertura do turno da noite"
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => openCash.mutate()} disabled={openCash.isPending}>
              Abrir caixa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={openDialog === "movement"}
        onOpenChange={(open) => !open && setOpenDialog(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova movimentação</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Movimento</Label>
                <Select
                  value={movement.direction}
                  onValueChange={(value: "in" | "out") =>
                    setMovement({
                      ...movement,
                      direction: value,
                      type: value === "in" ? "supply" : "withdrawal",
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="in">Entrada / suprimento</SelectItem>
                    <SelectItem value="out">Saída / sangria</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Valor</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={movement.amount}
                  onChange={(event) => setMovement({ ...movement, amount: event.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Descrição</Label>
              <Input
                value={movement.description}
                onChange={(event) => setMovement({ ...movement, description: event.target.value })}
                placeholder="Motivo da entrada ou saída"
              />
            </div>
            <div>
              <Label>Meio</Label>
              <Select
                value={movement.paymentMethod}
                onValueChange={(value) => setMovement({ ...movement, paymentMethod: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Dinheiro</SelectItem>
                  <SelectItem value="pix">Pix</SelectItem>
                  <SelectItem value="card">Cartão</SelectItem>
                  <SelectItem value="other">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => addMovement.mutate()} disabled={addMovement.isPending}>
              Registrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={openDialog === "close"} onOpenChange={(open) => !open && setOpenDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conferir e fechar caixa</DialogTitle>
          </DialogHeader>
          <Card className="bg-muted/40 p-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Calculator className="h-4 w-4" />
              Saldo esperado
            </div>
            <div className="mt-1 text-2xl font-bold">{brl(totals.expected)}</div>
          </Card>
          <div className="space-y-3">
            <div>
              <Label>Valor contado no caixa</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={countedAmount}
                onChange={(event) => setCountedAmount(event.target.value)}
              />
            </div>
            <div>
              <Label>Observações do fechamento</Label>
              <Textarea
                value={closingNotes}
                onChange={(event) => setClosingNotes(event.target.value)}
              />
            </div>
            {Number.isFinite(Number(countedAmount)) && countedAmount !== "" && (
              <div
                className={`rounded-lg p-3 text-sm ${Number(countedAmount) - totals.expected === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}
              >
                Diferença: <strong>{brl(Number(countedAmount) - totals.expected)}</strong>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button onClick={() => closeCash.mutate()} disabled={closeCash.isPending}>
              Confirmar fechamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
