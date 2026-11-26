import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";

const orderId = "d9428888-122b-4b40-9c8b-250f3fb87371";
const companyId = "6fd36067-9b3d-4a49-a5d6-7f86f9ae5921";
const orderToken = "647c5a66-c403-4785-85c1-1a0934e715c7";
const appPort = 8181;
const supabasePort = 9191;

const company = {
  id: companyId,
  name: "Restaurante de Teste",
  slug: "restaurante-teste",
  cor_primaria: "#dc2626",
  logo_url: null,
  satisfaction_enabled: true,
};
const order = {
  id: orderId,
  status: "preparo",
  total: 58,
  subtotal: 50,
  delivery_fee: 8,
  discount: 0,
  payment_method: "card_on_delivery",
  payment_change_for: null,
  scheduled_for: null,
  eta_minutes: 45,
  created_at: "2026-10-21T18:00:00.000Z",
  type: "delivery",
  order_item: [
    {
      name: "Smash",
      qty: 1,
      total: 50,
      extras: [{ name: "Bacon", qty: 2 }],
    },
  ],
};
const rpcCalls = [];
const couponQueries = [];
const feedbackInserts = [];

const supabase = createServer((request, response) => {
  const url = new URL(request.url || "/", `http://127.0.0.1:${supabasePort}`);
  response.setHeader("Content-Type", "application/json");
  if (url.pathname === "/rest/v1/company") {
    const slug = url.searchParams.get("slug") || "";
    response.end(JSON.stringify(slug === "eq.restaurante-teste" ? company : null));
    return;
  }
  if (url.pathname === "/rest/v1/order") {
    if (request.method === "PATCH") {
      response.end(JSON.stringify([]));
      return;
    }
    const requestedOrder = url.searchParams.get("id") || "";
    const requestedCompany = url.searchParams.get("company_id") || "";
    response.end(
      JSON.stringify(
        requestedOrder === `eq.${orderId}` && requestedCompany === `eq.${companyId}` ? order : null,
      ),
    );
    return;
  }
  if (url.pathname === "/rest/v1/coupon") {
    const code = url.searchParams.get("code") || "";
    couponQueries.push(code);
    response.end(
      JSON.stringify(
        code === "eq.VOLTE10"
          ? {
              code: "VOLTE10",
              discount_type: "percent",
              discount_value: 10,
              min_order: 30,
              max_uses: 100,
              uses_count: 1,
              starts_at: null,
              ends_at: null,
            }
          : null,
      ),
    );
    return;
  }
  if (url.pathname === "/rest/v1/order_feedback" && request.method === "GET") {
    response.end(
      JSON.stringify(
        feedbackInserts.length ? { id: "f3921f62-e892-476a-b182-bf25b038b799" } : null,
      ),
    );
    return;
  }
  if (url.pathname === "/rest/v1/order_feedback" && request.method === "POST") {
    let body = "";
    request.on("data", (chunk) => {
      body += String(chunk);
    });
    request.on("end", () => {
      if (feedbackInserts.length) {
        response.statusCode = 409;
        response.end(JSON.stringify({ code: "23505", message: "duplicate feedback" }));
        return;
      }
      feedbackInserts.push(JSON.parse(body));
      response.statusCode = 201;
      response.end(JSON.stringify([]));
    });
    return;
  }
  if (url.pathname === "/rest/v1/rpc/consume_public_rate_limit_v1" && request.method === "POST") {
    response.end(JSON.stringify(true));
    return;
  }
  if (url.pathname === "/rest/v1/rpc/create_public_order_v6" && request.method === "POST") {
    let body = "";
    request.on("data", (chunk) => {
      body += String(chunk);
    });
    request.on("end", () => {
      rpcCalls.push(JSON.parse(body));
      response.end(JSON.stringify(orderId));
    });
    return;
  }
  response.statusCode = 404;
  response.end(JSON.stringify({ message: `Unexpected mock path: ${url.pathname}` }));
});

supabase.listen(supabasePort, "127.0.0.1");
await once(supabase, "listening");

const vite = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", String(appPort)],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      SUPABASE_URL: `http://127.0.0.1:${supabasePort}`,
      SUPABASE_SERVICE_ROLE_KEY: "integration-service-role-key",
      SUPABASE_PUBLISHABLE_KEY: "integration-publishable-key",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

let serverOutput = "";
vite.stdout.on("data", (chunk) => {
  serverOutput += String(chunk);
});
vite.stderr.on("data", (chunk) => {
  serverOutput += String(chunk);
});

async function waitForApp() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${appPort}/`);
      if (response.ok) return;
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Vite did not start.\n${serverOutput}`);
}

try {
  await waitForApp();
  const valid = await fetch(
    `http://127.0.0.1:${appPort}/api/public/order-status?slug=restaurante-teste&orderId=${orderId}`,
  );
  assert.equal(valid.status, 200);
  assert.equal(valid.headers.get("cache-control"), "no-store");
  const payload = await valid.json();
  assert.equal(payload.restaurant.name, company.name);
  assert.equal(payload.order.id, orderId);
  assert.equal(payload.order.order_item[0].extras[0].qty, 2);

  const wrongRestaurant = await fetch(
    `http://127.0.0.1:${appPort}/api/public/order-status?slug=outro-restaurante&orderId=${orderId}`,
  );
  assert.equal(wrongRestaurant.status, 404);

  const invalidOrder = await fetch(
    `http://127.0.0.1:${appPort}/api/public/order-status?slug=restaurante-teste&orderId=invalido`,
  );
  assert.equal(invalidOrder.status, 400);

  const validCoupon = await fetch(`http://127.0.0.1:${appPort}/api/public/coupons/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug: "restaurante-teste", code: "volte10" }),
  });
  assert.equal(validCoupon.status, 200);
  assert.deepEqual(await validCoupon.json(), {
    code: "VOLTE10",
    type: "percent",
    value: 10,
    minOrder: 30,
  });
  assert.deepEqual(couponQueries, ["eq.VOLTE10"]);

  const wildcardCoupon = await fetch(`http://127.0.0.1:${appPort}/api/public/coupons/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug: "restaurante-teste", code: "%" }),
  });
  assert.equal(wildcardCoupon.status, 400);
  assert.deepEqual(couponQueries, ["eq.VOLTE10"]);

  const checkout = await fetch(`http://127.0.0.1:${appPort}/api/public/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: "restaurante-teste",
      customer: {
        name: "Cliente Teste",
        phone: "5511999999999",
        address: {
          street: "Rua de Teste",
          number: "100",
          complement: "",
          neighborhood: "Centro",
          reference: "",
        },
        notes: "Sem cebola",
      },
      orderType: "delivery",
      deliveryZoneId: null,
      paymentMethod: "card_on_delivery",
      changeFor: null,
      scheduledFor: null,
      couponCode: null,
      orderToken,
      lines: [
        {
          menuItemId: "4f16f77e-b06b-4736-a785-6336088334ca",
          qty: 1,
          extras: [{ id: "af8781a0-d454-4a65-a9ee-6ae439de65af", qty: 2 }],
          options: [{ id: "bc4e37aa-789a-4a63-bcb9-e4d0f9a9a44a", qty: 1 }],
          notes: "",
        },
      ],
    }),
  });
  assert.equal(checkout.status, 201);
  assert.deepEqual(await checkout.json(), { orderId });
  assert.equal(rpcCalls.length, 1);
  assert.equal(rpcCalls[0]._client_token, orderToken);
  assert.deepEqual(rpcCalls[0]._lines[0].extras, [
    { id: "af8781a0-d454-4a65-a9ee-6ae439de65af", qty: 2 },
  ]);
  assert.deepEqual(rpcCalls[0]._lines[0].options, [
    { id: "bc4e37aa-789a-4a63-bcb9-e4d0f9a9a44a", qty: 1 },
  ]);

  const invalidPayment = await fetch(`http://127.0.0.1:${appPort}/api/public/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: "restaurante-teste",
      customer: { name: "Cliente", phone: "5511999999999", address: "", notes: "" },
      orderType: "pickup",
      paymentMethod: "pix",
      changeFor: null,
      scheduledFor: null,
      couponCode: null,
      orderToken: "a0ab6d6e-1cd7-4646-bfd8-16cbeb767c28",
      lines: [],
    }),
  });
  assert.equal(invalidPayment.status, 400);
  assert.equal(rpcCalls.length, 1);

  const prematureFeedback = await fetch(`http://127.0.0.1:${appPort}/api/public/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: "restaurante-teste",
      orderId,
      rating: 5,
      comment: "Muito bom",
      wouldOrderAgain: true,
    }),
  });
  assert.equal(prematureFeedback.status, 409);
  assert.equal(feedbackInserts.length, 0);

  order.status = "entregue";
  const feedback = await fetch(`http://127.0.0.1:${appPort}/api/public/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: "restaurante-teste",
      orderId,
      rating: 5,
      comment: "Muito bom",
      wouldOrderAgain: true,
    }),
  });
  assert.equal(feedback.status, 201);
  assert.deepEqual(await feedback.json(), { ok: true });
  assert.equal(feedbackInserts.length, 1);
  assert.equal(feedbackInserts[0].company_id, companyId);

  const duplicateFeedback = await fetch(`http://127.0.0.1:${appPort}/api/public/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: "restaurante-teste",
      orderId,
      rating: 4,
      comment: "Ainda bom",
      wouldOrderAgain: true,
    }),
  });
  assert.equal(duplicateFeedback.status, 409);

  const statusAfterFeedback = await fetch(
    `http://127.0.0.1:${appPort}/api/public/order-status?slug=restaurante-teste&orderId=${orderId}`,
  );
  assert.equal(statusAfterFeedback.status, 200);
  assert.equal((await statusAfterFeedback.json()).feedbackSubmitted, true);

  console.log(
    "FoodControl V2 integration: status seguro, cupom exato, checkout na entrega e satisfação pós-entrega validados.",
  );
} finally {
  vite.kill("SIGTERM");
  await Promise.race([once(vite, "exit"), new Promise((resolve) => setTimeout(resolve, 2_000))]);
  await new Promise((resolve) => supabase.close(resolve));
}
