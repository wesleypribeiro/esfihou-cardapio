import { caminho } from "@/lib/base-path";
/* eslint-disable @typescript-eslint/no-explicit-any -- New migration types are regenerated after cloud apply. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/PageHeader";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/format";
import { formatBrazilPhone } from "@/lib/input-format";
import { getRestaurantIfoodCancellationReasons } from "@/lib/ifood.functions";
import { updateRestaurantOrderStatus } from "@/lib/order.functions";
import {
  canTransitionRestaurantOrderStatus,
  nextRestaurantOrderStatus,
  orderPaymentLabel,
  restaurantOrderStatusLabel,
  type RestaurantOrderStatus,
  type RestaurantOrderType,
} from "@/lib/order-status";
import {
  Banknote,
  BellRing,
  CalendarClock,
  Check,
  ChefHat,
  Clock3,
  CreditCard,
  MapPin,
  MonitorUp,
  PackageCheck,
  Phone,
  Store,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/app/pedidos")({ component: Pedidos });

type Status = RestaurantOrderStatus;
type OrderItem = {
  id: string;
  name: string;
  qty: number;
  unit_price: number;
  total: number;
  extras: Array<{ name: string; price: number; qty?: number }> | null;
  notes: string | null;
};
type Order = {
  id: string;
  customer_name: string;
  customer_phone: string;
  customer_address: {
    line?: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    reference?: string;
  } | null;
  status: Status;
  total: number;
  subtotal: number;
  delivery_fee: number;
  discount: number;
  payment_method: string | null;
  payment_change_for: number | null;
  type: string;
  source: string;
  external_order_id: string | null;
  external_payload: any;
  scheduled_for: string | null;
  notes: string | null;
  eta_minutes: number | null;
  created_at: string;
  order_item: OrderItem[];
};

const COLS: Array<{ id: Status; label: string; icon: typeof BellRing; accent: string }> = [
  { id: "novo", label: "Novos", icon: BellRing, accent: "border-t-rose-500" },
  { id: "preparo", label: "Em preparo", icon: ChefHat, accent: "border-t-amber-500" },
  { id: "pronto", label: "Prontos", icon: PackageCheck, accent: "border-t-emerald-500" },
  { id: "saiu", label: "Em entrega", icon: Truck, accent: "border-t-sky-500" },
  { id: "entregue", label: "Entregues", icon: Check, accent: "border-t-slate-400" },
  { id: "cancelado", label: "Cancelados", icon: X, accent: "border-t-red-700" },
];

function orderClockLabel(order: Order, now: number) {
  const scheduledAt = order.scheduled_for ? new Date(order.scheduled_for).getTime() : null;
  if (scheduledAt && scheduledAt > now) {
    return `ag. ${new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(scheduledAt)}`;
  }
  const startedAt = scheduledAt || new Date(order.created_at).getTime();
  const minutes = Math.max(0, Math.floor((now - startedAt) / 60_000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
}

function urgencyClass(order: Order, now: number) {
  if (["entregue", "cancelado"].includes(order.status)) return "text-muted-foreground";
  const scheduledAt = order.scheduled_for ? new Date(order.scheduled_for).getTime() : null;
  if (scheduledAt && scheduledAt > now) return "text-sky-600";
  const startedAt = scheduledAt || new Date(order.created_at).getTime();
  const minutes = (now - startedAt) / 60_000;
  if (minutes >= 40) return "text-red-600";
  if (minutes >= 25) return "text-amber-600";
  return "text-muted-foreground";
}

function orderTypeLabel(type: string) {
  if (type === "delivery") return "Entrega";
  if (type === "pickup") return "Retirada";
  if (type === "dine_in") return "Salão";
  if (type === "counter") return "Balcão";
  return type;
}

function addressLabel(address: Order["customer_address"]) {
  if (!address) return "";
  if (address.line) return address.line;
  return [
    [address.street, address.number].filter(Boolean).join(", "),
    address.complement,
    address.neighborhood,
    address.reference ? `Ref.: ${address.reference}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function nextStatusFor(order: Order): Status | undefined {
  const next = nextRestaurantOrderStatus(order.status, order.type as RestaurantOrderType);
  if (order.source !== "ifood") return next;
  if (next === "entregue") return undefined;
  if (
    next === "saiu" &&
    String(order.external_payload?.delivery?.deliveredBy || "").toUpperCase() !== "MERCHANT"
  ) {
    return undefined;
  }
  return next;
}

function orderNumber(order: Order) {
  const displayId = String(order.external_payload?.integration?.displayId || "").trim();
  return displayId || order.id.slice(0, 8).toUpperCase();
}

function playOrderAlert() {
  try {
    const audio = new AudioContext();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.12, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.35);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.35);
  } catch {
    // Some browsers block audio until the first explicit interaction.
  }
}

function Pedidos() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const updateStatus = useServerFn(updateRestaurantOrderStatus);
  const getIfoodCancellationReasons = useServerFn(getRestaurantIfoodCancellationReasons);
  const [now, setNow] = useState(Date.now());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancellationReasons, setCancellationReasons] = useState<
    Array<{ code: string; description: string }>
  >([]);
  const [cancellationReason, setCancellationReason] = useState("");
  const [loadingCancellation, setLoadingCancellation] = useState(false);
  const previousNewOrders = useRef<Set<string> | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["orders-v2", companyId],
    enabled: !!companyId,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("order")
        .select(
          "id,customer_name,customer_phone,customer_address,status,total,subtotal,delivery_fee,discount,payment_method,payment_change_for,type,source,external_order_id,external_payload,scheduled_for,notes,eta_minutes,created_at,order_item(id,name,qty,unit_price,total,extras,notes)",
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(250);
      if (error) throw error;
      return (data ?? []) as Order[];
    },
  });

  useEffect(() => {
    const current = new Set(
      orders.filter((order) => order.status === "novo").map((order) => order.id),
    );
    const previous = previousNewOrders.current;
    if (soundEnabled && previous && [...current].some((id) => !previous.has(id))) playOrderAlert();
    previousNewOrders.current = current;
  }, [orders, soundEnabled]);

  const move = useMutation({
    mutationFn: ({
      id,
      status,
      ifoodCancellationReason,
    }: {
      id: string;
      status: Status;
      ifoodCancellationReason?: string;
    }) => updateStatus({ data: { orderId: id, status, ifoodCancellationReason } }),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["orders-v2"] });
      if (result.pendingExternalConfirmation) {
        setCancelTarget(null);
        setCancellationReason("");
        toast.success("Cancelamento solicitado. Aguarde a confirmação do iFood.");
        return;
      }
      toast.success(
        result.whatsappNotified
          ? "Status atualizado e cliente avisado no WhatsApp."
          : "Status atualizado.",
      );
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const selected = orders.find((order) => order.id === selectedId) ?? null;
  const todayOrders = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return orders.filter((order) => new Date(order.created_at) >= start);
  }, [orders]);
  const activeOrders = orders.filter((order) => !["entregue", "cancelado"].includes(order.status));
  const todayRevenue = todayOrders
    .filter((order) => order.status !== "cancelado")
    .reduce((sum, order) => sum + Number(order.total), 0);

  async function beginCancellation(order: Order) {
    if (order.source !== "ifood" || !order.external_order_id) {
      move.mutate({ id: order.id, status: "cancelado" });
      return;
    }
    if (order.external_payload?.pendingCancellation) {
      toast.info("O cancelamento deste pedido já está aguardando a resposta do iFood.");
      return;
    }
    setSelectedId(null);
    setCancelTarget(order);
    setCancellationReasons([]);
    setCancellationReason("");
    setLoadingCancellation(true);
    try {
      const result = await getIfoodCancellationReasons({ data: { orderId: order.id } });
      setCancellationReasons(result.reasons);
      setCancellationReason(result.reasons[0]?.code || "");
    } catch (error) {
      setCancelTarget(null);
      toast.error(error instanceof Error ? error.message : "Não foi possível consultar o iFood.");
    } finally {
      setLoadingCancellation(false);
    }
  }

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return;
    const status = result.destination.droppableId as Status;
    const order = orders.find((candidate) => candidate.id === result.draggableId);
    if (!order || order.status === status) return;
    if (
      !canTransitionRestaurantOrderStatus(order.status, status, order.type as RestaurantOrderType)
    ) {
      toast.error("Use a próxima etapa do pedido ou cancele-o.");
      return;
    }
    if (status === "cancelado") {
      void beginCancellation(order);
      return;
    }
    move.mutate({ id: order.id, status });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Central de pedidos"
        description="Operação em tempo real, do aceite até a entrega"
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <a href={caminho("/app/cozinha")} target="_blank" rel="noreferrer">
                <MonitorUp className="mr-2 h-4 w-4" /> Abrir modo cozinha
              </a>
            </Button>
            <Button
              variant={soundEnabled ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setSoundEnabled((enabled) => !enabled);
                if (!soundEnabled) playOrderAlert();
              }}
            >
              <BellRing className="mr-2 h-4 w-4" /> {soundEnabled ? "Som ativo" : "Ativar som"}
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Na operação
          </div>
          <div className="mt-1 text-3xl font-bold">{activeOrders.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Pedidos hoje
          </div>
          <div className="mt-1 text-3xl font-bold">{todayOrders.length}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Valor hoje
          </div>
          <div className="mt-1 text-3xl font-bold">{brl(todayRevenue)}</div>
        </Card>
      </div>

      {isLoading ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">Carregando pedidos…</Card>
      ) : (
        <DragDropContext onDragEnd={onDragEnd}>
          <div className="overflow-x-auto pb-4">
            <div className="grid min-w-[1380px] grid-cols-6 gap-3">
              {COLS.map((column) => {
                const list = orders.filter((order) => order.status === column.id);
                const Icon = column.icon;
                return (
                  <div
                    key={column.id}
                    className={`rounded-xl border border-t-4 bg-muted/25 p-2 ${column.accent}`}
                  >
                    <div className="flex items-center gap-2 px-2 py-2 text-sm font-semibold">
                      <Icon className="h-4 w-4" />
                      <span>{column.label}</span>
                      <Badge variant="secondary" className="ml-auto">
                        {list.length}
                      </Badge>
                    </div>
                    <Droppable droppableId={column.id}>
                      {(provided, snapshot) => (
                        <div
                          ref={provided.innerRef}
                          {...provided.droppableProps}
                          className={`min-h-[420px] space-y-2 rounded-lg p-1 transition ${snapshot.isDraggingOver ? "bg-primary/5" : ""}`}
                        >
                          {list.map((order, index) => (
                            <Draggable key={order.id} draggableId={order.id} index={index}>
                              {(dragProvided, dragSnapshot) => (
                                <Card
                                  ref={dragProvided.innerRef}
                                  {...dragProvided.draggableProps}
                                  {...dragProvided.dragHandleProps}
                                  className={`cursor-pointer p-3 text-sm transition hover:shadow-md ${dragSnapshot.isDragging ? "rotate-1 shadow-lg" : ""} ${order.status === "novo" ? "ring-1 ring-rose-300" : ""}`}
                                  onClick={() => setSelectedId(order.id)}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="font-mono text-[11px] font-bold text-muted-foreground">
                                      #{orderNumber(order)}
                                    </div>
                                    <span
                                      className={`flex items-center gap-1 text-[11px] font-medium ${urgencyClass(order, now)}`}
                                    >
                                      <Clock3 className="h-3 w-3" /> {orderClockLabel(order, now)}
                                    </span>
                                  </div>
                                  <div className="mt-2 font-semibold leading-tight">
                                    {order.customer_name}
                                  </div>
                                  <div className="mt-2 flex flex-wrap gap-1">
                                    <Badge variant="outline" className="text-[10px]">
                                      {order.type === "pickup" || order.type === "counter" ? (
                                        <Store className="mr-1 h-3 w-3" />
                                      ) : (
                                        <MapPin className="mr-1 h-3 w-3" />
                                      )}
                                      {orderTypeLabel(order.type)}
                                    </Badge>
                                    {order.scheduled_for && (
                                      <Badge variant="outline" className="text-[10px]">
                                        <CalendarClock className="mr-1 h-3 w-3" /> Agendado
                                      </Badge>
                                    )}
                                    {order.source === "ifood" && (
                                      <Badge className="bg-orange-100 text-[10px] text-orange-800 hover:bg-orange-100">
                                        iFood
                                      </Badge>
                                    )}
                                    {order.source === "whatsapp" && (
                                      <Badge className="bg-emerald-100 text-[10px] text-emerald-800 hover:bg-emerald-100">
                                        WhatsApp
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="mt-3 flex items-center justify-between border-t pt-2">
                                    <span className="font-bold">{brl(Number(order.total))}</span>
                                    <span className="text-[11px] text-muted-foreground">
                                      {order.order_item?.length || 0} itens
                                    </span>
                                  </div>
                                  {nextStatusFor(order) && (
                                    <Button
                                      size="sm"
                                      className="mt-3 h-8 w-full text-xs"
                                      disabled={move.isPending}
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        move.mutate({
                                          id: order.id,
                                          status: nextStatusFor(order)!,
                                        });
                                      }}
                                    >
                                      Avançar pedido
                                    </Button>
                                  )}
                                </Card>
                              )}
                            </Draggable>
                          ))}
                          {provided.placeholder}
                          {list.length === 0 && (
                            <p className="p-5 text-center text-xs text-muted-foreground">
                              Nenhum pedido
                            </p>
                          )}
                        </div>
                      )}
                    </Droppable>
                  </div>
                );
              })}
            </div>
          </div>
        </DragDropContext>
      )}

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelectedId(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6">
                  <span>Pedido #{orderNumber(selected)}</span>
                  <Badge>{restaurantOrderStatusLabel(selected.status)}</Badge>
                </DialogTitle>
              </DialogHeader>

              <div className="grid gap-3 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-muted-foreground">Cliente</span>
                  <div className="font-semibold">{selected.customer_name}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Telefone</span>
                  <div className="flex items-center gap-1 font-semibold">
                    <Phone className="h-3.5 w-3.5" />
                    {formatBrazilPhone(selected.customer_phone)}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground">Recebimento</span>
                  <div className="font-semibold">{orderTypeLabel(selected.type)}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Pagamento</span>
                  <div className="flex items-center gap-1 font-semibold">
                    {selected.payment_method === "cash_on_delivery" ? (
                      <Banknote className="h-3.5 w-3.5" />
                    ) : (
                      <CreditCard className="h-3.5 w-3.5" />
                    )}
                    {orderPaymentLabel(selected.payment_method)}
                  </div>
                  {selected.source === "ifood" &&
                    selected.external_payload?.integration?.payment && (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {[
                          selected.external_payload.integration.payment.cardBrand,
                          selected.external_payload.integration.payment.wallet,
                          selected.external_payload.integration.payment.method,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Processado pelo iFood"}
                      </div>
                    )}
                </div>
                {addressLabel(selected.customer_address) && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground">Endereço</span>
                    <div className="font-semibold">{addressLabel(selected.customer_address)}</div>
                  </div>
                )}
                {selected.scheduled_for && (
                  <div className="sm:col-span-2">
                    <span className="text-muted-foreground">Agendado para</span>
                    <div className="font-semibold">
                      {new Date(selected.scheduled_for).toLocaleString("pt-BR")}
                    </div>
                  </div>
                )}
                {selected.payment_change_for && (
                  <div>
                    <span className="text-muted-foreground">Troco para</span>
                    <div className="font-semibold">{brl(Number(selected.payment_change_for))}</div>
                  </div>
                )}
              </div>

              <div>
                <h3 className="mb-2 font-semibold">Itens</h3>
                <div className="divide-y rounded-xl border">
                  {selected.order_item?.map((item) => (
                    <div key={item.id} className="flex gap-3 p-3 text-sm">
                      <span className="font-bold">{item.qty}×</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{item.name}</div>
                        {!!item.extras?.length && (
                          <div className="text-xs text-muted-foreground">
                            +{" "}
                            {item.extras
                              .map((extra) => `${extra.qty || 1}× ${extra.name}`)
                              .join(", ")}
                          </div>
                        )}
                        {item.notes && (
                          <div className="mt-1 text-xs italic text-muted-foreground">
                            “{item.notes}”
                          </div>
                        )}
                      </div>
                      <span className="font-medium">{brl(Number(item.total))}</span>
                    </div>
                  ))}
                </div>
              </div>

              {selected.notes && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
                  <strong>Observação:</strong> {selected.notes}
                </div>
              )}

              {selected.external_payload?.pendingCancellation && (
                <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-950">
                  Cancelamento solicitado ao iFood. O pedido só será marcado como cancelado após o
                  evento oficial de confirmação.
                </div>
              )}

              {selected.source === "ifood" && selected.external_payload?.delivery?.pickupCode && (
                <div className="rounded-xl border-2 border-zinc-900 bg-zinc-50 p-3 text-center">
                  <div className="text-xs font-bold uppercase text-muted-foreground">
                    Código de coleta iFood
                  </div>
                  <div className="mt-1 text-3xl font-black tracking-[0.2em]">
                    {selected.external_payload.delivery.pickupCode}
                  </div>
                </div>
              )}

              <div className="space-y-1 border-t pt-4 text-sm">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{brl(Number(selected.subtotal))}</span>
                </div>
                <div className="flex justify-between">
                  <span>Entrega</span>
                  <span>{brl(Number(selected.delivery_fee))}</span>
                </div>
                {Number(selected.discount) > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Desconto</span>
                    <span>- {brl(Number(selected.discount))}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 text-lg font-bold">
                  <span>Total</span>
                  <span>{brl(Number(selected.total))}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {nextStatusFor(selected) && (
                  <Button
                    disabled={move.isPending}
                    onClick={() =>
                      move.mutate({ id: selected.id, status: nextStatusFor(selected)! })
                    }
                  >
                    Avançar para {restaurantOrderStatusLabel(nextStatusFor(selected)!)}
                  </Button>
                )}
                {!["entregue", "cancelado"].includes(selected.status) && (
                  <Button
                    variant="destructive"
                    disabled={
                      move.isPending || Boolean(selected.external_payload?.pendingCancellation)
                    }
                    onClick={() => void beginCancellation(selected)}
                  >
                    {selected.external_payload?.pendingCancellation
                      ? "Aguardando iFood"
                      : "Cancelar pedido"}
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!open && !move.isPending) setCancelTarget(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Solicitar cancelamento no iFood</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-950">
              Pedido #{cancelTarget ? orderNumber(cancelTarget) : ""}. O iFood analisará a
              solicitação; o cancelamento só será concluído quando a confirmação oficial chegar.
            </div>
            <div className="space-y-2">
              <span className="text-sm font-medium">Motivo autorizado pelo iFood</span>
              <Select
                value={cancellationReason}
                onValueChange={setCancellationReason}
                disabled={loadingCancellation || move.isPending}
              >
                <SelectTrigger>
                  <SelectValue
                    placeholder={loadingCancellation ? "Consultando o iFood…" : "Escolha o motivo"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {cancellationReasons.map((reason) => (
                    <SelectItem key={reason.code} value={reason.code}>
                      {reason.description}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={move.isPending}
                onClick={() => setCancelTarget(null)}
              >
                Voltar
              </Button>
              <Button
                variant="destructive"
                disabled={
                  !cancelTarget || !cancellationReason || loadingCancellation || move.isPending
                }
                onClick={() => {
                  if (!cancelTarget) return;
                  move.mutate({
                    id: cancelTarget.id,
                    status: "cancelado",
                    ifoodCancellationReason: cancellationReason,
                  });
                }}
              >
                {move.isPending ? "Enviando…" : "Solicitar ao iFood"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
