import { eachDayOfInterval, format, parseISO } from "date-fns";

export type SalesDateRange = { from: string; to: string };

export type SalesSummary = {
  revenue: number;
  gross_revenue: number;
  orders: number;
  average_ticket: number;
  discounts: number;
  delivery_fees: number;
  estimated_cost: number;
  margin: number;
  margin_percent: number;
  cancellations: number;
  cancellation_rate: number;
  active_customers: number;
  new_customers: number;
  returning_customers: number;
  repeat_rate: number;
};

export type SalesProduct = {
  menu_item_id: string | null;
  name: string;
  quantity: number;
  revenue: number;
  estimated_cost: number;
  margin: number;
  margin_percent: number;
  current_price: number;
  unit_cost: number;
  track_stock: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  stock_coverage_days: number | null;
};

export type SalesIntelligence = {
  period: { from: string; to: string; days: number; timezone: string };
  summary: SalesSummary;
  previous: { revenue: number; orders: number; average_ticket: number };
  deltas: { revenue: number | null; orders: number | null; average_ticket: number | null };
  daily: Array<{
    day: string;
    orders: number;
    revenue: number;
    average_ticket: number;
    cancellations: number;
  }>;
  products: SalesProduct[];
  channels: Array<{ key: string; orders: number; revenue: number; average_ticket: number }>;
  payments: Array<{ key: string; orders: number; revenue: number }>;
  heatmap: Array<{ weekday: number; hour: number; orders: number; revenue: number }>;
  top_customers: Array<{
    name: string;
    phone: string;
    orders: number;
    revenue: number;
    last_order_at: string;
  }>;
  operations: {
    average_prep_minutes: number | null;
    average_fulfillment_minutes: number | null;
    delivered_orders: number;
    on_time_orders: number;
  };
  stock: { tracked_items: number; low_stock_items: number; inventory_value: number };
};

export type GrowthRecommendation = {
  tone: "success" | "warning" | "danger" | "info";
  title: string;
  description: string;
  action: string;
};

const productSeeds = [
  ["X-Bacon Duplo", 36, 10.8, 29, 8],
  ["Combo Smash + Fritas", 48, 15.2, 21, 12],
  ["X-Tudo da Casa", 42, 16.4, 18, 4],
  ["Batata com Cheddar", 24, 5.4, 17, 22],
  ["Smash Clássico", 29, 8.7, 15, 18],
  ["Milk-shake Chocolate", 22, 6.2, 10, 7],
  ["Onion Rings", 19, 4.6, 8, 14],
  ["Refrigerante 2L", 15, 6.8, 7, 3],
] as const;

function seeded(seed: number) {
  const value = Math.sin(seed * 91.317 + 17.13) * 43758.5453;
  return value - Math.floor(value);
}

function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function percentDelta(current: number, previous: number) {
  return previous > 0 ? round(((current - previous) / previous) * 100, 1) : null;
}

export function buildDemoSalesIntelligence(range: SalesDateRange): SalesIntelligence {
  const days = eachDayOfInterval({ start: parseISO(range.from), end: parseISO(range.to) });
  const daily = days.map((day, index) => {
    const weekday = day.getDay();
    const weekendLift = weekday === 5 || weekday === 6 ? 1.34 : weekday === 0 ? 1.18 : 1;
    const seasonality = 0.86 + seeded(index + Number(format(day, "dd"))) * 0.32;
    const orders = Math.max(8, Math.round((25 + seeded(index + 11) * 19) * weekendLift));
    const averageTicket = round((42 + seeded(index + 23) * 17) * seasonality);
    return {
      day: format(day, "yyyy-MM-dd"),
      orders,
      revenue: round(orders * averageTicket),
      average_ticket: averageTicket,
      cancellations: seeded(index + 41) > 0.86 ? 1 : 0,
    };
  });

  const revenue = round(daily.reduce((sum, entry) => sum + entry.revenue, 0));
  const orders = daily.reduce((sum, entry) => sum + entry.orders, 0);
  const cancellations = daily.reduce((sum, entry) => sum + entry.cancellations, 0);
  const totalWeight = productSeeds.reduce((sum, product) => sum + product[3], 0);
  const products = productSeeds.map(([name, price, cost, weight, stock], index) => {
    const productRevenue = round(revenue * (weight / totalWeight));
    const quantity = Math.max(1, Math.round(productRevenue / price));
    const estimatedCost = round(quantity * cost);
    return {
      menu_item_id: `demo-product-${index + 1}`,
      name,
      quantity,
      revenue: productRevenue,
      estimated_cost: estimatedCost,
      margin: round(productRevenue - estimatedCost),
      margin_percent: round(((productRevenue - estimatedCost) / productRevenue) * 100, 1),
      current_price: price,
      unit_cost: cost,
      track_stock: true,
      stock_quantity: stock,
      low_stock_threshold: 6,
      stock_coverage_days: round(stock / Math.max(quantity / days.length, 0.1), 1),
    } satisfies SalesProduct;
  });
  const estimatedCost = round(products.reduce((sum, product) => sum + product.estimated_cost, 0));
  const customers = Math.max(1, Math.round(orders * 0.61));
  const previousRevenue = round(revenue / 1.126);
  const previousOrders = Math.max(1, Math.round(orders / 1.084));

  const channelWeights = [
    ["delivery", 0.56],
    ["dine_in", 0.27],
    ["counter", 0.11],
    ["pickup", 0.06],
  ] as const;
  const channels = channelWeights.map(([key, weight]) => {
    const channelOrders = Math.round(orders * weight);
    const channelRevenue = round(revenue * weight);
    return {
      key,
      orders: channelOrders,
      revenue: channelRevenue,
      average_ticket: round(channelRevenue / Math.max(channelOrders, 1)),
    };
  });

  const paymentWeights = [
    ["Pix", 0.38],
    ["Cartão de crédito", 0.31],
    ["Dinheiro", 0.19],
    ["Cartão de débito", 0.12],
  ] as const;
  const payments = paymentWeights.map(([key, weight]) => ({
    key,
    orders: Math.round(orders * weight),
    revenue: round(revenue * weight),
  }));

  const heatmap = Array.from({ length: 7 }).flatMap((_, weekdayIndex) =>
    Array.from({ length: 13 }).map((__, hourIndex) => {
      const hour = hourIndex + 11;
      const dinner = hour >= 18 && hour <= 21 ? 2.5 : hour >= 12 && hour <= 14 ? 1.7 : 0.55;
      const weekend = weekdayIndex >= 4 ? 1.25 : 1;
      const periodScale = Math.max(days.length / 7, 1);
      const cellOrders = Math.round(
        (1.5 + seeded(weekdayIndex * 24 + hour) * 4) * dinner * weekend * periodScale,
      );
      return {
        weekday: weekdayIndex + 1,
        hour,
        orders: cellOrders,
        revenue: round(cellOrders * 51.4),
      };
    }),
  );

  const topCustomers = [
    ["Mariana Costa", "(11) 98765-1122", 9, 684],
    ["Rafael Mendes", "(11) 97621-2030", 8, 596],
    ["Camila Ferreira", "(11) 96543-7281", 7, 548],
    ["Carlos Oliveira", "(11) 95421-9910", 6, 487],
    ["Ana Silva", "(11) 94320-1877", 6, 421],
  ].map(([name, phone, customerOrders, customerRevenue], index) => ({
    name: String(name),
    phone: String(phone),
    orders: Number(customerOrders),
    revenue: Number(customerRevenue),
    last_order_at: `${range.to}T${18 + (index % 4)}:20:00-03:00`,
  }));

  return {
    period: { from: range.from, to: range.to, days: days.length, timezone: "America/Sao_Paulo" },
    summary: {
      revenue,
      gross_revenue: round(revenue * 1.047),
      orders,
      average_ticket: round(revenue / Math.max(orders, 1)),
      discounts: round(revenue * 0.047),
      delivery_fees: round(revenue * 0.036),
      estimated_cost: estimatedCost,
      margin: round(revenue - estimatedCost),
      margin_percent: round(((revenue - estimatedCost) / revenue) * 100, 1),
      cancellations,
      cancellation_rate: round((cancellations / Math.max(orders + cancellations, 1)) * 100, 1),
      active_customers: customers,
      new_customers: Math.round(customers * 0.38),
      returning_customers: Math.round(customers * 0.62),
      repeat_rate: 62,
    },
    previous: {
      revenue: previousRevenue,
      orders: previousOrders,
      average_ticket: round(previousRevenue / previousOrders),
    },
    deltas: {
      revenue: percentDelta(revenue, previousRevenue),
      orders: percentDelta(orders, previousOrders),
      average_ticket: percentDelta(revenue / orders, previousRevenue / previousOrders),
    },
    daily,
    products,
    channels,
    payments,
    heatmap,
    top_customers: topCustomers,
    operations: {
      average_prep_minutes: 18.4,
      average_fulfillment_minutes: 39.7,
      delivered_orders: Math.round(orders * 0.91),
      on_time_orders: Math.round(orders * 0.82),
    },
    stock: {
      tracked_items: products.length,
      low_stock_items: products.filter(
        (product) => product.stock_quantity <= product.low_stock_threshold,
      ).length,
      inventory_value: round(
        products.reduce((sum, product) => sum + product.stock_quantity * product.unit_cost, 0),
      ),
    },
  };
}

export function salesGrowthRecommendations(data: SalesIntelligence): GrowthRecommendation[] {
  if (!data.summary.orders) return [];
  const recommendations: GrowthRecommendation[] = [];
  const highMargin = [...data.products]
    .filter((product) => product.margin_percent >= 60)
    .sort((a, b) => b.margin_percent - a.margin_percent)[0];
  const lowStockTopSeller = data.products.find(
    (product) => product.track_stock && product.stock_quantity <= product.low_stock_threshold,
  );
  const peak = [...data.heatmap].sort((a, b) => b.orders - a.orders)[0];
  const slow = [...data.heatmap]
    .filter((entry) => entry.orders > 0)
    .sort((a, b) => a.orders - b.orders)[0];

  if (highMargin) {
    recommendations.push({
      tone: "success",
      title: `${highMargin.name} protege sua margem`,
      description: `Margem estimada de ${highMargin.margin_percent.toFixed(1)}% e ${highMargin.quantity} unidades no período.`,
      action: "Dê destaque no cardápio e teste como adicional de combos.",
    });
  }
  if (lowStockTopSeller) {
    recommendations.push({
      tone: "danger",
      title: `Risco de ruptura em ${lowStockTopSeller.name}`,
      description: `Restam ${lowStockTopSeller.stock_quantity} unidades; a cobertura estimada é de ${lowStockTopSeller.stock_coverage_days ?? 0} dias.`,
      action: "Programe a reposição antes do próximo pico de pedidos.",
    });
  }
  if (peak) {
    const weekday = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][
      peak.weekday
    ];
    recommendations.push({
      tone: "info",
      title: `Pico em ${weekday}, às ${peak.hour}h`,
      description: `${peak.orders} pedidos concentrados nessa faixa no período selecionado.`,
      action: "Reforce cozinha, balcão e entregas 45 minutos antes.",
    });
  }
  if (slow) {
    const weekday = ["", "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"][
      slow.weekday
    ];
    recommendations.push({
      tone: "warning",
      title: `Ociosidade em ${weekday}, às ${slow.hour}h`,
      description: `A faixa registrou apenas ${slow.orders} ${slow.orders === 1 ? "pedido" : "pedidos"} no período.`,
      action: "Teste cupom com validade curta ou combo exclusivo nesse horário.",
    });
  }
  if (data.summary.repeat_rate < 45) {
    recommendations.push({
      tone: "warning",
      title: "Recorrência abaixo do potencial",
      description: `Só ${data.summary.repeat_rate.toFixed(1)}% dos clientes do período já voltaram a comprar.`,
      action: "Crie uma régua pós-compra no WhatsApp com cupom para o segundo pedido.",
    });
  }
  if (data.summary.cancellation_rate > 4) {
    recommendations.push({
      tone: "danger",
      title: "Cancelamentos pedem atenção",
      description: `${data.summary.cancellation_rate.toFixed(1)}% dos pedidos foram cancelados.`,
      action: "Revise motivos, indisponibilidades do cardápio e tempo prometido.",
    });
  }
  return recommendations.slice(0, 5);
}
