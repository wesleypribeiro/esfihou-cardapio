import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canTransitionRestaurantOrderStatus,
  nextRestaurantOrderStatus,
  orderPaymentLabel,
  restaurantOrderStatusLabel,
} from "../src/lib/order-status.ts";
import { restaurantOpenAt } from "../src/lib/restaurant-hours.ts";
import { dietaryTagLabel, normalizeDietaryTags } from "../src/lib/menu-tags.ts";
import {
  calculateMenuOptionDelta,
  listSelectedMenuOptions,
  setMenuOptionQuantity,
  validateMenuOptionSelection,
} from "../src/lib/menu-options.ts";
import { buildGrowthSnapshot } from "../src/lib/growth-insights.ts";
import {
  buildDemoSalesIntelligence,
  salesGrowthRecommendations,
} from "../src/lib/sales-intelligence.ts";
import {
  formatBrazilPhone,
  formatCnpj,
  isValidBrazilPhone,
  isValidEmail,
  normalizeBrazilPhone,
  normalizeEmail,
} from "../src/lib/input-format.ts";
import {
  injectLovableCloudRuntimeEnvAccess,
  lovableCloudClientEnvDefines,
  lovableCloudPublicConfig,
  lovableCloudPublicConfigScript,
  normalizeRemixedSupabaseEnvAccess,
} from "../src/lib/remix-env.ts";
import {
  classifyWhatsappIntent,
  evolutionDeliveryStatus,
  isEvolutionMessageUpdateEvent,
  isEvolutionMessageUpsertEvent,
  orderStatusLabel,
  renderOrderStatusTemplate,
  whatsappNumberFromRemoteJid,
} from "../src/lib/whatsapp-automation.ts";

const intentCases = [
  ["quero ver o cardápio", "menu"],
  ["onde está meu pedido?", "status"],
  ["quero falar com atendente", "human"],
  ["não quero receber mensagens", "opt_out"],
];
for (const [input, expected] of intentCases) {
  assert.equal(classifyWhatsappIntent(input), expected);
}

for (const event of [undefined, "", "messages.upsert", "MESSAGES_UPSERT"]) {
  assert.equal(isEvolutionMessageUpsertEvent(event), true);
}
assert.equal(isEvolutionMessageUpsertEvent("connection.update"), false);
assert.equal(isEvolutionMessageUpdateEvent("MESSAGES_UPDATE"), true);
assert.equal(evolutionDeliveryStatus("READ"), "read");
assert.equal(evolutionDeliveryStatus(3), "delivered");
assert.equal(
  renderOrderStatusTemplate("Oi {cliente}, pedido {pedido}: {status}. {link}", {
    customerName: "Ana",
    orderId: "12345678-aaaa-bbbb-cccc-123456789012",
    restaurantName: "Burger",
    status: "preparo",
    trackingUrl: "https://example.test/pedido",
  }),
  "Oi Ana, pedido 12345678: em preparo. https://example.test/pedido",
);

assert.equal(whatsappNumberFromRemoteJid("5511999999999@s.whatsapp.net"), "5511999999999");
assert.equal(whatsappNumberFromRemoteJid("5511999999999:17@s.whatsapp.net"), "5511999999999");
assert.equal(whatsappNumberFromRemoteJid("invalid"), null);

assert.equal(orderStatusLabel("preparo"), "em preparo");
assert.equal(orderStatusLabel("pronto"), "pronto");

assert.equal(nextRestaurantOrderStatus("pronto", "delivery"), "saiu");
assert.equal(nextRestaurantOrderStatus("pronto", "pickup"), "entregue");
assert.equal(nextRestaurantOrderStatus("pronto", "dine_in"), "entregue");
assert.equal(nextRestaurantOrderStatus("pronto", "counter"), "entregue");
assert.equal(canTransitionRestaurantOrderStatus("novo", "preparo", "delivery"), true);
assert.equal(canTransitionRestaurantOrderStatus("preparo", "cancelado", "pickup"), true);
assert.equal(canTransitionRestaurantOrderStatus("novo", "entregue", "delivery"), false);
assert.equal(canTransitionRestaurantOrderStatus("entregue", "novo", "delivery"), false);
assert.equal(canTransitionRestaurantOrderStatus("pronto", "saiu", "pickup"), false);
assert.equal(canTransitionRestaurantOrderStatus("pronto", "saiu", "dine_in"), false);
assert.equal(restaurantOrderStatusLabel("pronto"), "Pronto");
assert.equal(restaurantOrderStatusLabel("entregue"), "Entregue");
assert.equal(orderPaymentLabel("credit_card_on_delivery"), "Crédito no recebimento");
assert.equal(orderPaymentLabel("cash"), "Dinheiro");
assert.equal(orderPaymentLabel("bank"), "Transferência bancária");
assert.equal(orderPaymentLabel(null), "Não informado");

const financePage = readFileSync(
  new URL("../src/routes/app/financeiro.tsx", import.meta.url),
  "utf8",
);
assert.ok(financePage.includes("new Date(`${e.date}T12:00:00`)"));
assert.ok(financePage.includes('e.type === "entrada" ? "Entrada" : "Saída"'));
assert.ok(financePage.includes("Vendas sem retrabalho."));

const demoFinancePage = readFileSync(
  new URL("../src/routes/demo/financeiro.tsx", import.meta.url),
  "utf8",
);
assert.equal(
  demoFinancePage.includes("new Date(e.date)"),
  false,
  "Datas financeiras da demo devem ser estáveis entre SSR e navegador",
);

const cashPage = readFileSync(new URL("../src/routes/app/caixa.tsx", import.meta.url), "utf8");
assert.ok(cashPage.includes("orderPaymentLabel(item.payment_method)"));

const dashboardPage = readFileSync(
  new URL("../src/routes/app/dashboard.tsx", import.meta.url),
  "utf8",
);
assert.ok(dashboardPage.includes('order.status !== "cancelado"'));
assert.ok(dashboardPage.includes('relatedOrder?.status === "cancelado"'));

const whatsappPage = readFileSync(
  new URL("../src/routes/app/whatsapp.tsx", import.meta.url),
  "utf8",
);
assert.equal(
  whatsappPage.includes('disabled={busy || status === "disconnected"}'),
  false,
  "O restaurante deve poder preparar suas mensagens antes de conectar o WhatsApp",
);
const whatsappFunctions = readFileSync(
  new URL("../src/lib/whatsapp.functions.ts", import.meta.url),
  "utf8",
);
assert.ok(
  whatsappFunctions.includes('status: "disconnected"') &&
    whatsappFunctions.includes('.from("whatsapp_instances").insert({'),
  "Salvar a automação antes do QR precisa criar a configuração desconectada",
);
const whatsappCheckFunction = whatsappFunctions.slice(
  whatsappFunctions.indexOf("export const checkRestaurantWhatsapp"),
  whatsappFunctions.indexOf("export const disconnectRestaurantWhatsapp"),
);
assert.ok(
  whatsappCheckFunction.includes('if (row.status === "disconnected")') &&
    whatsappCheckFunction.indexOf('if (row.status === "disconnected")') <
      whatsappCheckFunction.indexOf('await import("@/lib/evolution.server")'),
  "A tela precisa carregar configurações desconectadas sem depender da Evolution",
);

const settingsPage = readFileSync(
  new URL("../src/routes/app/configuracoes.tsx", import.meta.url),
  "utf8",
);
assert.ok(settingsPage.includes("Deixe um dia vazio para mantê-lo fechado"));

const dialogComponent = readFileSync(
  new URL("../src/components/ui/dialog.tsx", import.meta.url),
  "utf8",
);
assert.ok(dialogComponent.includes("<DialogPrimitive.Description"));
assert.ok(dialogComponent.includes("!hasDialogDescription(children)"));

const overnightHours = { sex: "18:00-00:30" };
assert.equal(restaurantOpenAt(overnightHours, new Date("2026-10-23T22:00:00Z")), true);
assert.equal(restaurantOpenAt(overnightHours, new Date("2026-10-24T03:15:00Z")), true);
assert.equal(restaurantOpenAt(overnightHours, new Date("2026-10-24T03:45:00Z")), false);
assert.equal(restaurantOpenAt({ sex: "99:00-01:00" }, new Date("2026-10-23T22:00:00Z")), false);
assert.equal(restaurantOpenAt({}, new Date("2026-10-23T22:00:00Z")), true);

assert.deepEqual(normalizeDietaryTags(["vegano", "vegano", "invalido", "sem_gluten"]), [
  "vegano",
  "sem_gluten",
]);
assert.equal(dietaryTagLabel("sem_lactose"), "Sem lactose");

const optionGroups = [
  {
    id: "size",
    name: "Tamanho",
    description: null,
    min_choices: 1,
    max_choices: 1,
    sort_order: 0,
    active: true,
    values: [
      {
        id: "small",
        group_id: "size",
        name: "Pequeno",
        price_delta: 0,
        max_qty: 1,
        sort_order: 0,
        available: true,
      },
      {
        id: "large",
        group_id: "size",
        name: "Grande",
        price_delta: 8,
        max_qty: 1,
        sort_order: 1,
        available: true,
      },
    ],
  },
];
assert.equal(validateMenuOptionSelection(optionGroups, {}), "Escolha uma opção em “Tamanho”.");
const selectedLarge = setMenuOptionQuantity({
  groups: optionGroups,
  selected: {},
  groupId: "size",
  valueId: "large",
  quantity: 1,
});
assert.equal(validateMenuOptionSelection(optionGroups, selectedLarge), null);
assert.deepEqual(selectedLarge, { large: 1 });
const selectedSmall = setMenuOptionQuantity({
  groups: optionGroups,
  selected: selectedLarge,
  groupId: "size",
  valueId: "small",
  quantity: 1,
});
assert.deepEqual(selectedSmall, { small: 1 });
assert.equal(calculateMenuOptionDelta(listSelectedMenuOptions(optionGroups, selectedLarge)), 8);

const pizzaFlavorGroup = [
  {
    id: "flavors",
    name: "Sabores",
    min_choices: 1,
    max_choices: 2,
    sort_order: 0,
    active: true,
    group_kind: "pizza_flavor",
    pricing_strategy: "highest",
    values: [
      {
        id: "cheese",
        group_id: "flavors",
        name: "Queijo",
        price_delta: 10,
        max_qty: 1,
        sort_order: 0,
        available: true,
      },
      {
        id: "shrimp",
        group_id: "flavors",
        name: "Camarão",
        price_delta: 18,
        max_qty: 1,
        sort_order: 1,
        available: true,
      },
    ],
  },
];
assert.equal(
  calculateMenuOptionDelta(listSelectedMenuOptions(pizzaFlavorGroup, { cheese: 1, shrimp: 1 })),
  18,
);

assert.equal(formatBrazilPhone("11987654321"), "(11) 98765-4321");
assert.equal(formatBrazilPhone("1132654321"), "(11) 3265-4321");
assert.equal(normalizeBrazilPhone("(11) 98765-4321"), "11987654321");
assert.equal(isValidBrazilPhone("(11) 98765-4321"), true);
assert.equal(isValidBrazilPhone("1199"), false);
assert.equal(formatCnpj("12345678000190"), "12.345.678/0001-90");
assert.equal(normalizeEmail("  DONO@Restaurante.COM "), "dono@restaurante.com");
assert.equal(isValidEmail("dono@restaurante.com"), true);
assert.equal(isValidEmail("dono@restaurante"), false);

const growth = buildGrowthSnapshot({
  now: new Date("2026-10-21T12:00:00Z"),
  orders: [
    { total: 120, status: "entregue", created_at: "2026-10-20T12:00:00Z", customer_id: "a" },
    { total: 80, status: "entregue", created_at: "2026-10-19T12:00:00Z", customer_id: "b" },
    { total: 100, status: "entregue", created_at: "2026-10-12T12:00:00Z", customer_id: "a" },
    { total: 999, status: "cancelado", created_at: "2026-10-20T12:00:00Z", customer_id: "c" },
  ],
  customers: [
    { total_orders: 3, total_spent: 300, last_order_at: "2026-10-20T12:00:00Z", status: "active" },
    { total_orders: 1, total_spent: 80, last_order_at: "2026-08-20T12:00:00Z", status: "active" },
  ],
  items: [
    { name: "Smash", qty: 4 },
    { name: "Batata", qty: 2 },
  ],
  feedback: [
    { rating: 5, would_order_again: true },
    { rating: 3, would_order_again: false },
  ],
  activeCoupons: 0,
});
assert.equal(growth.revenue7d, 200);
assert.equal(growth.previousRevenue7d, 100);
assert.equal(growth.revenueDelta, 100);
assert.equal(growth.repeatRate, 50);
assert.equal(growth.inactiveCustomers, 1);
assert.equal(growth.averageRating, 4);
assert.equal(growth.topItem?.name, "Smash");

const salesIntelligence = buildDemoSalesIntelligence({
  from: "2026-09-23",
  to: "2026-10-22",
});
assert.equal(salesIntelligence.period.days, 30);
assert.ok(salesIntelligence.summary.revenue > 0);
assert.equal(salesIntelligence.daily.length, 30);
assert.equal(salesIntelligence.heatmap.length, 91);
assert.ok(salesIntelligence.products.every((product) => product.margin >= 0));
assert.ok(salesGrowthRecommendations(salesIntelligence).length >= 3);

const salesDashboard = readFileSync(
  new URL("../src/components/SalesIntelligenceDashboard.tsx", import.meta.url),
  "utf8",
);
assert.ok(salesDashboard.includes("orderPaymentLabel(payment.key)"));

const migration = readFileSync(
  new URL("../supabase/migrations/20261021213000_foodcontrol_v2_core.sql", import.meta.url),
  "utf8",
);
for (const requiredGuard of [
  'DROP POLICY IF EXISTS "anon can view order by id for active tenants"',
  'DROP POLICY IF EXISTS "anon can view order items for active tenants"',
  "DROP POLICY IF EXISTS or_insert_anon",
  'REVOKE ALL PRIVILEGES ON TABLE public."order" FROM anon',
  "REVOKE ALL PRIVILEGES ON TABLE public.order_item FROM anon",
  "REVOKE ALL PRIVILEGES ON TABLE public.customer FROM anon",
]) {
  assert.ok(migration.includes(requiredGuard), `SQL guard ausente: ${requiredGuard}`);
}

const webhook = readFileSync(
  new URL("../src/routes/api/public/whatsapp-webhook.ts", import.meta.url),
  "utf8",
);
for (const webhookGuard of [
  '.eq("webhook_token", suppliedToken)',
  "new Date(Date.now() - 7 * 24 * 60 * 60_000)",
  'return new Response("invalid webhook", { status: 401 })',
]) {
  assert.ok(webhook.includes(webhookGuard), `Guarda do webhook ausente: ${webhookGuard}`);
}

const growthMigration = readFileSync(
  new URL("../supabase/migrations/20261021234000_foodcontrol_growth_loop.sql", import.meta.url),
  "utf8",
);
for (const growthGuard of [
  "CREATE TABLE public.order_feedback",
  'UNIQUE REFERENCES public."order"(id)',
  "REVOKE ALL PRIVILEGES ON TABLE public.order_feedback FROM anon, authenticated",
  "GRANT SELECT ON TABLE public.order_feedback TO authenticated",
]) {
  assert.ok(growthMigration.includes(growthGuard), `Guarda de growth ausente: ${growthGuard}`);
}

const operationsMigration = readFileSync(
  new URL("../supabase/migrations/20261022143000_foodcontrol_operations_v21.sql", import.meta.url),
  "utf8",
);
for (const operationsGuard of [
  "CREATE TABLE IF NOT EXISTS public.dining_table",
  "CREATE TABLE IF NOT EXISTS public.dining_session",
  "CREATE OR REPLACE FUNCTION public.create_public_order_v3",
  "CREATE OR REPLACE FUNCTION public.create_staff_order_v1",
  "CREATE OR REPLACE FUNCTION public.close_dining_session_v1",
  "delivery_zone_id uuid REFERENCES public.delivery_zone",
  "company_id = public.current_company_id()",
]) {
  assert.ok(
    operationsMigration.includes(operationsGuard),
    `Guarda operacional ausente: ${operationsGuard}`,
  );
}

const whatsappBillingMigration = readFileSync(
  new URL(
    "../supabase/migrations/20261022181500_foodcontrol_whatsapp_billing_v22.sql",
    import.meta.url,
  ),
  "utf8",
);
for (const whatsappBillingGuard of [
  "status_notifications_enabled boolean NOT NULL DEFAULT true",
  "transactional_opt_in boolean NOT NULL DEFAULT false",
  "CREATE TABLE IF NOT EXISTS public.whatsapp_order_notification",
  "UNIQUE(company_id, order_id, order_status)",
  "monthly_order_limit integer NOT NULL DEFAULT 150",
  "company_id = public.current_company_id() OR public.is_super_admin()",
]) {
  assert.ok(
    whatsappBillingMigration.includes(whatsappBillingGuard),
    `Guarda de WhatsApp/consumo ausente: ${whatsappBillingGuard}`,
  );
}

const managementMigration = readFileSync(
  new URL("../supabase/migrations/20261022213000_foodcontrol_management_v23.sql", import.meta.url),
  "utf8",
);
for (const managementGuard of [
  "CREATE TABLE IF NOT EXISTS public.supplier",
  "CREATE TABLE IF NOT EXISTS public.inventory_movement",
  "CREATE TABLE IF NOT EXISTS public.cash_session",
  "CREATE TABLE IF NOT EXISTS public.cash_movement",
  "CREATE OR REPLACE FUNCTION public.adjust_inventory_v1",
  "CREATE OR REPLACE FUNCTION public.open_cash_session_v1",
  "CREATE OR REPLACE FUNCTION public.close_cash_session_v1",
  "company_id = public.current_company_id() OR public.is_super_admin()",
  "cash_session_one_open_per_company",
]) {
  assert.ok(
    managementMigration.includes(managementGuard),
    `Guarda gerencial ausente: ${managementGuard}`,
  );
}

const inventorySalesMigration = readFileSync(
  new URL("../supabase/migrations/20261023210000_foodcontrol_inventory_sales.sql", import.meta.url),
  "utf8",
);
for (const inventoryGuard of [
  "ADD COLUMN IF NOT EXISTS inventory_reserved_at timestamptz",
  "CREATE OR REPLACE FUNCTION public.attach_internal_order_customer_v1",
  "CREATE TRIGGER trg_attach_internal_order_customer",
  "NEW.customer_id IS NOT NULL OR _phone = ''",
  "CREATE OR REPLACE FUNCTION public.apply_order_inventory_delta_v1",
  "CREATE OR REPLACE FUNCTION public.reserve_order_item_inventory_v1",
  "Estoque insuficiente para %",
  "IF _delta > 0 THEN RETURN; END IF;",
  "jsonb_array_elements(_item.combo_components)",
  "CREATE TRIGGER trg_reserve_order_item_inventory",
  "CREATE OR REPLACE FUNCTION public.restore_cancelled_order_inventory_v1",
  "CREATE TRIGGER trg_restore_cancelled_order_inventory",
  "OLD.inventory_reserved_at IS NULL",
  "Baixa automática ao confirmar o pedido.",
  "Reposição automática após cancelamento.",
]) {
  assert.ok(
    inventorySalesMigration.includes(inventoryGuard),
    `Guarda de estoque ausente: ${inventoryGuard}`,
  );
}

const orderFinancialSyncMigration = readFileSync(
  new URL(
    "../supabase/migrations/20261024093000_foodcontrol_order_financial_sync.sql",
    import.meta.url,
  ),
  "utf8",
);
for (const financeGuard of [
  "CREATE OR REPLACE FUNCTION public.sync_order_financials_v1",
  "financial_entry_reference_order_unique",
  "cash_movement_sale_reference_order_unique",
  "NEW.status = 'entregue'",
  "NEW.status = 'cancelado'",
  "Lançamento automático ao concluir o pedido.",
  "CREATE TRIGGER trg_order_financial_sync",
]) {
  assert.ok(
    orderFinancialSyncMigration.includes(financeGuard),
    `Guarda de sincronização financeira ausente: ${financeGuard}`,
  );
}

const salesIntelligenceMigration = readFileSync(
  new URL(
    "../supabase/migrations/20261022233000_foodcontrol_sales_intelligence_v24.sql",
    import.meta.url,
  ),
  "utf8",
);
for (const analyticsGuard of [
  "CREATE OR REPLACE FUNCTION public.sales_intelligence_v1",
  "_company_id uuid := public.current_company_id()",
  "status <> 'cancelado'",
  "O período máximo é de 366 dias",
  "REVOKE ALL ON FUNCTION public.sales_intelligence_v1(date, date) FROM PUBLIC, anon",
  "GRANT EXECUTE ON FUNCTION public.sales_intelligence_v1(date, date) TO authenticated",
]) {
  assert.ok(
    salesIntelligenceMigration.includes(analyticsGuard),
    `Guarda de inteligência de vendas ausente: ${analyticsGuard}`,
  );
}

const menuProMigration = readFileSync(
  new URL("../supabase/migrations/20261022235900_foodcontrol_menu_pro_v26.sql", import.meta.url),
  "utf8",
);
for (const menuProGuard of [
  "CREATE TABLE IF NOT EXISTS public.menu_option_group",
  "CREATE TABLE IF NOT EXISTS public.menu_option_value",
  "CREATE TABLE IF NOT EXISTS public.menu_item_option_group",
  "publication_status = 'published'",
  "CREATE OR REPLACE FUNCTION public.save_menu_option_group_v1",
  "CREATE OR REPLACE FUNCTION public.save_menu_item_option_assignments_v1",
  "CREATE OR REPLACE FUNCTION public.create_public_order_v4",
  "CREATE OR REPLACE FUNCTION public.create_staff_order_v2",
  "Escolha as opções obrigatórias do produto",
  "price_delta * qty",
  "TO service_role",
]) {
  assert.ok(
    menuProMigration.includes(menuProGuard),
    `Guarda de cardápio Pro ausente: ${menuProGuard}`,
  );
}

const publicOrderApi = readFileSync(
  new URL("../src/routes/api/public/orders.ts", import.meta.url),
  "utf8",
);
assert.ok(publicOrderApi.includes('rpc("create_public_order_v6"'));
assert.ok(publicOrderApi.includes("consumePublicRateLimit"));
assert.ok(publicOrderApi.includes("options: line.options"));
assert.ok(publicOrderApi.includes('_source: "cardapio"'));
assert.equal(publicOrderApi.includes('rpc("apply_delivery_v27_pricing_v1"'), false);

const deliveryV27Migration = readFileSync(
  new URL("../supabase/migrations/20261023120000_foodcontrol_delivery_v27.sql", import.meta.url),
  "utf8",
);
for (const deliveryGuard of [
  "ai_ordering_enabled boolean NOT NULL DEFAULT false",
  "CREATE TABLE IF NOT EXISTS public.abandoned_cart",
  "pricing_strategy IN ('sum', 'highest')",
  "CREATE OR REPLACE FUNCTION public.quote_delivery_radius_v1",
  "CREATE TABLE IF NOT EXISTS public.promotion_campaign",
  "CREATE TABLE IF NOT EXISTS public.customer_wallet_ledger",
  "CREATE TABLE IF NOT EXISTS public.external_order_event",
  "UNIQUE(provider, provider_event_id)",
  "CREATE OR REPLACE FUNCTION public.apply_delivery_v27_pricing_v1",
  "CREATE OR REPLACE FUNCTION public.create_public_order_v5",
  "_local_order_time := _order.created_at AT TIME ZONE",
  "UPDATE public.abandoned_cart SET status='converted'",
]) {
  assert.ok(deliveryV27Migration.includes(deliveryGuard), `Guarda V2.7 ausente: ${deliveryGuard}`);
}

const hardeningMigration = readFileSync(
  new URL(
    "../supabase/migrations/20261023183000_foodcontrol_prepilot_hardening.sql",
    import.meta.url,
  ),
  "utf8",
);
for (const hardeningGuard of [
  "CREATE OR REPLACE FUNCTION public.create_own_company_v1",
  "DROP POLICY IF EXISTS co_insert_auth ON public.company",
  "DROP POLICY IF EXISTS cu_insert ON public.company_user",
  "REVOKE INSERT, UPDATE, DELETE ON TABLE public.company FROM authenticated",
  "GRANT UPDATE (",
  "CREATE OR REPLACE FUNCTION public.create_public_order_v6",
  "Limite mensal de pedidos atingido",
  "CREATE TABLE IF NOT EXISTS public.public_api_rate_limit",
  "CREATE OR REPLACE FUNCTION public.consume_public_rate_limit_v1",
]) {
  assert.ok(hardeningMigration.includes(hardeningGuard), `Hardening ausente: ${hardeningGuard}`);
}

const tenantAccess = readFileSync(new URL("../src/lib/tenant-access.ts", import.meta.url), "utf8");
for (const roleGuard of ["garcom", "cozinha", "entregador", "caixa", "canAccessTenantPath"]) {
  assert.ok(tenantAccess.includes(roleGuard), `Guarda de cargo ausente: ${roleGuard}`);
}

const ifoodWebhook = readFileSync(
  new URL("../src/routes/api/public/ifood-webhook.ts", import.meta.url),
  "utf8",
);
for (const ifoodGuard of [
  'request.headers.get("x-ifood-signature")',
  'hash: "SHA-256"',
  "status: 202",
  'onConflict: "provider,provider_event_id"',
]) {
  assert.ok(ifoodWebhook.includes(ifoodGuard), `Guarda do iFood ausente: ${ifoodGuard}`);
}

const menuImageUpload = readFileSync(
  new URL("../src/lib/menu-image-upload.ts", import.meta.url),
  "utf8",
);
for (const uploadGuard of [
  'canvas.toBlob(resolve, "image/webp", 0.86)',
  "MAX_INPUT_BYTES",
  "400 × 400",
]) {
  assert.ok(menuImageUpload.includes(uploadGuard), `Tratamento de foto ausente: ${uploadGuard}`);
}

const menuImage = readFileSync(new URL("../src/components/MenuImage.tsx", import.meta.url), "utf8");
for (const imageGuard of [
  "onError={() => setFailed(true)}",
  "imagem indisponível",
  'decoding="async"',
]) {
  assert.ok(menuImage.includes(imageGuard), `Fallback de imagem ausente: ${imageGuard}`);
}

const demoDataSource = readFileSync(new URL("../src/lib/demoData.ts", import.meta.url), "utf8");
assert.equal(
  demoDataSource.includes("Math.random"),
  false,
  "A demo deve gerar os mesmos valores no SSR e no navegador",
);
assert.equal(
  demoDataSource.includes("new Date()"),
  false,
  "As datas da demo devem permanecer determinísticas entre SSR e navegador",
);
for (const demoRoute of ["dashboard", "pedidos"]) {
  const source = readFileSync(
    new URL(`../src/routes/demo/${demoRoute}.tsx`, import.meta.url),
    "utf8",
  );
  assert.equal(
    source.includes("Date.now()"),
    false,
    `A tela demo/${demoRoute} não pode calcular idade pelo relógio durante a hidratação`,
  );
}

const offersPage = readFileSync(new URL("../src/routes/app/ofertas.tsx", import.meta.url), "utf8");
for (const offerGuard of [
  "original_price: base",
  "is_combo: true",
  "combo_components: components",
]) {
  assert.ok(offersPage.includes(offerGuard), `Guarda de oferta ausente: ${offerGuard}`);
}

const feedbackRoute = readFileSync(
  new URL("../src/routes/api/public/feedback.ts", import.meta.url),
  "utf8",
);
for (const feedbackGuard of [
  'order.status !== "entregue"',
  'insertError?.code === "23505"',
  "contentLength > 4096",
]) {
  assert.ok(
    feedbackRoute.includes(feedbackGuard),
    `Guarda de satisfação ausente: ${feedbackGuard}`,
  );
}

const masterFunctions = readFileSync(
  new URL("../src/lib/master.functions.ts", import.meta.url),
  "utf8",
);
for (const masterGuard of [
  "middleware([requireSupabaseAuth])",
  'supabase.rpc("is_super_admin")',
  "assertSuperAdmin(context.supabase)",
  'import("@/integrations/supabase/client.server")',
  'throw new Error("Acesso restrito ao superadmin.")',
]) {
  assert.ok(masterFunctions.includes(masterGuard), `Guarda do superadmin ausente: ${masterGuard}`);
}

const masterList = readFileSync(
  new URL("../src/routes/master/lista-restaurantes.tsx", import.meta.url),
  "utf8",
);
assert.ok(masterList.includes("useServerFn(listMasterRestaurants)"));
assert.equal(masterList.includes('from("company")'), false);

const masterUsage = readFileSync(
  new URL("../src/routes/master/planos-consumo.tsx", import.meta.url),
  "utf8",
);
assert.ok(masterUsage.includes("useServerFn(getMasterOrderUsage)"));
assert.ok(masterUsage.includes("Pedidos e consumo"));
assert.equal(masterUsage.includes('from("order")'), false);

const deliveryRoute = readFileSync(
  new URL("../src/routes/app/entregas.tsx", import.meta.url),
  "utf8",
);
assert.ok(deliveryRoute.includes("useServerFn(assignRestaurantOrderRider)"));
assert.equal(deliveryRoute.includes('update({ rider_id: riderId, status: "saiu" })'), false);

const orderFunctions = readFileSync(
  new URL("../src/lib/order.functions.ts", import.meta.url),
  "utf8",
);
assert.ok(orderFunctions.includes("export const assignRestaurantOrderRider"));
assert.ok(orderFunctions.includes("releaseRiderIfIdle"));
assert.ok(orderFunctions.includes('orderStatus: "saiu"'));

const deliveryDemo = readFileSync(
  new URL("../src/routes/demo/entregas.tsx", import.meta.url),
  "utf8",
);
assert.ok(deliveryDemo.includes("Rotas em andamento"));
assert.equal(deliveryDemo.includes("placeholder"), false);

const publicOrderingPage = readFileSync(
  new URL("../src/routes/pedir.$slug.tsx", import.meta.url),
  "utf8",
);
assert.ok(
  publicOrderingPage.includes("if (/\\/status\\/[^/]+\\/?$/.test(pathname)) return <Outlet />;"),
  "A rota pública do cardápio deve renderizar a tela filha de acompanhamento",
);
assert.ok(publicOrderingPage.includes("function OrderPage()"));

const superadminEntry = readFileSync(
  new URL("../src/routes/superadmin.tsx", import.meta.url),
  "utf8",
);
assert.ok(superadminEntry.includes('content: "noindex,nofollow"'));
assert.ok(superadminEntry.includes('supabase.rpc("is_super_admin")'));

const integrationFunctions = readFileSync(
  new URL("../src/lib/integration.functions.ts", import.meta.url),
  "utf8",
);
for (const integrationGuard of [
  "middleware([requireSupabaseAuth])",
  "assertSuperAdmin(context.supabase)",
  "getEvolutionRuntimeStatus",
  "testEvolutionProvider",
  'configured("CRON_SECRET")',
]) {
  assert.ok(
    integrationFunctions.includes(integrationGuard),
    `Guarda de integração ausente: ${integrationGuard}`,
  );
}

const integrationsPage = readFileSync(
  new URL("../src/routes/master/integracoes.tsx", import.meta.url),
  "utf8",
);
for (const integrationGuide of [
  "Nunca cole token ou API key no FoodControl",
  "Personalização continua no Lovable",
  "Checkout do pedido do restaurante",
  "Checkout da assinatura do SaaS",
  "Mesmo evento não processa duas vezes",
]) {
  assert.ok(
    integrationsPage.includes(integrationGuide),
    `Orientação de integração ausente: ${integrationGuide}`,
  );
}

const ifoodAdapter = readFileSync(new URL("../src/lib/ifood.server.ts", import.meta.url), "utf8");
for (const ifoodGuard of [
  "cancellationReasons",
  "requestCancellation",
  "startPreparation",
  "awaitingEvent: true",
  "aguarde o evento do entregador",
]) {
  assert.ok(ifoodAdapter.includes(ifoodGuard), `Fluxo oficial do iFood ausente: ${ifoodGuard}`);
}

const ifoodWebhookV28 = readFileSync(
  new URL("../src/routes/api/public/ifood-webhook.ts", import.meta.url),
  "utf8",
);
for (const webhookGuard of [
  "x-ifood-signature",
  "crypto.subtle.sign",
  "event_created_at",
  "ignoreDuplicates: true",
  "status: 202",
]) {
  assert.ok(
    ifoodWebhookV28.includes(webhookGuard),
    `Guarda do webhook iFood ausente: ${webhookGuard}`,
  );
}

const ifoodSync = readFileSync(new URL("../src/lib/ifood-sync.server.ts", import.meta.url), "utf8");
for (const syncGuard of [
  "ORDER_PATCHED",
  "CANCELLATION_REQUEST_FAILED",
  "dead_lettered_at",
  "acknowledgedEventIds",
  "cardBrand",
  "paymentChangeFor",
]) {
  assert.ok(ifoodSync.includes(syncGuard), `Conciliação iFood ausente: ${syncGuard}`);
}

const kitchenPage = readFileSync(new URL("../src/routes/app/cozinha.tsx", import.meta.url), "utf8");
for (const kitchenGuard of [
  "Modo Cozinha",
  "refetchInterval: 5_000",
  "requestFullscreen",
  "Impressora desta estação",
  "printKitchenOrder",
]) {
  assert.ok(kitchenPage.includes(kitchenGuard), `Operação de cozinha ausente: ${kitchenGuard}`);
}

const authMiddleware = readFileSync(
  new URL("../src/integrations/supabase/auth-middleware.ts", import.meta.url),
  "utf8",
);
// Generated server files read config at runtime (process.env) or via the Vite env.
const readsEnv = (src, name) =>
  src.includes(`import.meta.env.VITE_${name}`) || src.includes(`process.env['${name}']`);
assert.ok(readsEnv(authMiddleware, "SUPABASE_URL"));
assert.ok(readsEnv(authMiddleware, "SUPABASE_PUBLISHABLE_KEY"));

const serverClient = readFileSync(
  new URL("../src/integrations/supabase/client.server.ts", import.meta.url),
  "utf8",
);
assert.ok(readsEnv(serverClient, "SUPABASE_URL"));
assert.equal(serverClient.includes("import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY"), false);

const viteConfig = readFileSync(new URL("../vite.config.ts", import.meta.url), "utf8");
assert.ok(viteConfig.includes("foodcontrol-normalize-remixed-cloud-env"));
assert.equal(
  normalizeRemixedSupabaseEnvAccess(
    "const url = import.meta.env['VITE_SUPABASE_URL']; const key = import.meta.env[\"VITE_SUPABASE_PUBLISHABLE_KEY\"]",
  ),
  "const url = import.meta.env.VITE_SUPABASE_URL; const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY",
);
const regeneratedClient = injectLovableCloudRuntimeEnvAccess(
  "const url = import.meta.env['VITE_SUPABASE_URL']; const key = import.meta.env[\"VITE_SUPABASE_PUBLISHABLE_KEY\"];",
);
assert.match(regeneratedClient, /__FOODCONTROL_LOVABLE_CLOUD__\?\.url/);
assert.match(regeneratedClient, /__FOODCONTROL_LOVABLE_CLOUD__\?\.publishableKey/);
assert.equal(
  injectLovableCloudRuntimeEnvAccess(regeneratedClient),
  regeneratedClient,
  "runtime env injection must be idempotent",
);
assert.deepEqual(
  lovableCloudClientEnvDefines({
    SUPABASE_URL: "https://student-clone.example.test",
    SUPABASE_PUBLISHABLE_KEY: "public-clone-key",
    SUPABASE_SERVICE_ROLE_KEY: "must-never-reach-the-browser",
  }),
  {
    "import.meta.env.VITE_SUPABASE_URL": '"https://student-clone.example.test"',
    "process.env.SUPABASE_URL": '"https://student-clone.example.test"',
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": '"public-clone-key"',
    "process.env.SUPABASE_PUBLISHABLE_KEY": '"public-clone-key"',
  },
);
assert.deepEqual(lovableCloudClientEnvDefines({ SUPABASE_SERVICE_ROLE_KEY: "secret" }), {});
assert.deepEqual(
  lovableCloudPublicConfig({
    SUPABASE_URL: "https://student-clone.example.test",
    SUPABASE_PUBLISHABLE_KEY: "public-clone-key",
    SUPABASE_SERVICE_ROLE_KEY: "must-never-reach-the-browser",
  }),
  {
    url: "https://student-clone.example.test",
    publishableKey: "public-clone-key",
  },
);
const runtimeCloudScript = lovableCloudPublicConfigScript({
  SUPABASE_URL: "https://student-clone.example.test/<unsafe>",
  SUPABASE_PUBLISHABLE_KEY: "public-clone-key",
  SUPABASE_SERVICE_ROLE_KEY: "must-never-reach-the-browser",
});
assert.match(runtimeCloudScript, /^globalThis\.__FOODCONTROL_LOVABLE_CLOUD__=/);
assert.match(runtimeCloudScript, /\\u003cunsafe>/);
assert.doesNotMatch(runtimeCloudScript, /must-never-reach-the-browser/);

console.log(
  "FoodControl V2: automação, status, horários, selos, growth, SQL, webhook, integrações, satisfação e superadmin validados.",
);
