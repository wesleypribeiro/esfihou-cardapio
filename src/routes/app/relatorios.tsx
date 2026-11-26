/* eslint-disable @typescript-eslint/no-explicit-any -- Feedback fields are added by the isolated migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { brl } from "@/lib/format";
import { subDays, format } from "date-fns";

export const Route = createFileRoute("/app/relatorios")({ component: Page });

function Page() {
  const { companyId } = useAuth();
  const { data } = useQuery({
    queryKey: ["rel_orders", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const since = subDays(new Date(), 30).toISOString();
      const [ordersResult, feedbackResult] = await Promise.all([
        supabase
          .from("order")
          .select("total,created_at,status")
          .eq("company_id", companyId!)
          .gte("created_at", since),
        (supabase as any)
          .from("order_feedback")
          .select("rating,would_order_again,comment,created_at")
          .eq("company_id", companyId!)
          .gte("created_at", since)
          .order("created_at", { ascending: false }),
      ]);
      if (ordersResult.error) throw ordersResult.error;
      if (feedbackResult.error) throw feedbackResult.error;
      return { orders: ordersResult.data ?? [], feedback: feedbackResult.data ?? [] };
    },
  });
  const orders = (data?.orders ?? []).filter((order) => order.status !== "cancelado");
  const feedback = data?.feedback ?? [];

  const real = Array.from({ length: 30 }).map((_, i) => {
    const d = subDays(new Date(), 29 - i);
    const key = format(d, "yyyy-MM-dd");
    const list = orders.filter((o) => o.created_at?.startsWith(key));
    return {
      label: format(d, "dd/MM"),
      orders: list.length,
      revenue: list.reduce((s, o) => s + Number(o.total), 0),
    };
  });
  const hourly = Array.from({ length: 24 }).map((_, hour) => ({
    hour: `${hour}h`,
    orders: orders.filter((order) => new Date(order.created_at).getHours() === hour).length,
  }));
  const averageRating = feedback.length
    ? feedback.reduce((sum: number, entry: { rating: number }) => sum + Number(entry.rating), 0) /
      feedback.length
    : null;
  const wouldOrderAgain = feedback.length
    ? Math.round(
        (feedback.filter((entry: { would_order_again: boolean }) => entry.would_order_again)
          .length /
          feedback.length) *
          100,
      )
    : null;
  const ratingDistribution = [1, 2, 3, 4, 5].map((rating) => ({
    rating: `${rating}★`,
    respostas: feedback.filter((entry: { rating: number }) => Number(entry.rating) === rating)
      .length,
  }));

  return (
    <div className="space-y-6">
      <PageHeader title="Relatórios" description="Pedidos e satisfação reais dos últimos 30 dias" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <KpiCard label="Pedidos" value={orders.length} />
        <KpiCard
          label="Faturamento"
          value={brl(orders.reduce((sum, order) => sum + Number(order.total), 0))}
        />
        <KpiCard
          label="Nota média"
          value={averageRating == null ? "—" : `${averageRating.toFixed(1)}/5`}
        />
        <KpiCard
          label="Pediriam novamente"
          value={wouldOrderAgain == null ? "—" : `${wouldOrderAgain}%`}
        />
      </div>
      <Card className="p-5">
        <h3 className="font-semibold mb-3">Faturamento diário</h3>
        <div className="h-64">
          <ResponsiveContainer>
            <LineChart data={real}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" />
              <YAxis />
              <Tooltip formatter={(v: number) => brl(v)} />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="var(--chart-1)"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <Card className="p-5">
        <h3 className="font-semibold mb-3">Pedidos por hora — últimos 30 dias</h3>
        <div className="h-56">
          <ResponsiveContainer>
            <BarChart data={hourly}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="hour" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="orders" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[.8fr_1.2fr]">
        <Card className="p-5">
          <h3 className="font-semibold mb-3">Notas recebidas</h3>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={ratingDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="rating" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="respostas" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold mb-3">Comentários recentes</h3>
          <div className="space-y-2">
            {feedback
              .filter((entry: { comment: string | null }) => entry.comment)
              .slice(0, 6)
              .map(
                (entry: { rating: number; comment: string; created_at: string }, index: number) => (
                  <div
                    key={`${entry.created_at}-${index}`}
                    className="rounded-lg border p-3 text-sm"
                  >
                    <div className="font-medium text-amber-600">
                      {"★".repeat(Number(entry.rating))}
                    </div>
                    <p className="mt-1 text-muted-foreground">{entry.comment}</p>
                  </div>
                ),
              )}
            {feedback.filter((entry: { comment: string | null }) => entry.comment).length === 0 && (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Nenhum comentário recebido ainda.
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
