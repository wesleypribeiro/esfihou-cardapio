import { caminho } from "@/lib/base-path";
/* eslint-disable @typescript-eslint/no-explicit-any -- Kitchen snapshots include every order channel. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BellRing,
  ChevronLeft,
  Clock3,
  Maximize2,
  Printer,
  Settings2,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  defaultKitchenPrinterSettings,
  loadKitchenPrinterSettings,
  printKitchenOrder,
  saveKitchenPrinterSettings,
  type KitchenPrinterSettings,
} from "@/lib/kitchen-print";
import { updateRestaurantOrderStatus } from "@/lib/order.functions";
import {
  nextRestaurantOrderStatus,
  type RestaurantOrderStatus,
  type RestaurantOrderType,
} from "@/lib/order-status";

export const Route = createFileRoute("/app/cozinha")({ component: KitchenDisplay });

type KitchenOrder = {
  service_label?: string | null;
  id: string;
  customer_name: string;
  customer_address: { line?: string } | null;
  status: RestaurantOrderStatus;
  type: RestaurantOrderType;
  source: string;
  external_payload: any;
  notes: string | null;
  scheduled_for: string | null;
  created_at: string;
  total: number;
  order_item: Array<{
    id: string;
    name: string;
    qty: number;
    total: number;
    extras: Array<{ name: string; qty?: number }> | null;
    notes: string | null;
  }>;
};

const COLUMNS: Array<{
  id: "novo" | "preparo" | "pronto";
  label: string;
  color: string;
}> = [
  { id: "novo", label: "Novos", color: "border-rose-500 bg-rose-50/60" },
  { id: "preparo", label: "Em preparo", color: "border-amber-500 bg-amber-50/60" },
  { id: "pronto", label: "Prontos", color: "border-emerald-500 bg-emerald-50/60" },
];

function orderNumber(order: KitchenOrder) {
  return String(order.external_payload?.integration?.displayId || order.id.slice(0, 8))
    .trim()
    .toUpperCase();
}

function nextKitchenStatus(order: KitchenOrder) {
  const next = nextRestaurantOrderStatus(order.status, order.type);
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

function elapsed(createdAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 60_000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}min`;
}

function playAlert() {
  try {
    const audio = new AudioContext();
    [0, 0.2].forEach((offset) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.frequency.value = 920;
      gain.gain.setValueAtTime(0.16, audio.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + offset + 0.16);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(audio.currentTime + offset);
      oscillator.stop(audio.currentTime + offset + 0.16);
    });
  } catch {
    // Browser audio is enabled after the operator clicks "Ativar som".
  }
}

function KitchenDisplay() {
  const { companyId, membership } = useAuth();
  const queryClient = useQueryClient();
  const updateStatus = useServerFn(updateRestaurantOrderStatus);
  const [now, setNow] = useState(Date.now());
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [printer, setPrinter] = useState<KitchenPrinterSettings>(defaultKitchenPrinterSettings);
  const previousOrders = useRef<Map<string, RestaurantOrderStatus> | null>(null);
  const companyName = membership?.company?.name || "FoodControl";

  useEffect(() => {
    if (companyId) setPrinter(loadKitchenPrinterSettings(companyId));
  }, [companyId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["kitchen-live-orders", companyId],
    enabled: !!companyId,
    refetchInterval: 5_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("order")
        .select(
          "id,customer_name,customer_address,status,type,source,service_label,external_payload,notes,scheduled_for,created_at,total,order_item(id,name,qty,total,extras,notes)",
        )
        .eq("company_id", companyId)
        .in("status", ["novo", "preparo", "pronto"])
        .order("created_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      return (data || []) as KitchenOrder[];
    },
  });

  useEffect(() => {
    const current = new Map(orders.map((order) => [order.id, order.status]));
    const previous = previousOrders.current;
    if (previous) {
      const arrivals = orders.filter((order) => {
        const oldStatus = previous.get(order.id);
        return printer.printOn === "novo"
          ? !oldStatus && order.status === "novo"
          : oldStatus !== "preparo" && order.status === "preparo";
      });
      if (arrivals.length && soundEnabled) playAlert();
      if (printer.autoPrint) {
        arrivals.forEach((order) => printKitchenOrder(order, companyName, printer));
      }
    }
    previousOrders.current = current;
  }, [orders, printer, soundEnabled, companyName]);

  const advance = useMutation({
    mutationFn: (order: KitchenOrder) => {
      const next = nextKitchenStatus(order);
      if (!next) throw new Error("Este pedido não possui uma próxima etapa.");
      return updateStatus({ data: { orderId: order.id, status: next } });
    },
    onSuccess: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ["kitchen-live-orders"] }),
        queryClient.invalidateQueries({ queryKey: ["orders-v2"] }),
      ]);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function savePrinter() {
    if (!companyId) return;
    saveKitchenPrinterSettings(companyId, printer);
    setSettingsOpen(false);
    toast.success("Configuração desta estação salva.");
  }

  return (
    <div className="min-h-screen bg-zinc-950 p-3 text-white sm:p-5">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900 px-4 py-3">
        <div>
          <div className="text-xl font-black tracking-tight sm:text-2xl">Modo Cozinha</div>
          <div className="text-xs text-zinc-400">
            {companyName} · atualiza a cada 5 segundos · {orders.length} pedido(s) na fila
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="secondary">
            <a href={caminho("/app/pedidos")}>
              <ChevronLeft className="mr-2 h-4 w-4" /> Painel
            </a>
          </Button>
          <Button
            size="sm"
            variant={soundEnabled ? "default" : "secondary"}
            onClick={() => {
              setSoundEnabled((value) => !value);
              if (!soundEnabled) playAlert();
            }}
          >
            {soundEnabled ? (
              <Volume2 className="mr-2 h-4 w-4" />
            ) : (
              <BellRing className="mr-2 h-4 w-4" />
            )}
            {soundEnabled ? "Som ativo" : "Ativar som"}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setSettingsOpen(true)}>
            <Settings2 className="mr-2 h-4 w-4" /> Impressora
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => void document.documentElement.requestFullscreen?.()}
          >
            <Maximize2 className="mr-2 h-4 w-4" /> Tela cheia
          </Button>
        </div>
      </header>

      {isLoading ? (
        <div className="grid min-h-[60vh] place-items-center text-zinc-400">
          Carregando cozinha…
        </div>
      ) : (
        <div className="grid min-w-0 gap-3 lg:grid-cols-3">
          {COLUMNS.map((column) => {
            const list = orders.filter((order) => order.status === column.id);
            return (
              <section key={column.id} className={`rounded-2xl border-t-4 p-3 ${column.color}`}>
                <div className="mb-3 flex items-center text-zinc-950">
                  <h2 className="text-lg font-black uppercase tracking-wide">{column.label}</h2>
                  <Badge className="ml-auto bg-zinc-950 text-white">{list.length}</Badge>
                </div>
                <div className="grid gap-3 xl:grid-cols-2">
                  {list.map((order) => (
                    <Card
                      key={order.id}
                      className="overflow-hidden border-2 border-zinc-300 bg-white text-zinc-950 shadow-lg"
                    >
                      <div className="flex items-center justify-between border-b-2 border-zinc-200 p-3">
                        <div>
                          <div className="text-2xl font-black">#{orderNumber(order)}</div>
                          <div className="text-xs font-bold uppercase text-zinc-500">
                            {order.source === "ifood"
                              ? "iFood"
                              : order.type === "dine_in"
                                ? (order.service_label ?? "Salão")
                                : order.type === "delivery"
                                  ? "Entrega"
                                  : order.type === "pickup"
                                    ? "Retirada"
                                    : "Balcão"}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 text-sm font-bold text-zinc-600">
                          <Clock3 className="h-4 w-4" /> {elapsed(order.created_at, now)}
                        </div>
                      </div>
                      <div className="p-3">
                        <div className="mb-3 font-bold">{order.customer_name}</div>
                        {order.external_payload?.delivery?.pickupCode && (
                          <div className="mb-3 rounded-lg border-2 border-zinc-950 bg-zinc-100 p-2 text-center">
                            <div className="text-[10px] font-bold uppercase text-zinc-500">
                              Código de coleta
                            </div>
                            <div className="text-2xl font-black tracking-widest">
                              {order.external_payload.delivery.pickupCode}
                            </div>
                          </div>
                        )}
                        <div className="space-y-3">
                          {order.order_item.map((item) => (
                            <div
                              key={item.id}
                              className="border-b border-dashed border-zinc-300 pb-2 last:border-0"
                            >
                              <div className="text-base font-black">
                                {item.qty}× {item.name}
                              </div>
                              {!!item.extras?.length && (
                                <div className="mt-1 pl-4 text-sm text-zinc-700">
                                  {item.extras.map((extra) => (
                                    <div key={`${item.id}-${extra.name}`}>
                                      + {extra.qty || 1}× {extra.name}
                                    </div>
                                  ))}
                                </div>
                              )}
                              {item.notes && (
                                <div className="mt-2 rounded-lg bg-amber-100 p-2 text-sm font-bold text-amber-950">
                                  OBS: {item.notes}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                        {order.notes && (
                          <div className="mt-3 rounded-lg border-2 border-red-500 bg-red-50 p-2 text-sm font-black text-red-950">
                            OBSERVAÇÃO: {order.notes}
                          </div>
                        )}
                        <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
                          <Button
                            size="icon"
                            variant="outline"
                            aria-label={`Imprimir pedido ${orderNumber(order)}`}
                            onClick={() => printKitchenOrder(order, companyName, printer)}
                          >
                            <Printer className="h-4 w-4" />
                          </Button>
                          {nextKitchenStatus(order) && (
                            <Button
                              disabled={advance.isPending}
                              onClick={() => advance.mutate(order)}
                            >
                              Avançar pedido <ArrowRight className="ml-2 h-4 w-4" />
                            </Button>
                          )}
                          {!nextKitchenStatus(order) && order.source === "ifood" && (
                            <div className="flex items-center justify-center rounded-md bg-orange-100 px-3 text-center text-xs font-bold text-orange-900">
                              Aguardando atualização do iFood
                            </div>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))}
                  {list.length === 0 && (
                    <div className="rounded-xl border-2 border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 xl:col-span-2">
                      Nenhum pedido nesta etapa
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-lg text-zinc-950">
          <DialogHeader>
            <DialogTitle>Impressora desta estação</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
              A escolha da impressora é feita na janela do navegador e fica salva neste computador.
              Para impressão silenciosa, use o Chrome em modo quiosque de impressão.
            </div>
            <div className="space-y-2">
              <Label>Nome da estação</Label>
              <Input
                value={printer.stationName}
                maxLength={40}
                onChange={(event) => setPrinter({ ...printer, stationName: event.target.value })}
                placeholder="Cozinha principal"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Largura do papel</Label>
                <Select
                  value={printer.paperWidth}
                  onValueChange={(value: "58" | "80") =>
                    setPrinter({ ...printer, paperWidth: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="80">80 mm</SelectItem>
                    <SelectItem value="58">58 mm</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Quantidade de vias</Label>
                <Select
                  value={String(printer.copies)}
                  onValueChange={(value) =>
                    setPrinter({ ...printer, copies: Number(value) as 1 | 2 | 3 })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1 via</SelectItem>
                    <SelectItem value="2">2 vias</SelectItem>
                    <SelectItem value="3">3 vias</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <div className="text-sm font-semibold">Mostrar valores na comanda</div>
                <div className="text-xs text-muted-foreground">Desative para a via da cozinha.</div>
              </div>
              <Switch
                checked={printer.includePrices}
                onCheckedChange={(checked) => setPrinter({ ...printer, includePrices: checked })}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border p-3">
              <div>
                <div className="text-sm font-semibold">Abrir impressão automaticamente</div>
                <div className="text-xs text-muted-foreground">Nesta tela e neste dispositivo.</div>
              </div>
              <Switch
                checked={printer.autoPrint}
                onCheckedChange={(checked) => setPrinter({ ...printer, autoPrint: checked })}
              />
            </div>
            {printer.autoPrint && (
              <div className="space-y-2">
                <Label>Imprimir quando</Label>
                <Select
                  value={printer.printOn}
                  onValueChange={(value: "novo" | "preparo") =>
                    setPrinter({ ...printer, printOn: value })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="novo">O pedido entrar</SelectItem>
                    <SelectItem value="preparo">O pedido for aceito</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  printKitchenOrder(
                    {
                      id: "teste-impressao",
                      customer_name: "Pedido de teste",
                      customer_address: { line: "Balcão" },
                      status: "novo",
                      type: "counter",
                      source: "teste",
                      external_payload: null,
                      notes: "Conferir corte, margens e legibilidade.",
                      created_at: new Date().toISOString(),
                      total: 35.9,
                      order_item: [
                        {
                          id: "1",
                          name: "X-Burger",
                          qty: 2,
                          total: 31.8,
                          extras: [{ name: "Bacon", qty: 1 }],
                          notes: "Sem cebola",
                        },
                        {
                          id: "2",
                          name: "Refrigerante",
                          qty: 1,
                          total: 4.1,
                          extras: [],
                          notes: null,
                        },
                      ],
                    },
                    companyName,
                    printer,
                  )
                }
              >
                <Printer className="mr-2 h-4 w-4" /> Imprimir teste
              </Button>
              <Button onClick={savePrinter}>Salvar nesta estação</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
