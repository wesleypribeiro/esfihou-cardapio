/* eslint-disable @typescript-eslint/no-explicit-any -- Aggregates span new migration tables until cloud types are regenerated. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { slugify } from "@/lib/format";

async function assertSuperAdmin(supabase: any) {
  const { data, error } = await supabase.rpc("is_super_admin");
  if (error) throw new Error(`Não foi possível validar o acesso administrativo: ${error.message}`);
  if (data !== true) throw new Error("Acesso restrito ao superadmin.");
}

function safeDate(value: string | undefined, fallback: Date) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function brazilCalendarMonth(offset = 0) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "numeric",
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value) - 1 + offset;
  const from = new Date(Date.UTC(year, month, 1, 3));
  const to = new Date(Date.UTC(year, month + 1, 1, 3));
  return { from: from.toISOString(), to: to.toISOString() };
}

const rangeSchema = z
  .object({ from: z.string().optional(), to: z.string().optional() })
  .optional()
  .transform((input) => {
    const now = new Date();
    const defaultFrom = new Date(now);
    defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 29);
    const from = safeDate(input?.from, defaultFrom);
    const to = safeDate(input?.to, now);
    to.setUTCHours(23, 59, 59, 999);
    if (from > to) throw new Error("A data inicial precisa ser anterior à final.");
    return { from: from.toISOString(), to: to.toISOString() };
  });

export const getMasterOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => rangeSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const [
      companiesResult,
      ordersResult,
      customersResult,
      whatsappResult,
      feedbackResult,
      menuResult,
    ] = await Promise.all([
      db
        .from("company")
        .select(
          "id,name,slug,status,plano,valor_mensal,trial_ate,ultimo_acesso,created_at,email,telefone,whatsapp",
        ),
      db
        .from("order")
        .select("id,company_id,total,status,created_at")
        .gte("created_at", data.from)
        .lte("created_at", data.to),
      db.from("customer").select("id,company_id"),
      db.from("whatsapp_instances").select("company_id,status,last_connected_at"),
      db
        .from("order_feedback")
        .select("company_id,rating,created_at")
        .gte("created_at", data.from)
        .lte("created_at", data.to),
      db.from("menu_item").select("company_id,available"),
    ]);

    const firstError = [
      companiesResult.error,
      ordersResult.error,
      customersResult.error,
      whatsappResult.error,
      feedbackResult.error,
      menuResult.error,
    ].find(Boolean);
    if (firstError)
      throw new Error(`Não foi possível montar a visão global: ${firstError.message}`);

    const companies = companiesResult.data ?? [];
    const orders = ordersResult.data ?? [];
    const customers = customersResult.data ?? [];
    const whatsapp = whatsappResult.data ?? [];
    const feedback = feedbackResult.data ?? [];
    const menu = menuResult.data ?? [];
    const now = Date.now();
    const sevenDays = now + 7 * 86_400_000;
    const fourteenDaysAgo = now - 14 * 86_400_000;
    const connectedIds = new Set(
      whatsapp.filter((row: any) => row.status === "connected").map((row: any) => row.company_id),
    );
    const menuCount = new Map<string, number>();
    for (const item of menu) {
      if (item.available) menuCount.set(item.company_id, (menuCount.get(item.company_id) ?? 0) + 1);
    }
    const validOrders = orders.filter((order: any) => order.status !== "cancelado");
    const revenue = validOrders.reduce(
      (sum: number, order: any) => sum + Number(order.total ?? 0),
      0,
    );
    const active = companies.filter((company: any) => company.status === "active");
    const trial = companies.filter((company: any) => company.status === "trial");
    const suspended = companies.filter((company: any) =>
      ["suspended", "inactive"].includes(company.status),
    );
    const delinquent = companies.filter((company: any) => company.status === "inadimplente");
    const mrr = active.reduce(
      (sum: number, company: any) => sum + Number(company.valor_mensal ?? 0),
      0,
    );

    const attention = companies
      .flatMap((company: any) => {
        const rows: Array<{
          companyId: string;
          company: string;
          kind: string;
          detail: string;
          tone: string;
        }> = [];
        const trialAt = company.trial_ate ? new Date(company.trial_ate).getTime() : 0;
        if (company.status === "inadimplente") {
          rows.push({
            companyId: company.id,
            company: company.name,
            kind: "Pagamento",
            detail: "Restaurante marcado como inadimplente",
            tone: "red",
          });
        }
        if (company.status === "trial" && trialAt >= now && trialAt <= sevenDays) {
          const days = Math.max(0, Math.ceil((trialAt - now) / 86_400_000));
          rows.push({
            companyId: company.id,
            company: company.name,
            kind: "Trial",
            detail: `Teste termina em ${days} dia${days === 1 ? "" : "s"}`,
            tone: "amber",
          });
        }
        if (["active", "trial"].includes(company.status) && !connectedIds.has(company.id)) {
          rows.push({
            companyId: company.id,
            company: company.name,
            kind: "WhatsApp",
            detail: "Ainda não há conexão ativa",
            tone: "blue",
          });
        }
        if (
          ["active", "trial"].includes(company.status) &&
          (menuCount.get(company.id) ?? 0) === 0
        ) {
          rows.push({
            companyId: company.id,
            company: company.name,
            kind: "Cardápio",
            detail: "Nenhum item disponível",
            tone: "violet",
          });
        }
        if (
          company.status === "active" &&
          company.ultimo_acesso &&
          new Date(company.ultimo_acesso).getTime() < fourteenDaysAgo
        ) {
          rows.push({
            companyId: company.id,
            company: company.name,
            kind: "Uso",
            detail: "Sem acesso há mais de 14 dias",
            tone: "zinc",
          });
        }
        return rows;
      })
      .slice(0, 12);

    const fromTime = new Date(data.from).getTime();
    const toTime = new Date(data.to).getTime();
    const rangeDays = Math.max(1, Math.ceil((toTime - fromTime) / 86_400_000));
    const bucketCount = Math.min(12, rangeDays);
    const bucketSize = Math.max(1, Math.ceil(rangeDays / bucketCount));
    const series = Array.from({ length: bucketCount }, (_, index) => {
      const start = fromTime + index * bucketSize * 86_400_000;
      const end = Math.min(toTime + 1, start + bucketSize * 86_400_000);
      const bucketOrders = validOrders.filter((order: any) => {
        const created = new Date(order.created_at).getTime();
        return created >= start && created < end;
      });
      return {
        label: new Date(start).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }),
        pedidos: bucketOrders.length,
        receita: bucketOrders.reduce(
          (sum: number, order: any) => sum + Number(order.total ?? 0),
          0,
        ),
      };
    });

    const perCompany = new Map<string, { orders: number; revenue: number }>();
    for (const order of validOrders) {
      const row = perCompany.get(order.company_id) ?? { orders: 0, revenue: 0 };
      row.orders += 1;
      row.revenue += Number(order.total ?? 0);
      perCompany.set(order.company_id, row);
    }
    const topRestaurants = companies
      .map((company: any) => ({
        id: company.id,
        name: company.name,
        slug: company.slug,
        status: company.status,
        plan: company.plano,
        ...(perCompany.get(company.id) ?? { orders: 0, revenue: 0 }),
      }))
      .sort((a: any, b: any) => b.revenue - a.revenue)
      .slice(0, 6);

    return {
      range: { from: data.from.slice(0, 10), to: data.to.slice(0, 10) },
      stats: {
        restaurants: companies.length,
        active: active.length,
        trial: trial.length,
        suspended: suspended.length,
        delinquent: delinquent.length,
        mrr,
        orders: validOrders.length,
        revenue,
        averageTicket: validOrders.length ? revenue / validOrders.length : 0,
        customers: customers.length,
        whatsappConnected: connectedIds.size,
        averageRating: feedback.length
          ? feedback.reduce((sum: number, row: any) => sum + Number(row.rating), 0) /
            feedback.length
          : 0,
      },
      attention,
      series,
      topRestaurants,
      recentRestaurants: [...companies]
        .sort(
          (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
        )
        .slice(0, 6),
    };
  });

const listSchema = z
  .object({
    search: z.string().max(120).optional(),
    status: z.enum(["all", "trial", "active", "inadimplente", "suspended", "inactive"]).optional(),
    plan: z.enum(["all", "starter", "pro", "enterprise"]).optional(),
  })
  .optional()
  .transform((input) => ({
    search: input?.search?.trim().toLocaleLowerCase("pt-BR") ?? "",
    status: input?.status ?? "all",
    plan: input?.plan ?? "all",
  }));

export const listMasterRestaurants = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => listSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const [companiesResult, ordersResult, customersResult, menuResult, teamResult, whatsappResult] =
      await Promise.all([
        db.from("company").select("*").order("created_at", { ascending: false }),
        db.from("order").select("company_id,total,status,created_at").gte("created_at", since),
        db.from("customer").select("company_id"),
        db.from("menu_item").select("company_id,available"),
        db.from("company_user").select("company_id,ativo"),
        db.from("whatsapp_instances").select("company_id,status,last_connected_at,phone_number"),
      ]);
    const firstError = [
      companiesResult.error,
      ordersResult.error,
      customersResult.error,
      menuResult.error,
      teamResult.error,
      whatsappResult.error,
    ].find(Boolean);
    if (firstError)
      throw new Error(`Não foi possível carregar os restaurantes: ${firstError.message}`);

    const aggregate = <T extends Record<string, any>>(
      rows: T[],
      accept: (row: T) => boolean = () => true,
    ) => {
      const counts = new Map<string, number>();
      for (const row of rows) {
        if (accept(row)) counts.set(row.company_id, (counts.get(row.company_id) ?? 0) + 1);
      }
      return counts;
    };
    const orderCount = aggregate(ordersResult.data ?? [], (row) => row.status !== "cancelado");
    const orderRevenue = new Map<string, number>();
    for (const order of ordersResult.data ?? []) {
      if (order.status === "cancelado") continue;
      orderRevenue.set(
        order.company_id,
        (orderRevenue.get(order.company_id) ?? 0) + Number(order.total ?? 0),
      );
    }
    const customerCount = aggregate(customersResult.data ?? []);
    const menuCount = aggregate(menuResult.data ?? [], (row) => row.available === true);
    const teamCount = aggregate(teamResult.data ?? [], (row) => row.ativo === true);
    const whatsappByCompany = new Map(
      (whatsappResult.data ?? []).map((row: any) => [row.company_id, row]),
    );

    const all = (companiesResult.data ?? []).map((company: any) => ({
      ...company,
      orders30d: orderCount.get(company.id) ?? 0,
      revenue30d: orderRevenue.get(company.id) ?? 0,
      customers: customerCount.get(company.id) ?? 0,
      menuItems: menuCount.get(company.id) ?? 0,
      teamMembers: teamCount.get(company.id) ?? 0,
      whatsapp: whatsappByCompany.get(company.id) ?? null,
    }));
    const filtered = all.filter((company: any) => {
      const haystack =
        `${company.name} ${company.slug} ${company.email ?? ""} ${company.telefone ?? ""}`.toLocaleLowerCase(
          "pt-BR",
        );
      return (
        (!data.search || haystack.includes(data.search)) &&
        (data.status === "all" || company.status === data.status) &&
        (data.plan === "all" || company.plano === data.plan)
      );
    });
    return {
      rows: filtered,
      stats: {
        total: all.length,
        active: all.filter((company: any) => company.status === "active").length,
        trial: all.filter((company: any) => company.status === "trial").length,
        attention: all.filter((company: any) => company.status === "inadimplente").length,
        whatsappConnected: all.filter((company: any) => company.whatsapp?.status === "connected")
          .length,
      },
    };
  });

export const getMasterOrderUsage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const current = brazilCalendarMonth(0);
    const previous = brazilCalendarMonth(-1);
    const [companiesResult, currentOrdersResult, previousOrdersResult] = await Promise.all([
      db
        .from("company")
        .select(
          "id,name,slug,status,plano,valor_mensal,billing_cycle,monthly_order_limit,orders_unlimited,billing_day,overage_allowed,plan_notes",
        )
        .order("name"),
      db
        .from("order")
        .select("company_id,status,total,created_at")
        .gte("created_at", current.from)
        .lt("created_at", current.to),
      db
        .from("order")
        .select("company_id,status")
        .gte("created_at", previous.from)
        .lt("created_at", previous.to),
    ]);
    const firstError = [
      companiesResult.error,
      currentOrdersResult.error,
      previousOrdersResult.error,
    ].find(Boolean);
    if (firstError) throw new Error(`Não foi possível calcular o consumo: ${firstError.message}`);

    const currentUsage = new Map<string, { orders: number; volume: number }>();
    for (const order of currentOrdersResult.data ?? []) {
      if (order.status === "cancelado") continue;
      const row = currentUsage.get(order.company_id) ?? { orders: 0, volume: 0 };
      row.orders += 1;
      row.volume += Number(order.total ?? 0);
      currentUsage.set(order.company_id, row);
    }
    const previousUsage = new Map<string, number>();
    for (const order of previousOrdersResult.data ?? []) {
      if (order.status === "cancelado") continue;
      previousUsage.set(order.company_id, (previousUsage.get(order.company_id) ?? 0) + 1);
    }

    const now = new Date();
    const dayOfMonth = Number(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Sao_Paulo",
        day: "numeric",
      }).format(now),
    );
    const daysInMonth = Math.round(
      (new Date(current.to).getTime() - new Date(current.from).getTime()) / 86_400_000,
    );
    const rows = (companiesResult.data ?? []).map((company: any) => {
      const usage = currentUsage.get(company.id) ?? { orders: 0, volume: 0 };
      const limit = Number(company.monthly_order_limit || 150);
      const unlimited = company.orders_unlimited === true;
      const percent = unlimited ? 0 : Math.round((usage.orders / Math.max(1, limit)) * 100);
      return {
        ...company,
        ordersMonth: usage.orders,
        volumeMonth: usage.volume,
        ordersPreviousMonth: previousUsage.get(company.id) ?? 0,
        projectedOrders: Math.round((usage.orders / Math.max(1, dayOfMonth)) * daysInMonth),
        usagePercent: percent,
        overage: unlimited ? 0 : Math.max(0, usage.orders - limit),
        usageStatus: unlimited
          ? "unlimited"
          : percent >= 100
            ? "over"
            : percent >= 80
              ? "attention"
              : "ok",
      };
    });
    return {
      period: { from: current.from, to: current.to },
      rows,
      stats: {
        orders: rows.reduce((sum: number, row: any) => sum + row.ordersMonth, 0),
        mrr: rows
          .filter((row: any) => row.status === "active")
          .reduce((sum: number, row: any) => sum + Number(row.valor_mensal ?? 0), 0),
        attention: rows.filter((row: any) => ["attention", "over"].includes(row.usageStatus))
          .length,
        over: rows.filter((row: any) => row.usageStatus === "over").length,
      },
    };
  });

const orderPlanSchema = z.object({
  companyId: z.string().uuid(),
  plan: z.enum(["starter", "pro", "enterprise"]),
  monthlyValue: z.number().min(0).max(1_000_000),
  billingCycle: z.enum(["monthly", "annual"]),
  monthlyOrderLimit: z.number().int().min(1).max(1_000_000),
  ordersUnlimited: z.boolean(),
  billingDay: z.number().int().min(1).max(28),
  overageAllowed: z.boolean(),
  notes: z.string().trim().max(1000),
});

export const updateMasterOrderPlan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => orderPlanSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await (supabaseAdmin as any)
      .from("company")
      .update({
        plano: data.plan,
        valor_mensal: data.monthlyValue,
        billing_cycle: data.billingCycle,
        monthly_order_limit: data.monthlyOrderLimit,
        orders_unlimited: data.ordersUnlimited,
        billing_day: data.billingDay,
        overage_allowed: data.overageAllowed,
        plan_notes: data.notes || null,
      })
      .eq("id", data.companyId)
      .select("id,plano,valor_mensal,billing_cycle,monthly_order_limit,orders_unlimited")
      .maybeSingle();
    if (error) throw new Error(`Não foi possível atualizar o plano: ${error.message}`);
    if (!row) throw new Error("Restaurante não encontrado.");
    return row;
  });

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  plan: z.enum(["starter", "pro", "enterprise"]),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  phone: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .refine((value) => !value || value.length === 10 || value.length === 11, "Telefone inválido"),
  cnpj: z
    .string()
    .transform((value) => value.replace(/\D/g, ""))
    .refine((value) => !value || value.length === 14, "CNPJ inválido"),
  trialDays: z.number().int().min(0).max(90),
});

export const createMasterRestaurant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => createSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const values = { starter: 99.99, pro: 199.99, enterprise: 299.99 } as const;
    const limits = { starter: 150, pro: 250, enterprise: 500 } as const;
    const base = slugify(data.name) || "restaurante";
    const trialAt = new Date(Date.now() + data.trialDays * 86_400_000).toISOString();
    const db = supabaseAdmin as any;
    const { data: row, error } = await db
      .from("company")
      .insert({
        name: data.name,
        slug: `${base}-${Math.random().toString(36).slice(2, 7)}`,
        plano: data.plan,
        valor_mensal: values[data.plan],
        monthly_order_limit: limits[data.plan],
        status: data.trialDays > 0 ? "trial" : "active",
        trial_ate: trialAt,
        email: data.email || null,
        telefone: data.phone || null,
        cnpj: data.cnpj || null,
      })
      .select("id,name,slug,status,plano,trial_ate")
      .single();
    if (error) throw new Error(`Não foi possível criar o restaurante: ${error.message}`);
    return row;
  });

const statusSchema = z.object({
  companyId: z.string().uuid(),
  status: z.enum(["trial", "active", "inadimplente", "suspended", "inactive"]),
});

export const updateMasterRestaurantStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => statusSchema.parse(input))
  .handler(async ({ context, data }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await (supabaseAdmin as any)
      .from("company")
      .update({ status: data.status })
      .eq("id", data.companyId)
      .select("id,status")
      .maybeSingle();
    if (error) throw new Error(`Não foi possível atualizar o restaurante: ${error.message}`);
    if (!row) throw new Error("Restaurante não encontrado.");
    return row;
  });
