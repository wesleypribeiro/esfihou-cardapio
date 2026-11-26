/* eslint-disable @typescript-eslint/no-explicit-any -- Growth schema is added by the isolated migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { subDays } from "date-fns";
import { AlertTriangle, ArrowUpRight, CheckCircle2, Lightbulb, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  buildGrowthSnapshot,
  type GrowthCustomer,
  type GrowthFeedback,
  type GrowthItem,
  type GrowthOrder,
  type GrowthRecommendation,
} from "@/lib/growth-insights";
import { brl } from "@/lib/format";

export const Route = createFileRoute("/app/ai-growth")({ component: GrowthPage });

const TONE = {
  positive: {
    icon: CheckCircle2,
    badge: "Bom sinal",
    className: "border-emerald-200 bg-emerald-50/60",
    iconClass: "text-emerald-600",
  },
  attention: {
    icon: AlertTriangle,
    badge: "Atenção",
    className: "border-amber-200 bg-amber-50/60",
    iconClass: "text-amber-600",
  },
  opportunity: {
    icon: Lightbulb,
    badge: "Oportunidade",
    className: "border-blue-200 bg-blue-50/60",
    iconClass: "text-blue-600",
  },
} satisfies Record<
  GrowthRecommendation["tone"],
  {
    icon: typeof CheckCircle2;
    badge: string;
    className: string;
    iconClass: string;
  }
>;

function GrowthPage() {
  const { companyId } = useAuth();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["growth-snapshot", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const since = subDays(new Date(), 90).toISOString();
      const db = supabase as any;
      const [ordersResult, itemsResult, customersResult, feedbackResult, couponsResult] =
        await Promise.all([
          db
            .from("order")
            .select("total,status,created_at,customer_id")
            .eq("company_id", companyId)
            .gte("created_at", since),
          db
            .from("order_item")
            .select("name,qty,order:order!inner(company_id,created_at,status)")
            .eq("order.company_id", companyId)
            .neq("order.status", "cancelado")
            .gte("order.created_at", since),
          db
            .from("customer")
            .select("total_orders,total_spent,last_order_at,status")
            .eq("company_id", companyId),
          db
            .from("order_feedback")
            .select("rating,would_order_again")
            .eq("company_id", companyId)
            .gte("created_at", since),
          db.from("coupon").select("id,ends_at").eq("company_id", companyId).eq("active", true),
        ]);
      const failed = [
        ordersResult,
        itemsResult,
        customersResult,
        feedbackResult,
        couponsResult,
      ].find((result) => result.error)?.error;
      if (failed) throw failed;
      const activeCoupons = (couponsResult.data ?? []).filter(
        (coupon: { ends_at: string | null }) =>
          !coupon.ends_at || new Date(coupon.ends_at).getTime() > Date.now(),
      ).length;
      return buildGrowthSnapshot({
        orders: (ordersResult.data ?? []) as GrowthOrder[],
        items: (itemsResult.data ?? []) as GrowthItem[],
        customers: (customersResult.data ?? []) as GrowthCustomer[],
        feedback: (feedbackResult.data ?? []) as GrowthFeedback[],
        activeCoupons,
      });
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Crescimento"
        description="Oportunidades calculadas com os dados reais do restaurante"
        actions={
          <Badge variant="outline" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" /> Sem números inventados
          </Badge>
        }
      />

      {isError ? (
        <Card className="border-destructive/30 p-6 text-sm text-destructive">
          Não foi possível calcular os insights agora. Tente novamente em instantes.
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
            <KpiCard label="Receita 7 dias" value={brl(data?.revenue7d ?? 0)} />
            <KpiCard label="Pedidos 7 dias" value={data?.orders7d ?? 0} />
            <KpiCard label="Ticket médio" value={brl(data?.averageTicket ?? 0)} />
            <KpiCard label="Clientes recorrentes" value={`${data?.repeatRate ?? 0}%`} />
            <KpiCard label="Inativos 30+ dias" value={data?.inactiveCustomers ?? 0} />
            <KpiCard
              label="Satisfação"
              value={data?.averageRating == null ? "—" : `${data.averageRating.toFixed(1)}/5`}
              hint={
                data?.wouldOrderAgainRate == null
                  ? "Aguardando respostas"
                  : `${data.wouldOrderAgainRate}% pediriam novamente`
              }
            />
          </div>

          <Card className="overflow-hidden">
            <div className="border-b bg-gradient-to-r from-primary/10 via-background to-background p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-primary">Pulso da semana</div>
                  <h2 className="mt-1 text-2xl font-bold">
                    {data?.revenueDelta == null
                      ? "Primeira base em formação"
                      : data.revenueDelta >= 0
                        ? `${data.revenueDelta}% acima da semana anterior`
                        : `${Math.abs(data.revenueDelta)}% abaixo da semana anterior`}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                    A leitura compara períodos equivalentes e desconsidera pedidos cancelados.
                  </p>
                </div>
                <div className="rounded-xl border bg-background px-4 py-3 text-right">
                  <div className="text-xs uppercase tracking-wide text-muted-foreground">
                    Semana anterior
                  </div>
                  <div className="mt-1 text-xl font-bold">{brl(data?.previousRevenue7d ?? 0)}</div>
                </div>
              </div>
            </div>
          </Card>

          <div>
            <div className="mb-3 flex items-center gap-2">
              <Lightbulb className="h-5 w-5 text-primary" />
              <h2 className="text-lg font-semibold">Próximas ações recomendadas</h2>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {(data?.recommendations ?? []).map((recommendation) => {
                const tone = TONE[recommendation.tone];
                const Icon = tone.icon;
                return (
                  <Card key={recommendation.title} className={`p-5 ${tone.className}`}>
                    <div className="flex items-start gap-3">
                      <span className="rounded-xl bg-background p-2 shadow-sm">
                        <Icon className={`h-5 w-5 ${tone.iconClass}`} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Badge variant="secondary" className="mb-2">
                          {tone.badge}
                        </Badge>
                        <h3 className="font-semibold">{recommendation.title}</h3>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {recommendation.description}
                        </p>
                        <Button asChild variant="outline" size="sm" className="mt-4 bg-background">
                          <a href={recommendation.actionHref}>
                            {recommendation.actionLabel}
                            <ArrowUpRight className="ml-2 h-3.5 w-3.5" />
                          </a>
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
              {!isLoading && (data?.recommendations.length ?? 0) === 0 && (
                <Card className="p-8 text-center text-sm text-muted-foreground lg:col-span-2">
                  Os insights aparecerão conforme os pedidos e avaliações forem chegando.
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
