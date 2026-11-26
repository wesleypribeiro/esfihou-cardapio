export type WhatsappIntent = "menu" | "status" | "human" | "opt_out";

export function isEvolutionMessageUpsertEvent(input: unknown) {
  const event = String(input || "")
    .toLowerCase()
    .replace(/_/g, ".");
  return event === "" || event === "messages.upsert";
}

export function isEvolutionMessageUpdateEvent(input: unknown) {
  const event = String(input || "")
    .toLowerCase()
    .replace(/_/g, ".");
  return event === "messages.update";
}

export function whatsappNumberFromRemoteJid(input: unknown) {
  const remoteJid = String(input || "");
  const phoneNumber = remoteJid.split("@")[0].split(":")[0].replace(/\D/g, "");
  return phoneNumber.length >= 8 && phoneNumber.length <= 16 ? phoneNumber : null;
}

export function classifyWhatsappIntent(input: string): WhatsappIntent {
  const text = input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

  if (/\b(parar|sair|cancelar mensagens|nao quero receber|stop)\b/.test(text)) return "opt_out";
  if (/\b(atendente|humano|pessoa|falar com alguem|ajuda humana)\b/.test(text)) return "human";
  if (/\b(status|acompanhar|onde esta|meu pedido|pedido)\b/.test(text)) return "status";
  return "menu";
}

export function orderStatusLabel(status: string) {
  const labels: Record<string, string> = {
    novo: "recebido pelo restaurante",
    preparo: "em preparo",
    pronto: "pronto",
    saiu: "a caminho",
    entregue: "entregue",
    cancelado: "cancelado",
  };
  return labels[status] || status;
}

export const DEFAULT_ORDER_STATUS_TEMPLATES: Record<string, string> = {
  novo: "Oi, {cliente}! Recebemos o pedido #{pedido} no {restaurante}. Acompanhe: {link}",
  preparo: "Seu pedido #{pedido} já está em preparo. Acompanhe: {link}",
  pronto: "Seu pedido #{pedido} está pronto. Acompanhe: {link}",
  saiu: "Seu pedido #{pedido} saiu para entrega. Acompanhe: {link}",
  entregue: "Pedido #{pedido} entregue. Obrigado por pedir no {restaurante}!",
  cancelado: "O pedido #{pedido} foi cancelado. Fale com {restaurante} se precisar de ajuda.",
};

export function renderOrderStatusTemplate(
  template: string | null | undefined,
  values: {
    customerName: string;
    orderId: string;
    restaurantName: string;
    status: string;
    trackingUrl: string;
  },
) {
  const fallback =
    DEFAULT_ORDER_STATUS_TEMPLATES[values.status] ||
    "Atualização do pedido #{pedido}: {status}. Acompanhe: {link}";
  return (template?.trim() || fallback)
    .replaceAll("{cliente}", values.customerName || "cliente")
    .replaceAll("{pedido}", values.orderId.slice(0, 8).toUpperCase())
    .replaceAll("{restaurante}", values.restaurantName)
    .replaceAll("{status}", orderStatusLabel(values.status))
    .replaceAll("{link}", values.trackingUrl)
    .slice(0, 3000);
}

export function evolutionDeliveryStatus(input: unknown) {
  const value = String(input || "").toLowerCase();
  if (["read", "played", "4"].includes(value)) return "read";
  if (["delivered", "delivery_ack", "3"].includes(value)) return "delivered";
  if (["sent", "server_ack", "device_ack", "1", "2"].includes(value)) return "sent";
  if (["failed", "error", "-1"].includes(value)) return "failed";
  return null;
}
