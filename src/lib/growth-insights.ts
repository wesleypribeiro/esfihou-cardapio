export type GrowthOrder = {
  total: number | null;
  status: string;
  created_at: string;
  customer_id: string | null;
};

export type GrowthCustomer = {
  total_orders: number;
  total_spent: number;
  last_order_at: string | null;
  status: string;
};

export type GrowthItem = { name: string; qty: number };
export type GrowthFeedback = { rating: number; would_order_again: boolean };

export type GrowthRecommendation = {
  tone: "positive" | "attention" | "opportunity";
  title: string;
  description: string;
  actionHref: string;
  actionLabel: string;
};

export type GrowthSnapshot = {
  revenue7d: number;
  previousRevenue7d: number;
  revenueDelta: number | null;
  orders7d: number;
  averageTicket: number;
  repeatRate: number;
  inactiveCustomers: number;
  averageRating: number | null;
  wouldOrderAgainRate: number | null;
  topItem: { name: string; qty: number } | null;
  recommendations: GrowthRecommendation[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

function validOrders(orders: GrowthOrder[]) {
  return orders.filter((order) => order.status !== "cancelado");
}

export function buildGrowthSnapshot({
  orders,
  customers,
  items,
  feedback,
  activeCoupons,
  now = new Date(),
}: {
  orders: GrowthOrder[];
  customers: GrowthCustomer[];
  items: GrowthItem[];
  feedback: GrowthFeedback[];
  activeCoupons: number;
  now?: Date;
}): GrowthSnapshot {
  const nowMs = now.getTime();
  const currentStart = nowMs - 7 * DAY_MS;
  const previousStart = nowMs - 14 * DAY_MS;
  const accepted = validOrders(orders);
  const current = accepted.filter((order) => new Date(order.created_at).getTime() >= currentStart);
  const previous = accepted.filter((order) => {
    const created = new Date(order.created_at).getTime();
    return created >= previousStart && created < currentStart;
  });
  const revenue7d = current.reduce((sum, order) => sum + Number(order.total ?? 0), 0);
  const previousRevenue7d = previous.reduce((sum, order) => sum + Number(order.total ?? 0), 0);
  const revenueDelta =
    previousRevenue7d > 0
      ? Math.round(((revenue7d - previousRevenue7d) / previousRevenue7d) * 100)
      : null;
  const repeatCustomers = customers.filter((customer) => customer.total_orders >= 2).length;
  const inactiveCustomers = customers.filter((customer) => {
    if (customer.status !== "active" || !customer.last_order_at) return false;
    return nowMs - new Date(customer.last_order_at).getTime() >= 30 * DAY_MS;
  }).length;
  const averageRating = feedback.length
    ? feedback.reduce((sum, entry) => sum + Number(entry.rating), 0) / feedback.length
    : null;
  const wouldOrderAgainRate = feedback.length
    ? Math.round(
        (feedback.filter((entry) => entry.would_order_again).length / feedback.length) * 100,
      )
    : null;
  const itemTotals = new Map<string, number>();
  items.forEach((item) => itemTotals.set(item.name, (itemTotals.get(item.name) ?? 0) + item.qty));
  const topItemEntry = [...itemTotals.entries()].sort((a, b) => b[1] - a[1])[0];
  const topItem = topItemEntry ? { name: topItemEntry[0], qty: topItemEntry[1] } : null;
  const recommendations: GrowthRecommendation[] = [];

  if (orders.length === 0) {
    recommendations.push({
      tone: "opportunity",
      title: "Coloque o cardápio para circular",
      description: "Baixe o QR Code e compartilhe o link próprio para começar a formar sua base.",
      actionHref: "/app/configuracoes",
      actionLabel: "Abrir link e QR Code",
    });
  } else {
    if (revenueDelta !== null && revenueDelta <= -10) {
      recommendations.push({
        tone: "attention",
        title: `Receita caiu ${Math.abs(revenueDelta)}% na semana`,
        description: "Ative uma oferta com prazo curto e destaque o item de maior saída.",
        actionHref: "/app/promocoes",
        actionLabel: "Criar promoção",
      });
    } else if (revenueDelta !== null && revenueDelta >= 10) {
      recommendations.push({
        tone: "positive",
        title: `Receita cresceu ${revenueDelta}% na semana`,
        description: "Mantenha a operação consistente e use o campeão de vendas como âncora.",
        actionHref: "/app/cardapio",
        actionLabel: "Revisar destaques",
      });
    }
    if (activeCoupons === 0) {
      recommendations.push({
        tone: "opportunity",
        title: "Nenhum cupom ativo",
        description: "Crie um benefício com pedido mínimo para incentivar uma nova compra.",
        actionHref: "/app/promocoes",
        actionLabel: "Criar cupom",
      });
    }
    if (inactiveCustomers > 0) {
      recommendations.push({
        tone: "opportunity",
        title: `${inactiveCustomers} cliente${inactiveCustomers === 1 ? "" : "s"} sem comprar há 30 dias`,
        description:
          "Use a segmentação para preparar uma ação de retorno sem disparos indiscriminados.",
        actionHref: "/app/clientes",
        actionLabel: "Ver clientes",
      });
    }
    if (averageRating !== null && averageRating < 4) {
      recommendations.push({
        tone: "attention",
        title: `Satisfação média em ${averageRating.toFixed(1)}/5`,
        description: "Leia os comentários recentes e corrija o principal ponto de atrito.",
        actionHref: "/app/relatorios",
        actionLabel: "Ver satisfação",
      });
    }
    if (topItem) {
      recommendations.push({
        tone: "positive",
        title: `${topItem.name} lidera com ${topItem.qty} unidade${topItem.qty === 1 ? "" : "s"}`,
        description: "Use este item como destaque e combine-o com complementos no carrinho.",
        actionHref: "/app/cardapio",
        actionLabel: "Otimizar cardápio",
      });
    }
  }

  return {
    revenue7d,
    previousRevenue7d,
    revenueDelta,
    orders7d: current.length,
    averageTicket: current.length ? revenue7d / current.length : 0,
    repeatRate: customers.length ? Math.round((repeatCustomers / customers.length) * 100) : 0,
    inactiveCustomers,
    averageRating,
    wouldOrderAgainRate,
    topItem,
    recommendations: recommendations.slice(0, 5),
  };
}
