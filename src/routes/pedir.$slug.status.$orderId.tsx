import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { brl } from "@/lib/format";
import { orderPaymentLabel } from "@/lib/order-status";
import {
  CheckCircle2,
  Circle,
  Clock,
  ChefHat,
  PackageCheck,
  Bike,
  Home as HomeIcon,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { BASE_PATH, caminho } from "@/lib/base-path";

export const Route = createFileRoute("/pedir/$slug/status/$orderId")({
  head: () => ({ meta: [{ title: "Acompanhar pedido" }] }),
  component: Page,
});

const DELIVERY_STEPS = [
  { key: "novo", label: "Recebido", icon: CheckCircle2 },
  { key: "preparo", label: "Preparando", icon: ChefHat },
  { key: "pronto", label: "Pronto", icon: PackageCheck },
  { key: "saiu", label: "Saiu para entrega", icon: Bike },
  { key: "entregue", label: "Entregue", icon: HomeIcon },
];

const PICKUP_STEPS = [
  { key: "novo", label: "Recebido", icon: CheckCircle2 },
  { key: "preparo", label: "Preparando", icon: ChefHat },
  { key: "pronto", label: "Pronto para retirada", icon: PackageCheck },
  { key: "entregue", label: "Retirado", icon: HomeIcon },
];

type TrackingPayload = {
  restaurant: {
    name: string;
    color: string;
    logoUrl: string | null;
    satisfactionEnabled: boolean;
  };
  feedbackSubmitted: boolean;
  order: {
    id: string;
    status: string;
    total: number;
    subtotal: number;
    delivery_fee: number;
    discount: number;
    cashback_earned: number;
    cashback_redeemed: number;
    payment_method: string | null;
    payment_change_for: number | null;
    scheduled_for: string | null;
    eta_minutes: number | null;
    created_at: string;
    type: "delivery" | "pickup";
    order_item: Array<{
      name: string;
      qty: number;
      total: number;
      extras: Array<{ name: string; qty?: number }> | null;
    }>;
  };
};

function Page() {
  const { slug, orderId } = Route.useParams();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [wouldOrderAgain, setWouldOrderAgain] = useState(true);
  const [feedbackSent, setFeedbackSent] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["pub_order", slug, orderId],
    refetchInterval: 10000,
    queryFn: async () => {
      const params = new URLSearchParams({ slug, orderId });
      const response = await fetch(caminho(`/api/public/order-status?${params.toString()}`), {
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => ({}))) as TrackingPayload & {
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error || "Não foi possível consultar o pedido.");
      return payload;
    },
    retry: false,
  });
  const order = data?.order;
  const items = order?.order_item ?? [];
  const steps = order?.type === "pickup" ? PICKUP_STEPS : DELIVERY_STEPS;
  const currentIdx = steps.findIndex((s) => s.key === order?.status);
  const cancelled = order?.status === "cancelado";
  const sendFeedback = useMutation({
    mutationFn: async () => {
      if (rating < 1) throw new Error("Escolha de 1 a 5 estrelas.");
      const response = await fetch(caminho("/api/public/feedback"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, orderId, rating, comment, wouldOrderAgain }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (!response.ok || !result.ok)
        throw new Error(result.error || "Não foi possível enviar sua opinião.");
    },
    onSuccess: () => {
      setFeedbackSent(true);
      toast.success("Obrigado pela sua opinião!");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="min-h-screen bg-surface">
      <header
        className="bg-primary px-6 py-8 text-white"
        style={{ backgroundColor: data?.restaurant.color || undefined }}
      >
        <div className="mx-auto max-w-3xl">
          <div className="flex items-center gap-3">
            {data?.restaurant.logoUrl && (
              <img
                src={data.restaurant.logoUrl}
                alt={data.restaurant.name}
                className="h-11 w-11 rounded-lg border border-white/30 object-cover"
              />
            )}
            <div>
              <div className="text-sm opacity-90">{data?.restaurant.name}</div>
              <h1 className="text-2xl font-bold">Acompanhar pedido</h1>
            </div>
          </div>
          <p className="text-sm opacity-90 mt-1">#{orderId.slice(0, 8).toUpperCase()}</p>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-6 space-y-6">
        <Card className="p-6">
          {isLoading ? (
            <p className="text-muted-foreground text-sm">Carregando…</p>
          ) : isError || !order ? (
            <p className="text-destructive text-sm">
              Não foi possível encontrar este pedido. Confira se o link está completo.
            </p>
          ) : cancelled ? (
            <div className="text-destructive font-semibold">Pedido cancelado pelo restaurante.</div>
          ) : (
            <>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock className="h-4 w-4" />
                Atualiza automaticamente a cada 10s
              </div>
              <ol className="mt-6 space-y-4">
                {steps.map((s, i) => {
                  const done = i <= currentIdx;
                  const active = i === currentIdx;
                  const Icon = done ? s.icon : Circle;
                  return (
                    <li key={s.key} className="flex items-center gap-3">
                      <span
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-full ${done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span
                        className={`font-medium ${active ? "text-primary" : done ? "" : "text-muted-foreground"}`}
                      >
                        {s.label}
                      </span>
                      {active && (
                        <span className="text-xs text-primary ml-auto">
                          {i === steps.length - 1 ? "concluído" : "em andamento"}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {order.eta_minutes && currentIdx < steps.length - 1 && (
                <p className="mt-6 text-sm text-muted-foreground">
                  Previsão: ~{order.eta_minutes} minutos
                </p>
              )}
            </>
          )}
        </Card>

        {order && (
          <Card className="p-6">
            <h2 className="font-semibold mb-3">Resumo do pedido</h2>
            <div className="text-sm space-y-1">
              {items.map((it, idx) => (
                <div key={idx} className="flex justify-between gap-3">
                  <span className="min-w-0">
                    <span>
                      {it.qty}× {it.name}
                    </span>
                    {!!it.extras?.length && (
                      <span className="block text-xs text-muted-foreground">
                        + {it.extras.map((extra) => `${extra.qty || 1}× ${extra.name}`).join(", ")}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0">{brl(Number(it.total))}</span>
                </div>
              ))}
            </div>
            <div className="border-t mt-3 pt-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{brl(Number(order.subtotal))}</span>
              </div>
              <div className="flex justify-between">
                <span>Entrega</span>
                <span>{brl(Number(order.delivery_fee))}</span>
              </div>
              {Number(order.discount) - Number(order.cashback_redeemed) > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Desconto</span>
                  <span>- {brl(Number(order.discount) - Number(order.cashback_redeemed))}</span>
                </div>
              )}
              {Number(order.cashback_redeemed) > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Cashback usado</span>
                  <span>- {brl(Number(order.cashback_redeemed))}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base pt-1">
                <span>Total</span>
                <span>{brl(Number(order.total))}</span>
              </div>
              <div className="flex justify-between text-muted-foreground pt-1">
                <span>Pagamento</span>
                <span>{orderPaymentLabel(order.payment_method)}</span>
              </div>
              {order.payment_change_for && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Troco para</span>
                  <span>{brl(Number(order.payment_change_for))}</span>
                </div>
              )}
              {order.scheduled_for && (
                <div className="flex justify-between text-muted-foreground">
                  <span>Agendado para</span>
                  <span>{new Date(order.scheduled_for).toLocaleString("pt-BR")}</span>
                </div>
              )}
              {Number(order.cashback_earned) > 0 && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
                  {order.status === "entregue" ? "Cashback recebido" : "Cashback após a entrega"}:{" "}
                  <strong>{brl(Number(order.cashback_earned))}</strong>
                </div>
              )}
            </div>
          </Card>
        )}

        {order?.status === "entregue" && data?.restaurant.satisfactionEnabled && (
          <Card className="p-6">
            {data.feedbackSubmitted || feedbackSent ? (
              <div className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <h2 className="mt-3 font-semibold">Obrigado pela avaliação</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Sua resposta ajuda o restaurante a melhorar.
                </p>
              </div>
            ) : (
              <div>
                <h2 className="text-lg font-semibold">Como foi seu pedido?</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Avalie a experiência. Leva menos de um minuto.
                </p>
                <div className="mt-4 flex gap-2" aria-label="Nota de 1 a 5 estrelas">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={`${value} estrela${value === 1 ? "" : "s"}`}
                      className="rounded-lg p-1 transition hover:scale-110 focus:outline-none focus:ring-2 focus:ring-primary"
                      onClick={() => setRating(value)}
                    >
                      <Star
                        className={`h-8 w-8 ${value <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`}
                      />
                    </button>
                  ))}
                </div>
                <div className="mt-4">
                  <div className="text-sm font-medium">Pediria novamente?</div>
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={wouldOrderAgain ? "default" : "outline"}
                      onClick={() => setWouldOrderAgain(true)}
                    >
                      Sim
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={!wouldOrderAgain ? "default" : "outline"}
                      onClick={() => setWouldOrderAgain(false)}
                    >
                      Não
                    </Button>
                  </div>
                </div>
                <Textarea
                  className="mt-4"
                  rows={3}
                  maxLength={500}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Conte o que foi bom ou o que pode melhorar (opcional)"
                />
                <Button
                  className="mt-4 w-full"
                  disabled={rating < 1 || sendFeedback.isPending}
                  onClick={() => sendFeedback.mutate()}
                >
                  {sendFeedback.isPending ? "Enviando…" : "Enviar avaliação"}
                </Button>
              </div>
            )}
          </Card>
        )}

        <Button asChild variant="outline" className="w-full">
          <Link to="/pedir/$slug" params={{ slug }}>
            Voltar ao cardápio
          </Link>
        </Button>
      </div>
    </div>
  );
}
