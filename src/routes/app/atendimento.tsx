/* eslint-disable @typescript-eslint/no-explicit-any -- Operational tables are introduced by the V2.1 migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Armchair,
  CheckCircle2,
  Minus,
  Plus,
  ReceiptText,
  Store,
  Trash2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { brl } from "@/lib/format";
import { formatBrazilPhone, normalizeBrazilPhone } from "@/lib/input-format";
import { toast } from "sonner";
import { MesasQrCode } from "@/components/MesasQrCode";
import {
  calculateMenuOptionDelta,
  listSelectedMenuOptions,
  setMenuOptionQuantity,
  validateMenuOptionSelection,
  type MenuOptionGroup,
  type MenuOptionValue,
  type SelectedMenuOption,
} from "@/lib/menu-options";

export const Route = createFileRoute("/app/atendimento")({ component: Atendimento });

type DiningTable = {
  id: string;
  name: string;
  capacity: number;
  status: "available" | "occupied" | "reserved" | "cleaning" | "inactive";
  active: boolean;
};
type DiningSession = {
  id: string;
  table_id: string;
  customer_name: string | null;
  guest_count: number;
  attendant_name: string | null;
  opened_at: string;
  order: { id: string; total: number; status: string; payment_status: string }[];
};
type MenuItem = { id: string; name: string; price: number; category_id: string | null };
type OrderLine = {
  uid: string;
  menuItemId: string;
  name: string;
  price: number;
  qty: number;
  options: SelectedMenuOption[];
  notes: string;
};

const STATUS_LABEL: Record<DiningTable["status"], string> = {
  available: "Livre",
  occupied: "Ocupada",
  reserved: "Reservada",
  cleaning: "Limpeza",
  inactive: "Inativa",
};

function Atendimento() {
  const { companyId } = useAuth();
  const qc = useQueryClient();
  const [tableDialog, setTableDialog] = useState(false);
  const [orderDialog, setOrderDialog] = useState(false);
  const [checkoutSession, setCheckoutSession] = useState<DiningSession | null>(null);
  const [newTable, setNewTable] = useState({ name: "", capacity: 4 });
  const [channel, setChannel] = useState<"dine_in" | "counter">("dine_in");
  const [tableId, setTableId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [guestCount, setGuestCount] = useState(2);
  const [attendantName, setAttendantName] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("credit_card_on_delivery");
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);

  const { data: tables = [] } = useQuery({
    queryKey: ["dining-tables", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("dining_table")
        .select("id,name,capacity,status,active")
        .eq("company_id", companyId!)
        .eq("active", true)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as DiningTable[];
    },
  });

  const { data: sessions = [] } = useQuery({
    queryKey: ["dining-sessions", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("dining_session")
        .select(
          "id,table_id,customer_name,guest_count,attendant_name,opened_at,order(id,total,status,payment_status)",
        )
        .eq("company_id", companyId!)
        .eq("status", "open")
        .order("opened_at");
      if (error) throw error;
      return (data ?? []) as DiningSession[];
    },
    refetchInterval: 20_000,
  });

  const { data: menu = [] } = useQuery({
    queryKey: ["internal-menu", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_item")
        .select("id,name,price,category_id")
        .eq("company_id", companyId!)
        .eq("available", true)
        .eq("publication_status", "published")
        .order("name");
      if (error) throw error;
      return (data ?? []) as MenuItem[];
    },
  });
  const { data: optionAssignments = [] } = useQuery({
    queryKey: ["internal-option-assignments", companyId],
    enabled: !!companyId && menu.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_item_option_group")
        .select("menu_item_id,option_group_id,sort_order")
        .in(
          "menu_item_id",
          menu.map((item) => item.id),
        )
        .order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });
  const optionGroupIds = useMemo(
    () => [...new Set(optionAssignments.map((entry: any) => entry.option_group_id as string))],
    [optionAssignments],
  );
  const { data: rawOptionGroups = [] } = useQuery({
    queryKey: ["internal-option-groups", companyId, optionGroupIds.join(",")],
    enabled: optionGroupIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_option_group")
        .select(
          "id,name,description,min_choices,max_choices,sort_order,active,group_kind,pricing_strategy",
        )
        .in("id", optionGroupIds)
        .eq("active", true)
        .order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: optionValues = [] } = useQuery({
    queryKey: ["internal-option-values", companyId, optionGroupIds.join(",")],
    enabled: optionGroupIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_option_value")
        .select("id,group_id,name,price_delta,max_qty,sort_order,available")
        .in("group_id", optionGroupIds)
        .eq("available", true)
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as MenuOptionValue[];
    },
  });
  const optionGroupsByItem = useMemo(() => {
    const groups = rawOptionGroups.map((group: Omit<MenuOptionGroup, "values">) => ({
      ...group,
      values: optionValues.filter((value) => value.group_id === group.id),
    }));
    return menu.reduce<Record<string, MenuOptionGroup[]>>((result, item) => {
      result[item.id] = optionAssignments
        .filter((entry: any) => entry.menu_item_id === item.id)
        .sort((a: any, b: any) => a.sort_order - b.sort_order)
        .map((entry: any) =>
          groups.find((group: MenuOptionGroup) => group.id === entry.option_group_id),
        )
        .filter((group: MenuOptionGroup | undefined): group is MenuOptionGroup => !!group);
      return result;
    }, {});
  }, [menu, optionAssignments, optionValues, rawOptionGroups]);

  const total = useMemo(() => lines.reduce((sum, line) => sum + line.price * line.qty, 0), [lines]);
  const openRevenue = sessions.reduce(
    (sum, session) =>
      sum + session.order.reduce((orderSum, order) => orderSum + Number(order.total), 0),
    0,
  );

  const resetOrder = () => {
    setChannel("dine_in");
    setTableId("");
    setCustomerName("");
    setCustomerPhone("");
    setGuestCount(2);
    setAttendantName("");
    setNotes("");
    setPaymentMethod("credit_card_on_delivery");
    setLines([]);
  };

  const createTable = useMutation({
    mutationFn: async () => {
      if (newTable.name.trim().length < 1) throw new Error("Dê um nome ou número à mesa.");
      if (newTable.capacity < 1 || newTable.capacity > 100)
        throw new Error("Informe uma capacidade válida.");
      const { error } = await (supabase as any).from("dining_table").insert({
        company_id: companyId!,
        name: newTable.name.trim(),
        capacity: newTable.capacity,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dining-tables"] });
      setTableDialog(false);
      setNewTable({ name: "", capacity: 4 });
      toast.success("Mesa adicionada ao salão");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createOrder = useMutation({
    mutationFn: async () => {
      if (!lines.length) throw new Error("Adicione pelo menos um item.");
      if (channel === "dine_in" && !tableId) throw new Error("Escolha a mesa.");
      const { error } = await (supabase as any).rpc("create_staff_order_v2", {
        _order_type: channel,
        _customer_name: customerName.trim(),
        _customer_phone: customerPhone ? normalizeBrazilPhone(customerPhone) : "",
        _dining_table_id: channel === "dine_in" ? tableId : null,
        _guest_count: channel === "dine_in" ? guestCount : 1,
        _attendant_name: attendantName.trim(),
        _payment_method: channel === "counter" ? paymentMethod : "",
        _notes: notes.trim(),
        _lines: lines.map((line) => ({
          menu_item_id: line.menuItemId,
          qty: line.qty,
          options: line.options.map((option) => ({ id: option.id, qty: option.qty })),
          notes: line.notes,
        })),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dining-tables"] });
      qc.invalidateQueries({ queryKey: ["dining-sessions"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      setOrderDialog(false);
      resetOrder();
      toast.success(
        channel === "dine_in" ? "Pedido lançado na comanda" : "Pedido de balcão criado",
      );
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const closeSession = useMutation({
    mutationFn: async ({ id, method }: { id: string; method: string }) => {
      const { error } = await (supabase as any).rpc("close_dining_session_v1", {
        _session_id: id,
        _payment_method: method,
        _payment_notes: null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dining-tables"] });
      qc.invalidateQueries({ queryKey: ["dining-sessions"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
      setCheckoutSession(null);
      toast.success("Conta recebida; mesa enviada para limpeza");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const releaseTable = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("dining_table")
        .update({ status: "available" })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dining-tables"] });
      toast.success("Mesa liberada");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const addItem = (item: MenuItem) => {
    const groups = optionGroupsByItem[item.id] ?? [];
    if (groups.length) {
      setCustomizingItem(item);
      return;
    }
    setLines((current) => {
      const found = current.find((line) => line.menuItemId === item.id && !line.options.length);
      return found
        ? current.map((line) => (line.uid === found.uid ? { ...line, qty: line.qty + 1 } : line))
        : [
            ...current,
            {
              uid: `${item.id}-${Date.now()}`,
              menuItemId: item.id,
              name: item.name,
              price: Number(item.price),
              qty: 1,
              options: [],
              notes: "",
            },
          ];
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Salão e balcão"
        description="Mesas, comandas e atendimento interno conectados à mesma cozinha"
        actions={
          <div className="flex flex-wrap gap-2">
            <Dialog open={tableDialog} onOpenChange={setTableDialog}>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <Armchair className="mr-2 h-4 w-4" />
                  Nova mesa
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Adicionar mesa</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Nome ou número</Label>
                    <Input
                      value={newTable.name}
                      onChange={(event) => setNewTable({ ...newTable, name: event.target.value })}
                      placeholder="Mesa 01"
                    />
                  </div>
                  <div>
                    <Label>Lugares</Label>
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={newTable.capacity}
                      onChange={(event) =>
                        setNewTable({ ...newTable, capacity: Number(event.target.value) })
                      }
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={() => createTable.mutate()} disabled={createTable.isPending}>
                    Adicionar mesa
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Button onClick={() => setOrderDialog(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Novo atendimento
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Mesas livres"
          value={tables.filter((table) => table.status === "available").length}
        />
        <KpiCard label="Comandas abertas" value={sessions.length} />
        <KpiCard
          label="Pessoas no salão"
          value={sessions.reduce((sum, session) => sum + session.guest_count, 0)}
        />
        <KpiCard label="Em aberto" value={brl(openRevenue)} />
      </div>

      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Mapa do salão</h2>
            <p className="text-sm text-muted-foreground">
              Toque numa mesa para lançar novos itens.
            </p>
          </div>
          <Badge variant="outline">{tables.length} mesas</Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {tables.map((table) => {
            const session = sessions.find((item) => item.table_id === table.id);
            const sessionTotal =
              session?.order.reduce((sum, order) => sum + Number(order.total), 0) ?? 0;
            return (
              <button
                key={table.id}
                type="button"
                className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${table.status === "occupied" ? "border-orange-300 bg-orange-50" : table.status === "cleaning" ? "border-blue-200 bg-blue-50" : "bg-white"}`}
                onClick={() => {
                  if (table.status === "cleaning") return releaseTable.mutate(table.id);
                  setChannel("dine_in");
                  setTableId(table.id);
                  setOrderDialog(true);
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-xl bg-zinc-950 text-white">
                    <Armchair className="h-4 w-4" />
                  </span>
                  <Badge variant="outline">{STATUS_LABEL[table.status]}</Badge>
                </div>
                <div className="mt-3 font-bold">{table.name}</div>
                <div className="text-xs text-muted-foreground">Até {table.capacity} pessoas</div>
                {session && (
                  <div className="mt-3 border-t pt-3 text-xs">
                    <div>{session.customer_name || `${session.guest_count} pessoas`}</div>
                    <div className="mt-1 font-bold text-orange-700">{brl(sessionTotal)}</div>
                  </div>
                )}
                {table.status === "cleaning" && (
                  <div className="mt-3 text-xs font-semibold text-blue-700">
                    Clique após higienizar
                  </div>
                )}
              </button>
            );
          })}
          {tables.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              Cadastre as mesas para começar a operar o salão.
            </div>
          )}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="mb-4 font-semibold">Comandas abertas</h2>
        <div className="space-y-2">
          {sessions.map((session) => {
            const table = tables.find((item) => item.id === session.table_id);
            const value = session.order.reduce((sum, order) => sum + Number(order.total), 0);
            return (
              <div
                key={session.id}
                className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">
                    {table?.name || "Mesa"} · {session.customer_name || "Sem identificação"}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                    <span>{session.guest_count} pessoas</span>
                    <span>{session.order.length} lançamentos</span>
                    {session.attendant_name && <span>Atendente: {session.attendant_name}</span>}
                  </div>
                </div>
                <div className="text-lg font-bold">{brl(value)}</div>
                <Button variant="outline" onClick={() => setCheckoutSession(session)}>
                  <ReceiptText className="mr-2 h-4 w-4" />
                  Fechar conta
                </Button>
              </div>
            );
          })}
          {!sessions.length && (
            <p className="text-sm text-muted-foreground">Nenhuma comanda aberta.</p>
          )}
        </div>
      </Card>

      <Dialog
        open={orderDialog}
        onOpenChange={(open) => {
          setOrderDialog(open);
          if (!open) resetOrder();
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Novo atendimento</DialogTitle>
          </DialogHeader>
          <div className="space-y-5">
            <div>
              <Label>Canal</Label>
              <RadioGroup
                value={channel}
                onValueChange={(value) => setChannel(value as "dine_in" | "counter")}
                className="mt-2 grid grid-cols-2 gap-2"
              >
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border p-3">
                  <RadioGroupItem value="dine_in" />
                  <Users className="h-4 w-4" />
                  Salão / mesa
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border p-3">
                  <RadioGroupItem value="counter" />
                  <Store className="h-4 w-4" />
                  Balcão
                </label>
              </RadioGroup>
            </div>
            {channel === "dine_in" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Mesa *</Label>
                  <Select value={tableId} onValueChange={setTableId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Escolha a mesa" />
                    </SelectTrigger>
                    <SelectContent>
                      {tables
                        .filter(
                          (table) =>
                            table.status === "available" ||
                            table.id === tableId ||
                            sessions.some((session) => session.table_id === table.id),
                        )
                        .map((table) => (
                          <SelectItem key={table.id} value={table.id}>
                            {table.name} · {STATUS_LABEL[table.status]}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Número de pessoas</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={guestCount}
                    onChange={(event) => setGuestCount(Number(event.target.value))}
                  />
                </div>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label>Cliente (opcional)</Label>
                <Input
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder={channel === "counter" ? "Nome para retirada" : "Nome da comanda"}
                />
              </div>
              <div>
                <Label>Telefone (opcional)</Label>
                <Input
                  type="tel"
                  inputMode="tel"
                  value={customerPhone}
                  onChange={(event) => setCustomerPhone(formatBrazilPhone(event.target.value))}
                  placeholder="(11) 99999-9999"
                />
              </div>
              <div>
                <Label>Atendente</Label>
                <Input
                  value={attendantName}
                  onChange={(event) => setAttendantName(event.target.value)}
                  placeholder="Nome de quem abriu"
                />
              </div>
              {channel === "counter" && (
                <div>
                  <Label>Pagamento previsto</Label>
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash_on_delivery">Dinheiro</SelectItem>
                      <SelectItem value="credit_card_on_delivery">Crédito</SelectItem>
                      <SelectItem value="debit_card_on_delivery">Débito</SelectItem>
                      <SelectItem value="pix_on_delivery">Pix no caixa</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <Label>Itens do pedido</Label>
                <Badge variant="secondary">
                  {lines.reduce((sum, line) => sum + line.qty, 0)} itens
                </Badge>
              </div>
              <div className="grid max-h-52 gap-2 overflow-y-auto rounded-xl border p-2 sm:grid-cols-2">
                {menu.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addItem(item)}
                    className="flex items-center justify-between rounded-lg border bg-white p-3 text-left text-sm hover:border-primary"
                  >
                    <span className="truncate font-medium">{item.name}</span>
                    <span className="ml-2 shrink-0 font-semibold">{brl(Number(item.price))}</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                {lines.map((line) => (
                  <div
                    key={line.uid}
                    className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 p-2 text-sm"
                  >
                    <span className="min-w-[180px] flex-1">
                      <span className="block truncate font-medium">{line.name}</span>
                      {!!line.options.length && (
                        <span className="block text-[11px] text-muted-foreground">
                          {line.options
                            .map((option) => `${option.group_name}: ${option.name}`)
                            .join(" · ")}
                        </span>
                      )}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setLines((current) =>
                          current.map((item) =>
                            item.uid === line.uid
                              ? { ...item, qty: Math.max(1, item.qty - 1) }
                              : item,
                          ),
                        )
                      }
                    >
                      −
                    </Button>
                    <span className="w-5 text-center font-bold">{line.qty}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setLines((current) =>
                          current.map((item) =>
                            item.uid === line.uid ? { ...item, qty: item.qty + 1 } : item,
                          ),
                        )
                      }
                    >
                      +
                    </Button>
                    <span className="w-20 text-right font-semibold">
                      {brl(line.price * line.qty)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setLines((current) => current.filter((item) => item.uid !== line.uid))
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <Label>Observações</Label>
              <Textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ponto da carne, alergias, divisão da conta…"
                maxLength={800}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl bg-zinc-950 p-4 text-white">
              <span>Total do lançamento</span>
              <span className="text-xl font-bold">{brl(total)}</span>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => createOrder.mutate()}
              disabled={createOrder.isPending || !lines.length}
            >
              {createOrder.isPending ? "Lançando…" : "Enviar para a cozinha"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <StaffOptionDialog
        item={customizingItem}
        groups={customizingItem ? (optionGroupsByItem[customizingItem.id] ?? []) : []}
        onClose={() => setCustomizingItem(null)}
        onAdd={(line) => {
          setLines((current) => [...current, line]);
          setCustomizingItem(null);
        }}
      />

      <Dialog open={!!checkoutSession} onOpenChange={(open) => !open && setCheckoutSession(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Fechar conta</DialogTitle>
          </DialogHeader>
          {checkoutSession && (
            <div className="space-y-4">
              <div className="rounded-xl bg-muted p-4">
                <div className="text-sm text-muted-foreground">Total da comanda</div>
                <div className="text-3xl font-bold">
                  {brl(checkoutSession.order.reduce((sum, order) => sum + Number(order.total), 0))}
                </div>
              </div>
              <div>
                <Label>Forma recebida</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash_on_delivery">Dinheiro</SelectItem>
                    <SelectItem value="credit_card_on_delivery">Crédito</SelectItem>
                    <SelectItem value="debit_card_on_delivery">Débito</SelectItem>
                    <SelectItem value="pix_on_delivery">Pix no caixa</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              onClick={() =>
                checkoutSession &&
                closeSession.mutate({ id: checkoutSession.id, method: paymentMethod })
              }
              disabled={closeSession.isPending}
            >
              <CheckCircle2 className="mr-2 h-4 w-4" />
              Confirmar recebimento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {companyId && <MesasQrCode companyId={companyId} />}
    </div>
  );
}

function StaffOptionDialog({
  item,
  groups,
  onClose,
  onAdd,
}: {
  item: MenuItem | null;
  groups: MenuOptionGroup[];
  onClose: () => void;
  onAdd: (line: OrderLine) => void;
}) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");

  useEffect(() => {
    setSelected({});
    setNotes("");
  }, [item?.id]);

  if (!item) return null;
  const selectedOptions = listSelectedMenuOptions(groups, selected);
  const unitPrice = Number(item.price) + calculateMenuOptionDelta(selectedOptions);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          setSelected({});
          setNotes("");
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Personalizar {item.name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {groups.map((group) => {
            const selectedCount = group.values.reduce(
              (sum, value) => sum + (selected[value.id] ?? 0),
              0,
            );
            return (
              <Card key={group.id} className="p-3">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{group.name}</div>
                    {group.description && (
                      <div className="text-xs text-muted-foreground">{group.description}</div>
                    )}
                  </div>
                  <Badge variant={group.min_choices ? "default" : "secondary"}>
                    {group.min_choices ? "Obrigatório" : "Opcional"} · {selectedCount}/
                    {group.max_choices}
                  </Badge>
                </div>
                <div className="space-y-1.5">
                  {group.values.map((value) => {
                    const quantity = selected[value.id] ?? 0;
                    return (
                      <div
                        key={value.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border p-2 text-sm ${quantity ? "border-primary bg-primary/5" : ""}`}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() =>
                            setSelected((current) =>
                              setMenuOptionQuantity({
                                groups,
                                selected: current,
                                groupId: group.id,
                                valueId: value.id,
                                quantity:
                                  group.max_choices === 1 ? (quantity ? 0 : 1) : quantity + 1,
                              }),
                            )
                          }
                        >
                          <span className="font-medium">{value.name}</span>
                          {Number(value.price_delta) > 0 && (
                            <span className="ml-2 text-muted-foreground">
                              + {brl(Number(value.price_delta))}
                            </span>
                          )}
                        </button>
                        {group.max_choices > 1 && (
                          <span className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-7 w-7"
                              disabled={!quantity}
                              onClick={() =>
                                setSelected((current) =>
                                  setMenuOptionQuantity({
                                    groups,
                                    selected: current,
                                    groupId: group.id,
                                    valueId: value.id,
                                    quantity: quantity - 1,
                                  }),
                                )
                              }
                            >
                              <Minus className="h-3 w-3" />
                            </Button>
                            <span className="w-5 text-center font-semibold">{quantity}</span>
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              className="h-7 w-7"
                              disabled={
                                quantity >= value.max_qty || selectedCount >= group.max_choices
                              }
                              onClick={() =>
                                setSelected((current) =>
                                  setMenuOptionQuantity({
                                    groups,
                                    selected: current,
                                    groupId: group.id,
                                    valueId: value.id,
                                    quantity: quantity + 1,
                                  }),
                                )
                              }
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
          <div>
            <Label>Observação deste item</Label>
            <Textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={500}
              placeholder="Ex.: cortar ao meio, sem guardanapo…"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              const error = validateMenuOptionSelection(groups, selected);
              if (error) return toast.error(error);
              onAdd({
                uid: `${item.id}-${crypto.randomUUID()}`,
                menuItemId: item.id,
                name: item.name,
                price: unitPrice,
                qty: 1,
                options: selectedOptions,
                notes: notes.trim(),
              });
              setSelected({});
              setNotes("");
            }}
          >
            Adicionar · {brl(unitPrice)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
