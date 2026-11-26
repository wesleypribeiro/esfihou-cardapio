/* eslint-disable @typescript-eslint/no-explicit-any -- V2.3 fields are typed after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { brl } from "@/lib/format";
import {
  formatBrazilPhone,
  isValidBrazilPhone,
  isValidEmail,
  normalizeBrazilPhone,
  normalizeEmail,
} from "@/lib/input-format";
import { Search, Crown, Phone, MapPin, History, Pencil, Plus, WalletCards } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";

export const Route = createFileRoute("/app/clientes")({ component: Page });

type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  total_orders: number;
  total_spent: number;
  status: string;
  last_order_at: string | null;
  address: Record<string, unknown> | null;
  birth_date: string | null;
  notes: string | null;
  tags: string[];
  marketing_opt_in: boolean;
};

const emptyCustomer = {
  name: "",
  phone: "",
  email: "",
  birth_date: "",
  notes: "",
  tags: "",
  marketing_opt_in: true,
};

function statusBadge(c: Customer): { label: string; cls: string } {
  if (c.total_spent >= 500)
    return { label: "VIP", cls: "bg-amber-500/15 text-amber-700 border-amber-500/30" };
  if (c.last_order_at && (Date.now() - new Date(c.last_order_at).getTime()) / 86400000 >= 30)
    return { label: "Inativo", cls: "bg-muted text-muted-foreground border-border" };
  if (c.total_orders >= 3)
    return { label: "Recorrente", cls: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30" };
  return { label: "Novo", cls: "bg-blue-500/15 text-blue-700 border-blue-500/30" };
}

function Page() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [segment, setSegment] = useState<"todos" | "vip" | "recorrente" | "inativo">("todos");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyCustomer);

  const { data: customers = [] } = useQuery({
    queryKey: ["customers", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("customer")
        .select("*")
        .eq("company_id", companyId!)
        .order("total_spent", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Customer[];
    },
  });

  const openNew = () => {
    setEditing(null);
    setForm(emptyCustomer);
    setEditorOpen(true);
  };

  const openEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      name: customer.name,
      phone: formatBrazilPhone(customer.phone),
      email: customer.email || "",
      birth_date: customer.birth_date || "",
      notes: customer.notes || "",
      tags: (customer.tags || []).join(", "),
      marketing_opt_in: customer.marketing_opt_in,
    });
    setEditorOpen(true);
  };

  const saveCustomer = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      if (form.name.trim().length < 2) throw new Error("Informe o nome do cliente.");
      if (!isValidBrazilPhone(form.phone)) throw new Error("Informe um telefone válido.");
      if (form.email.trim() && !isValidEmail(form.email))
        throw new Error("Informe um e-mail válido.");
      const payload = {
        company_id: companyId,
        name: form.name.trim(),
        phone: normalizeBrazilPhone(form.phone),
        email: form.email.trim() ? normalizeEmail(form.email) : null,
        birth_date: form.birth_date || null,
        notes: form.notes.trim() || null,
        tags: form.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 20),
        marketing_opt_in: form.marketing_opt_in,
      };
      const query = editing
        ? (supabase as any)
            .from("customer")
            .update(payload)
            .eq("id", editing.id)
            .eq("company_id", companyId)
        : (supabase as any).from("customer").insert(payload);
      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => {
      setEditorOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      toast.success(editing ? "Cliente atualizado." : "Cliente cadastrado.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["cust_orders", selected?.id],
    enabled: !!selected?.id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("order")
        .select("id,total,status,type,created_at")
        .eq("company_id", companyId!)
        .eq("customer_id", selected!.id)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: walletEntries = [] } = useQuery({
    queryKey: ["customer-wallet", selected?.id],
    enabled: !!selected?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("customer_wallet_ledger")
        .select("amount")
        .eq("company_id", companyId!)
        .eq("customer_id", selected!.id);
      if (error) throw error;
      return data ?? [];
    },
  });
  const walletBalance = walletEntries.reduce(
    (sum: number, entry: { amount: number }) => sum + Number(entry.amount),
    0,
  );

  const filtered = useMemo(
    () =>
      customers.filter((c) => {
        const matchesSearch =
          !q || c.name.toLowerCase().includes(q.toLowerCase()) || c.phone.includes(q);
        if (!matchesSearch || segment === "todos") return matchesSearch;
        return statusBadge(c).label.toLowerCase() === segment;
      }),
    [customers, q, segment],
  );
  const stats = useMemo(() => {
    const vips = customers.filter((c) => c.total_spent >= 500).length;
    const ativos = customers.filter((c) => c.status === "active").length;
    const inativos = customers.filter((c) => statusBadge(c).label === "Inativo").length;
    const ticket = customers.length
      ? customers.reduce((s, c) => s + Number(c.total_spent), 0) /
        Math.max(
          1,
          customers.reduce((s, c) => s + c.total_orders, 0),
        )
      : 0;
    const ltv = customers.length
      ? customers.reduce((s, c) => s + Number(c.total_spent), 0) / customers.length
      : 0;
    return { total: customers.length, vips, ativos, inativos, ticket, ltv };
  }, [customers]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        description="Cadastro, segmentação, consentimento e histórico de compras"
        actions={
          <Button onClick={openNew}>
            <Plus className="mr-1 h-4 w-4" />
            Novo cliente
          </Button>
        }
      />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-6">
        <KpiCard label="Total" value={stats.total} />
        <KpiCard label="VIPs" value={stats.vips} hint="Gastam R$ 500+" />
        <KpiCard label="Ativos" value={stats.ativos} />
        <KpiCard label="Inativos 30+ dias" value={stats.inativos} />
        <KpiCard label="Ticket médio" value={brl(stats.ticket)} />
        <KpiCard label="LTV médio" value={brl(stats.ltv)} />
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative max-w-md flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nome ou telefone…"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["todos", "Todos"],
                ["vip", "VIP"],
                ["recorrente", "Recorrentes"],
                ["inativo", "Inativos 30+"],
              ] as const
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={segment === value ? "default" : "outline"}
                onClick={() => setSegment(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-3">Cliente</th>
                <th className="p-3">Telefone</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Pedidos</th>
                <th className="p-3 text-right">Total gasto</th>
                <th className="p-3">Último pedido</th>
                <th className="p-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const b = statusBadge(c);
                return (
                  <tr key={c.id} className="border-t hover:bg-muted/30">
                    <td className="p-3">
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center font-semibold text-primary">
                          {c.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium flex items-center gap-1">
                            {c.name}
                            {b.label === "VIP" && <Crown className="h-3 w-3 text-amber-500" />}
                          </div>
                          {c.email && (
                            <div className="text-xs text-muted-foreground">{c.email}</div>
                          )}
                          {!!c.tags?.length && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {c.tags.slice(0, 2).map((tag) => (
                                <Badge key={tag} variant="secondary" className="text-[9px]">
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 text-muted-foreground">{formatBrazilPhone(c.phone)}</td>
                    <td className="p-3">
                      <Badge variant="outline" className={b.cls}>
                        {b.label}
                      </Badge>
                    </td>
                    <td className="p-3 text-right">{c.total_orders}</td>
                    <td className="p-3 text-right font-medium">{brl(c.total_spent)}</td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {c.last_order_at
                        ? format(new Date(c.last_order_at), "dd/MM/yyyy", { locale: ptBR })
                        : "—"}
                    </td>
                    <td className="p-3 text-right">
                      <Sheet>
                        <SheetTrigger asChild>
                          <Button variant="outline" size="sm" onClick={() => setSelected(c)}>
                            <History className="h-3 w-3 mr-1" />
                            Histórico
                          </Button>
                        </SheetTrigger>
                        <SheetContent className="w-full sm:max-w-md overflow-y-auto">
                          <SheetHeader>
                            <SheetTitle>{selected?.name ?? c.name}</SheetTitle>
                          </SheetHeader>
                          {selected && (
                            <div className="space-y-4 mt-4">
                              <div className="space-y-1 text-sm">
                                <div className="flex items-center gap-2">
                                  <Phone className="h-3 w-3 text-muted-foreground" />
                                  {formatBrazilPhone(selected.phone)}
                                </div>
                                {(selected.address as { rua?: string })?.rua && (
                                  <div className="flex items-center gap-2">
                                    <MapPin className="h-3 w-3 text-muted-foreground" />
                                    {(selected.address as { rua: string }).rua}
                                  </div>
                                )}
                              </div>
                              <Button
                                variant="outline"
                                className="w-full"
                                onClick={() => openEdit(selected)}
                              >
                                <Pencil className="mr-1 h-4 w-4" />
                                Editar cadastro e preferências
                              </Button>
                              {(selected.notes || selected.tags?.length > 0) && (
                                <Card className="p-3 text-sm">
                                  <div className="font-medium">Relacionamento</div>
                                  {selected.tags?.length > 0 && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                      {selected.tags.map((tag) => (
                                        <Badge key={tag} variant="secondary">
                                          {tag}
                                        </Badge>
                                      ))}
                                    </div>
                                  )}
                                  {selected.notes && (
                                    <p className="mt-2 text-muted-foreground">{selected.notes}</p>
                                  )}
                                </Card>
                              )}
                              <div className="grid grid-cols-2 gap-2">
                                <Card className="p-3">
                                  <div className="text-xs text-muted-foreground">Pedidos</div>
                                  <div className="font-semibold">{selected.total_orders}</div>
                                </Card>
                                <Card className="p-3">
                                  <div className="text-xs text-muted-foreground">Total</div>
                                  <div className="font-semibold">{brl(selected.total_spent)}</div>
                                </Card>
                                <Card className="p-3">
                                  <div className="text-xs text-muted-foreground">Ticket</div>
                                  <div className="font-semibold">
                                    {brl(
                                      selected.total_orders
                                        ? selected.total_spent / selected.total_orders
                                        : 0,
                                    )}
                                  </div>
                                </Card>
                                <Card className="p-3">
                                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                    <WalletCards className="h-3 w-3" /> Cashback
                                  </div>
                                  <div className="font-semibold text-emerald-700">
                                    {brl(Math.max(0, walletBalance))}
                                  </div>
                                </Card>
                              </div>
                              <div>
                                <h4 className="font-semibold text-sm mb-2">Últimos pedidos</h4>
                                <div className="space-y-2">
                                  {orders.length === 0 && (
                                    <p className="text-xs text-muted-foreground">
                                      Sem pedidos registrados.
                                    </p>
                                  )}
                                  {orders.map(
                                    (o: {
                                      id: string;
                                      total: number;
                                      status: string;
                                      type: string;
                                      created_at: string;
                                    }) => (
                                      <div
                                        key={o.id}
                                        className="flex justify-between items-center text-sm border rounded p-2"
                                      >
                                        <div>
                                          <div className="font-medium capitalize">
                                            {o.status} · {o.type}
                                          </div>
                                          <div className="text-xs text-muted-foreground">
                                            {format(new Date(o.created_at), "dd/MM/yyyy HH:mm", {
                                              locale: ptBR,
                                            })}
                                          </div>
                                        </div>
                                        <div className="font-semibold">{brl(o.total)}</div>
                                      </div>
                                    ),
                                  )}
                                </div>
                              </div>
                            </div>
                          )}
                        </SheetContent>
                      </Sheet>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td className="p-8 text-center text-muted-foreground" colSpan={7}>
                    Nenhum cliente encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar cliente" : "Novo cliente"}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label>Nome</Label>
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                autoComplete="name"
              />
            </div>
            <div>
              <Label>Telefone</Label>
              <Input
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(event) =>
                  setForm({ ...form, phone: formatBrazilPhone(event.target.value) })
                }
                autoComplete="tel"
                maxLength={15}
              />
            </div>
            <div>
              <Label>E-mail</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                autoComplete="email"
              />
            </div>
            <div>
              <Label>Aniversário</Label>
              <Input
                type="date"
                value={form.birth_date}
                onChange={(event) => setForm({ ...form, birth_date: event.target.value })}
              />
            </div>
            <div>
              <Label>Etiquetas</Label>
              <Input
                value={form.tags}
                onChange={(event) => setForm({ ...form, tags: event.target.value })}
                placeholder="VIP, almoço, empresa"
              />
            </div>
            <div className="col-span-2">
              <Label>Observações</Label>
              <Textarea
                value={form.notes}
                onChange={(event) => setForm({ ...form, notes: event.target.value })}
                placeholder="Preferências, alergias, relacionamento…"
              />
            </div>
            <label className="col-span-2 flex items-center justify-between rounded-xl border p-3 text-sm">
              <span>
                <strong>Permite campanhas</strong>
                <span className="block text-xs text-muted-foreground">
                  Registre o consentimento antes de enviar promoções.
                </span>
              </span>
              <Switch
                checked={form.marketing_opt_in}
                onCheckedChange={(value) => setForm({ ...form, marketing_opt_in: value })}
              />
            </label>
          </div>
          <DialogFooter>
            <Button onClick={() => saveCustomer.mutate()} disabled={saveCustomer.isPending}>
              {editing ? "Salvar alterações" : "Cadastrar cliente"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
