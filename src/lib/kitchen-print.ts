/* eslint-disable @typescript-eslint/no-explicit-any -- Print snapshots accept every order channel. */
export type KitchenPrinterSettings = {
  paperWidth: "58" | "80";
  copies: 1 | 2 | 3;
  autoPrint: boolean;
  printOn: "novo" | "preparo";
  includePrices: boolean;
  stationName: string;
};

export const defaultKitchenPrinterSettings: KitchenPrinterSettings = {
  paperWidth: "80",
  copies: 1,
  autoPrint: false,
  printOn: "novo",
  includePrices: false,
  stationName: "Cozinha",
};

function storageKey(companyId: string) {
  return `foodcontrol:kitchen-printer:${companyId}`;
}

export function loadKitchenPrinterSettings(companyId: string): KitchenPrinterSettings {
  if (typeof window === "undefined") return defaultKitchenPrinterSettings;
  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey(companyId)) || "{}",
    ) as Partial<KitchenPrinterSettings>;
    return {
      ...defaultKitchenPrinterSettings,
      ...stored,
      paperWidth: stored.paperWidth === "58" ? "58" : "80",
      copies: stored.copies === 2 || stored.copies === 3 ? stored.copies : 1,
      printOn: stored.printOn === "preparo" ? "preparo" : "novo",
      stationName: String(stored.stationName || "Cozinha").slice(0, 40),
    };
  } catch {
    return defaultKitchenPrinterSettings;
  }
}

export function saveKitchenPrinterSettings(companyId: string, settings: KitchenPrinterSettings) {
  localStorage.setItem(storageKey(companyId), JSON.stringify(settings));
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function money(value: unknown) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(value || 0),
  );
}

function orderNumber(order: any) {
  return String(order?.external_payload?.integration?.displayId || order?.id?.slice(0, 8) || "")
    .trim()
    .toUpperCase();
}

function typeLabel(type: string) {
  if (type === "delivery") return "ENTREGA";
  if (type === "pickup") return "RETIRADA";
  if (type === "dine_in") return "SALÃO";
  if (type === "counter") return "BALCÃO";
  return type.toUpperCase();
}

function ticketMarkup(order: any, companyName: string, settings: KitchenPrinterSettings) {
  const pickupCode = String(order?.external_payload?.delivery?.pickupCode || "").trim();
  const customerDocument = String(
    order?.external_payload?.customer?.documentNumber ||
      order?.external_payload?.customer?.document?.number ||
      "",
  ).trim();
  const items = (Array.isArray(order.order_item) ? order.order_item : [])
    .map((item: any) => {
      const extras = (Array.isArray(item.extras) ? item.extras : [])
        .map(
          (extra: any) =>
            `<div class="extra">+ ${escapeHtml(extra.qty || 1)}x ${escapeHtml(extra.name)}</div>`,
        )
        .join("");
      const notes = item.notes ? `<div class="note">OBS: ${escapeHtml(item.notes)}</div>` : "";
      const price = settings.includePrices
        ? `<span class="price">${escapeHtml(money(item.total))}</span>`
        : "";
      return `<div class="item"><div class="item-row"><strong>${escapeHtml(item.qty)}x ${escapeHtml(item.name)}</strong>${price}</div>${extras}${notes}</div>`;
    })
    .join("");
  const address = order.customer_address?.line || "";
  const orderNotes = order.notes
    ? `<div class="order-note"><strong>OBSERVAÇÃO DO PEDIDO</strong><br>${escapeHtml(order.notes)}</div>`
    : "";
  const payment = order?.external_payload?.integration?.payment || {};
  const paymentLabel = [payment.cardBrand, payment.wallet, payment.method]
    .filter(Boolean)
    .join(" · ");
  const totals = settings.includePrices
    ? `<div class="total"><span>TOTAL</span><strong>${escapeHtml(money(order.total))}</strong></div>${paymentLabel ? `<div class="payment">${escapeHtml(paymentLabel)}</div>` : ""}`
    : "";
  const source =
    order.source === "ifood" ? "IFOOD" : String(order.source || "DIRETO").toUpperCase();
  return `<section class="ticket">
    <header>
      <div class="restaurant">${escapeHtml(companyName)}</div>
      <div class="station">${escapeHtml(settings.stationName)}</div>
      <div class="number">#${escapeHtml(orderNumber(order))}</div>
      <div class="meta">${escapeHtml(typeLabel(order.type))} · ${escapeHtml(source)}</div>
      <div class="date">${escapeHtml(new Date(order.created_at).toLocaleString("pt-BR"))}</div>
    </header>
    ${pickupCode ? `<div class="pickup-code">CÓDIGO DE COLETA<br><strong>${escapeHtml(pickupCode)}</strong></div>` : ""}
    <div class="customer"><strong>${escapeHtml(order.customer_name)}</strong>${customerDocument ? `<br>CPF/CNPJ: ${escapeHtml(customerDocument)}` : ""}${address ? `<br>${escapeHtml(address)}` : ""}</div>
    <div class="items">${items || "<div>Itens indisponíveis</div>"}</div>
    ${orderNotes}${totals}
    <footer>Impresso pelo FoodControl · ${escapeHtml(new Date().toLocaleTimeString("pt-BR"))}</footer>
  </section>`;
}

export function printKitchenOrder(
  order: any,
  companyName: string,
  settings: KitchenPrinterSettings,
) {
  if (typeof document === "undefined") return;
  const copies = Array.from({ length: settings.copies }, () =>
    ticketMarkup(order, companyName, settings),
  ).join('<div class="page-break"></div>');
  const width = settings.paperWidth === "58" ? "54mm" : "76mm";
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.width = "1px";
  iframe.style.height = "1px";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  iframe.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><title>Pedido ${escapeHtml(orderNumber(order))}</title><style>
    @page { size: ${settings.paperWidth}mm auto; margin: 2mm; }
    * { box-sizing: border-box; }
    body { margin: 0; color: #000; background: #fff; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
    .ticket { width: ${width}; margin: 0 auto; }
    header { text-align: center; border-bottom: 2px dashed #000; padding-bottom: 8px; }
    .restaurant { font-size: 16px; font-weight: 900; }
    .station { margin-top: 2px; font-weight: 700; }
    .number { margin: 7px 0 2px; font-size: 27px; font-weight: 900; }
    .meta { font-size: 13px; font-weight: 900; }
    .date { margin-top: 3px; font-size: 10px; }
    .customer { padding: 8px 0; border-bottom: 1px dashed #000; line-height: 1.35; }
    .pickup-code { margin-top: 7px; padding: 6px; border: 3px solid #000; text-align: center; font-size: 13px; }
    .pickup-code strong { font-size: 24px; letter-spacing: 2px; }
    .item { padding: 8px 0; border-bottom: 1px dashed #777; }
    .item-row, .total { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; }
    .extra { padding-left: 14px; margin-top: 3px; }
    .note, .order-note { margin-top: 5px; padding: 5px; border: 2px solid #000; font-weight: 800; }
    .order-note { margin: 9px 0; font-size: 13px; }
    .total { margin-top: 8px; padding-top: 7px; border-top: 2px solid #000; font-size: 15px; }
    .payment { margin-top: 4px; text-align: right; font-weight: 700; }
    footer { margin-top: 10px; text-align: center; font-size: 9px; }
    .page-break { break-after: page; page-break-after: always; }
  </style></head><body>${copies}</body></html>`;
  iframe.onload = () => {
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 2_000);
    }, 100);
  };
  document.body.appendChild(iframe);
}
