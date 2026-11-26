export type RestaurantOrderStatus =
  "novo" | "preparo" | "pronto" | "saiu" | "entregue" | "cancelado";

export type RestaurantOrderType = "delivery" | "pickup" | "dine_in" | "counter";

const statusLabels: Record<RestaurantOrderStatus, string> = {
  novo: "Novo",
  preparo: "Em preparo",
  pronto: "Pronto",
  saiu: "Em entrega",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

const paymentLabels: Record<string, string> = {
  cash: "Dinheiro",
  pix: "Pix",
  card: "Cartão",
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
  bank: "Transferência bancária",
  other: "Outro",
  cash_on_delivery: "Dinheiro no recebimento",
  card_on_delivery: "Cartão no recebimento",
  credit_card_on_delivery: "Crédito no recebimento",
  debit_card_on_delivery: "Débito no recebimento",
  pix_on_delivery: "Pix no atendimento",
  ifood: "Pagamento pelo iFood",
};

export function restaurantOrderStatusLabel(status: RestaurantOrderStatus) {
  return statusLabels[status];
}

export function orderPaymentLabel(method: string | null) {
  return (method && paymentLabels[method]) || method || "Não informado";
}

const forwardStatus: Record<
  RestaurantOrderType,
  Partial<Record<RestaurantOrderStatus, RestaurantOrderStatus>>
> = {
  delivery: {
    novo: "preparo",
    preparo: "pronto",
    pronto: "saiu",
    saiu: "entregue",
  },
  pickup: {
    novo: "preparo",
    preparo: "pronto",
    pronto: "entregue",
  },
  dine_in: {
    novo: "preparo",
    preparo: "pronto",
    pronto: "entregue",
  },
  counter: {
    novo: "preparo",
    preparo: "pronto",
    pronto: "entregue",
  },
};

export function nextRestaurantOrderStatus(
  status: RestaurantOrderStatus,
  orderType: RestaurantOrderType,
) {
  return forwardStatus[orderType]?.[status];
}

export function canTransitionRestaurantOrderStatus(
  current: RestaurantOrderStatus,
  next: RestaurantOrderStatus,
  orderType: RestaurantOrderType,
) {
  if (current === "entregue" || current === "cancelado" || current === next) return false;
  if (next === "cancelado") return true;
  return nextRestaurantOrderStatus(current, orderType) === next;
}
