/* eslint-disable @typescript-eslint/no-explicit-any -- Growth fields are added by the isolated migration. */
import { createFileRoute, useParams, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { brl } from "@/lib/format";
import { dietaryTagLabel } from "@/lib/menu-tags";
import { formatBrazilPhone, isValidBrazilPhone, normalizeBrazilPhone } from "@/lib/input-format";
import { DEFAULT_RESTAURANT_TIME_ZONE, restaurantOpenAt } from "@/lib/restaurant-hours";
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  LocateFixed,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Store,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { MenuImage } from "@/components/MenuImage";
import {
  calculateMenuOptionDelta,
  listSelectedMenuOptions,
  setMenuOptionQuantity,
  validateMenuOptionSelection,
  type MenuOptionGroup,
  type MenuOptionValue,
  type SelectedMenuOption,
} from "@/lib/menu-options";
import { BASE_PATH, caminho } from "@/lib/base-path";

// Esfihou!: cupom, cashback e aviso por WhatsApp ficam desligados no cardápio.
const RECURSOS_EXTRAS = false;

export const Route = createFileRoute("/pedir/$slug")({
  head: ({ params }) => ({
    meta: [
      { title: "Cardápio | Esfihou!, esfihas delivery em Campos do Jordão" },
      {
        name: "description",
        content: "Cardápio do Esfihou! com preços. Peça para entregar ou para retirar no Capivari.",
      },
    ],
  }),
  // Herdado do Café da Ane: o QR Code de cada mesa abre /pedir/<slug>?mesa=<qr_token>.
  validateSearch: (search: Record<string, unknown>): { mesa?: string } => {
    const mesa = typeof search.mesa === "string" ? search.mesa.trim() : "";
    return /^[0-9a-f-]{36}$/i.test(mesa) ? { mesa } : {};
  },
  component: Page,
});

type Item = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  category_id: string | null;
  image_url: string | null;
  featured: boolean;
  dietary_tags: string[];
  original_price: number | null;
  promotion_label: string | null;
  is_combo: boolean;
  publication_status: "draft" | "published" | "archived";
};
type Cat = { id: string; name: string };
type Extra = { id: string; menu_item_id: string; name: string; price: number; max_qty: number };
type CartExtra = Extra & { qty: number };
type CartLine = {
  uid: string;
  item: Item;
  qty: number;
  extras: CartExtra[];
  options: SelectedMenuOption[];
  notes: string;
  unit: number;
  total: number;
};
type AppliedCoupon = { code: string; type: "fixed" | "percent"; value: number; minOrder: number };
type DeliveryZone = {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
  delivery_fee: number | null;
  min_order: number | null;
  eta_minutes: number;
  zone_type: "neighborhood" | "radius";
};
type PaymentMethod =
  "cash_on_delivery" | "credit_card_on_delivery" | "debit_card_on_delivery" | "pix_on_delivery";

function localDateTimeValue(date: Date) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function restaurantClock(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value || "";
  return {
    day: WEEKDAY_INDEX[part("weekday")] ?? date.getDay(),
    time: `${part("hour")}:${part("minute")}:${part("second")}`,
  };
}

function Page() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (/\/status\/[^/]+\/?$/.test(pathname)) return <Outlet />;
  return <OrderPage />;
}

function OrderPage() {
  const { slug } = useParams({ from: "/pedir/$slug" });
  const orderToken = useRef<string | null>(null);
  const recoveryLoaded = useRef(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [openItem, setOpenItem] = useState<Item | null>(null);
  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    street: "",
    number: "",
    complement: "",
    neighborhood: "",
    reference: "",
    notes: "",
  });
  const { mesa } = Route.useSearch();
  const [orderType, setOrderType] = useState<"delivery" | "pickup" | "dine_in">(
    mesa ? "dine_in" : "delivery",
  );
  const [payment, setPayment] = useState<PaymentMethod>("credit_card_on_delivery");
  const [deliveryZoneId, setDeliveryZoneId] = useState("");
  const [deliveryLocation, setDeliveryLocation] = useState<{
    latitude: number;
    longitude: number;
    distanceKm: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [changeFor, setChangeFor] = useState("");
  const [schedule, setSchedule] = useState<"now" | "later">("now");
  const [scheduledFor, setScheduledFor] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [useCashback, setUseCashback] = useState(false);
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [search, setSearch] = useState("");
  const [confirmedOrderId, setConfirmedOrderId] = useState<string | null>(null);
  const [recoveryToken, setRecoveryToken] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState<Date | null>(null);

  useEffect(() => {
    setClockNow(new Date());
    const timer = window.setInterval(() => setClockNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setRecoveryToken(new URLSearchParams(window.location.search).get("recovery"));
  }, []);

  const { data: recoveryCart } = useQuery({
    queryKey: ["recovery-cart", recoveryToken],
    enabled: !!recoveryToken,
    retry: false,
    queryFn: async () => {
      const response = await fetch(
        caminho(`/api/public/cart-session?token=${encodeURIComponent(recoveryToken!)}`),
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Carrinho indisponível.");
      return result as {
        slug: string;
        customerName: string;
        phoneNumber: string;
        clientToken: string;
        cart: Array<{
          menuItemId?: string;
          menu_item_id?: string;
          qty: number;
          extras: Array<{ id: string; qty: number }>;
          options: Array<{ id: string; qty: number }>;
          notes: string;
        }>;
      };
    },
  });

  const { data: mesaNome } = useQuery({
    queryKey: ["pub_mesa", slug, mesa],
    enabled: !!mesa,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("get_public_table_v1", {
        _slug: slug,
        _qr_token: mesa,
      });
      return Array.isArray(data) && data[0]?.name ? String(data[0].name) : null;
    },
  });
  const naMesa = !!mesa && orderType === "dine_in";
  const { data: company } = useQuery({
    queryKey: ["pub_company", slug],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("company")
        .select(
          "id,name,slug,cor_primaria,cor_secundaria,cor_destaque,descricao_curta,delivery_fee,min_order,status,logo_url,endereco,business_hours,timezone,menu_banner_text,menu_banner_url,satisfaction_enabled,payment_methods,service_modes,operation_settings",
        )
        .eq("slug", slug)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const { data: deliveryZones = [] } = useQuery({
    queryKey: ["pub_delivery_zones", company?.id],
    enabled: !!company?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("delivery_zone")
        .select("id,name,city,region,delivery_fee,min_order,eta_minutes,zone_type")
        .eq("company_id", company!.id)
        .eq("active", true)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as DeliveryZone[];
    },
  });
  const { data: cats = [] } = useQuery({
    queryKey: ["pub_cats", company?.id],
    enabled: !!company?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("menu_category")
        .select("id,name")
        .eq("company_id", company!.id)
        .eq("active", true)
        .order("sort_order");
      return (data ?? []) as Cat[];
    },
  });
  const { data: rawItems = [], isPending: itensCarregando } = useQuery({
    queryKey: ["pub_items", company?.id],
    enabled: !!company?.id,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("menu_item")
        .select(
          "id,name,description,price,category_id,image_url,featured,dietary_tags,original_price,promotion_label,is_combo,publication_status",
        )
        .eq("company_id", company!.id)
        .eq("available", true)
        .eq("publication_status", "published")
        .order("sort_order")
        .order("name");
      return (data ?? []) as Item[];
    },
  });
  const { data: publicCampaigns = [] } = useQuery({
    queryKey: ["pub-campaigns", company?.id],
    enabled: !!company?.id,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("promotion_campaign")
        .select(
          "id,name,promotion_type,menu_item_id,promotional_price,weekdays,daily_start,daily_end,starts_at,ends_at",
        )
        .eq("company_id", company!.id)
        .eq("active", true)
        .eq("promotion_type", "scheduled_price");
      if (error) throw error;
      return data ?? [];
    },
  });
  const items = useMemo(() => {
    if (!clockNow) return rawItems;
    const now = clockNow;
    const { day, time } = restaurantClock(now, company?.timezone || DEFAULT_RESTAURANT_TIME_ZONE);
    return rawItems.map((item) => {
      const campaign = publicCampaigns
        .filter((entry: any) => {
          const crossesMidnight =
            entry.daily_start && entry.daily_end && entry.daily_start > entry.daily_end;
          const activeTime =
            !entry.daily_start ||
            !entry.daily_end ||
            (crossesMidnight
              ? time >= entry.daily_start || time <= entry.daily_end
              : time >= entry.daily_start && time <= entry.daily_end);
          const campaignDay = crossesMidnight && time <= entry.daily_end ? (day + 6) % 7 : day;
          return (
            entry.menu_item_id === item.id &&
            (entry.weekdays ?? []).includes(campaignDay) &&
            (!entry.starts_at || new Date(entry.starts_at) <= now) &&
            (!entry.ends_at || new Date(entry.ends_at) >= now) &&
            activeTime
          );
        })
        .sort(
          (left: any, right: any) =>
            Number(left.promotional_price) - Number(right.promotional_price),
        )[0];
      return campaign
        ? {
            ...item,
            original_price: Number(item.price),
            price: Number(campaign.promotional_price),
            promotion_label: campaign.name,
          }
        : item;
    });
  }, [clockNow, company?.timezone, publicCampaigns, rawItems]);
  const { data: extras = [] } = useQuery({
    queryKey: ["pub_extras", company?.id],
    enabled: !!company?.id && items.length > 0,
    queryFn: async () => {
      const ids = items.map((i) => i.id);
      const { data } = await supabase
        .from("menu_item_extra")
        .select("id,menu_item_id,name,price,max_qty")
        .in("menu_item_id", ids);
      return (data ?? []) as Extra[];
    },
  });
  const { data: optionAssignments = [] } = useQuery({
    queryKey: ["pub-option-assignments", company?.id],
    enabled: !!company?.id && items.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_item_option_group")
        .select("menu_item_id,option_group_id,sort_order")
        .in(
          "menu_item_id",
          items.map((item) => item.id),
        )
        .order("sort_order");
      if (error) throw error;
      return data ?? [];
    },
  });
  const optionGroupIds = useMemo(
    () => [...new Set(optionAssignments.map((entry: any) => entry.option_group_id as string))],
    [optionAssignments],
  );
  const { data: rawOptionGroups = [] } = useQuery({
    queryKey: ["pub-option-groups", company?.id, optionGroupIds.join(",")],
    enabled: optionGroupIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_option_group")
        .select(
          "id,name,description,min_choices,max_choices,sort_order,active,group_kind,pricing_strategy",
        )
        .in("id", optionGroupIds)
        .eq("active", true)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: optionValues = [] } = useQuery({
    queryKey: ["pub-option-values", company?.id, optionGroupIds.join(",")],
    enabled: optionGroupIds.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_option_value")
        .select("id,group_id,name,price_delta,max_qty,sort_order,available")
        .in("group_id", optionGroupIds)
        .eq("available", true)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as MenuOptionValue[];
    },
  });
  const optionGroupsByItem = useMemo(() => {
    const groups = rawOptionGroups.map((group: Omit<MenuOptionGroup, "values">) => ({
      ...group,
      values: optionValues.filter((value) => value.group_id === group.id),
    }));
    return items.reduce<Record<string, MenuOptionGroup[]>>((result, item) => {
      const assignedIds = optionAssignments
        .filter((entry: any) => entry.menu_item_id === item.id)
        .sort((a: any, b: any) => a.sort_order - b.sort_order)
        .map((entry: any) => entry.option_group_id);
      result[item.id] = assignedIds
        .map((id: string) => groups.find((group: MenuOptionGroup) => group.id === id))
        .filter((group: MenuOptionGroup | undefined): group is MenuOptionGroup => !!group);
      return result;
    }, {});
  }, [items, optionAssignments, rawOptionGroups, optionValues]);

  useEffect(() => {
    if (!recoveryCart || recoveryLoaded.current || recoveryCart.slug !== slug || items.length === 0)
      return;
    const restored = recoveryCart.cart
      .map((line) => {
        const itemId = line.menuItemId || line.menu_item_id;
        const item = items.find((candidate) => candidate.id === itemId);
        if (!item) return null;
        const restoredExtras = (line.extras ?? [])
          .map((saved) => {
            const extra = extras.find((candidate) => candidate.id === saved.id);
            return extra ? { ...extra, qty: Math.min(saved.qty, extra.max_qty) } : null;
          })
          .filter((entry): entry is CartExtra => !!entry);
        const groups = optionGroupsByItem[item.id] ?? [];
        const restoredOptions = (line.options ?? [])
          .map((saved) => {
            const group = groups.find((candidate) =>
              candidate.values.some((value) => value.id === saved.id),
            );
            const value = group?.values.find((candidate) => candidate.id === saved.id);
            return group && value
              ? {
                  ...value,
                  group_name: group.name,
                  pricing_strategy: group.pricing_strategy || "sum",
                  qty: Math.min(saved.qty, value.max_qty),
                }
              : null;
          })
          .filter((entry): entry is SelectedMenuOption => !!entry);
        const unit =
          Number(item.price) +
          restoredExtras.reduce((sum, extra) => sum + Number(extra.price) * extra.qty, 0) +
          calculateMenuOptionDelta(restoredOptions);
        return {
          uid: `${item.id}-${crypto.randomUUID()}`,
          item,
          qty: Math.max(1, Math.min(50, Number(line.qty || 1))),
          extras: restoredExtras,
          options: restoredOptions,
          notes: line.notes || "",
          unit,
          total: unit * Math.max(1, Math.min(50, Number(line.qty || 1))),
        } satisfies CartLine;
      })
      .filter((line): line is CartLine => !!line);
    if (!restored.length) return;
    recoveryLoaded.current = true;
    orderToken.current = recoveryCart.clientToken;
    setCart(restored);
    setCustomer((current) => ({
      ...current,
      name: recoveryCart.customerName,
      phone: formatBrazilPhone(recoveryCart.phoneNumber),
    }));
    setWhatsappOptIn(true);
    toast.success("Seu carrinho foi recuperado.");
  }, [extras, items, optionGroupsByItem, recoveryCart, slug]);

  const subtotal = cart.reduce((s, c) => s + c.total, 0);
  const selectedZone = deliveryZones.find((zone) => zone.id === deliveryZoneId);
  const deliveryFee =
    orderType === "delivery" ? Number(selectedZone?.delivery_fee ?? company?.delivery_fee ?? 0) : 0;
  const minOrder = Number(selectedZone?.min_order ?? company?.min_order ?? 0);
  const paymentSettings = (company?.payment_methods ?? {}) as Record<string, boolean>;
  const serviceModes = (company?.service_modes ?? {}) as Record<string, boolean>;
  const deliveryEnabled = serviceModes.delivery !== false;
  const pickupEnabled = serviceModes.pickup !== false;
  const restaurantHours = (company?.business_hours as Record<string, unknown> | null) ?? null;
  const restaurantTimezone = company?.timezone || DEFAULT_RESTAURANT_TIME_ZONE;
  const isOpen = clockNow ? restaurantOpenAt(restaurantHours, clockNow, restaurantTimezone) : true;
  const scheduleMin = clockNow
    ? localDateTimeValue(new Date(clockNow.getTime() + 30 * 60_000))
    : undefined;
  const scheduleMax = clockNow
    ? localDateTimeValue(new Date(clockNow.getTime() + 7 * 24 * 60 * 60_000))
    : undefined;

  useEffect(() => {
    if (company && !isOpen && !mesa) setSchedule("later");
  }, [company, isOpen]);

  useEffect(() => {
    if (mesa) return;
    if (!deliveryEnabled && pickupEnabled) setOrderType("pickup");
    if (!pickupEnabled && deliveryEnabled) setOrderType("delivery");
  }, [deliveryEnabled, pickupEnabled, mesa]);

  useEffect(() => {
    const choices: PaymentMethod[] = [];
    if (paymentSettings.credit_card !== false) choices.push("credit_card_on_delivery");
    if (paymentSettings.debit_card !== false) choices.push("debit_card_on_delivery");
    if (paymentSettings.cash !== false) choices.push("cash_on_delivery");
    if (paymentSettings.pix_at_counter === true) choices.push("pix_on_delivery");
    if (!choices.includes(payment)) setPayment(choices[0] ?? "cash_on_delivery");
  }, [
    paymentSettings.cash,
    paymentSettings.credit_card,
    paymentSettings.debit_card,
    paymentSettings.pix_at_counter,
    payment,
  ]);

  const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
  const visibleItems = normalizedSearch
    ? items.filter((item) =>
        `${item.name} ${item.description || ""}`
          .toLocaleLowerCase("pt-BR")
          .includes(normalizedSearch),
      )
    : items;
  const uncategorizedItems = visibleItems.filter((item) => !item.category_id);
  const couponEligible = !!appliedCoupon && subtotal >= appliedCoupon.minOrder;
  const discount = !couponEligible
    ? 0
    : appliedCoupon.type === "percent"
      ? Math.round(subtotal * Math.min(appliedCoupon.value, 100)) / 100
      : Math.min(appliedCoupon.value, subtotal);
  const total = Math.max(0, subtotal + deliveryFee - discount);
  const belowMin = subtotal > 0 && subtotal < minOrder;
  const featuredItems = items
    .filter((item) => item.featured && !cart.some((line) => line.item.id === item.id))
    .slice(0, 3);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(`foodcontrol:cart:${slug}`);
    if (raw) {
      try {
        const saved = JSON.parse(raw) as CartLine[];
        if (Array.isArray(saved)) {
          setCart(
            saved.map((line) => ({
              ...line,
              options: Array.isArray(line.options) ? line.options : [],
            })),
          );
        }
      } catch {
        window.localStorage.removeItem(`foodcontrol:cart:${slug}`);
      }
    }
    setCartLoaded(true);
  }, [slug]);

  useEffect(() => {
    if (typeof window === "undefined" || !cartLoaded) return;
    window.localStorage.setItem(`foodcontrol:cart:${slug}`, JSON.stringify(cart));
  }, [cart, cartLoaded, slug]);

  useEffect(() => {
    if (
      !cartLoaded ||
      cart.length === 0 ||
      !whatsappOptIn ||
      customer.name.trim().length < 2 ||
      !isValidBrazilPhone(customer.phone)
    )
      return;
    orderToken.current ||= crypto.randomUUID();
    const timer = window.setTimeout(() => {
      void fetch(caminho("/api/public/cart-session"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          customerName: customer.name.trim(),
          phoneNumber: normalizeBrazilPhone(customer.phone),
          whatsappOptIn: true,
          clientToken: orderToken.current,
          lines: cart.map((line) => ({
            menuItemId: line.item.id,
            qty: line.qty,
            extras: line.extras.map((extra) => ({ id: extra.id, qty: extra.qty })),
            options: line.options.map((option) => ({ id: option.id, qty: option.qty })),
            notes: line.notes,
          })),
        }),
      }).catch(() => undefined);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [cart, cartLoaded, customer.name, customer.phone, slug, whatsappOptIn]);

  const repeatLastOrder = () => {
    if (typeof window === "undefined") return;
    const raw = window.localStorage.getItem(`foodcontrol:last-order:${slug}`);
    if (!raw) return toast.message("Você ainda não tem um pedido anterior neste aparelho.");
    try {
      const previous = JSON.parse(raw) as CartLine[];
      const available = previous
        .map((line) => {
          const currentItem = items.find((item) => item.id === line.item.id);
          if (!currentItem) return null;
          const currentExtras = line.extras
            .map((extra) => {
              const current = extras.find((candidate) => candidate.id === extra.id);
              if (!current) return null;
              return {
                ...current,
                qty: Math.min(Math.max(Number(extra.qty) || 1, 1), current.max_qty),
              };
            })
            .filter((extra): extra is CartExtra => !!extra);
          const currentGroups = optionGroupsByItem[currentItem.id] ?? [];
          const currentOptions = (line.options ?? [])
            .map((option) => {
              const group = currentGroups.find((candidate) => candidate.id === option.group_id);
              const current = group?.values.find((candidate) => candidate.id === option.id);
              if (!group || !current) return null;
              return {
                ...current,
                group_name: group.name,
                pricing_strategy: group.pricing_strategy || "sum",
                qty: Math.min(Math.max(Number(option.qty) || 1, 1), current.max_qty),
              };
            })
            .filter((option): option is SelectedMenuOption => !!option);
          const selectedMap = Object.fromEntries(
            currentOptions.map((option) => [option.id, option.qty]),
          );
          if (validateMenuOptionSelection(currentGroups, selectedMap)) return null;
          const unit =
            Number(currentItem.price) +
            currentExtras.reduce((sum, extra) => sum + Number(extra.price) * extra.qty, 0) +
            calculateMenuOptionDelta(currentOptions);
          return {
            ...line,
            uid: `${currentItem.id}-${Date.now()}-${Math.random()}`,
            item: currentItem,
            extras: currentExtras,
            options: currentOptions,
            unit,
            total: unit * line.qty,
          };
        })
        .filter((line): line is CartLine => !!line);
      if (!available.length)
        return toast.error("Os itens do pedido anterior não estão mais disponíveis.");
      setCart(available);
      toast.success("Pedido anterior colocado no carrinho.");
    } catch {
      toast.error("Não foi possível recuperar o pedido anterior.");
    }
  };

  const applyCoupon = async () => {
    if (!couponCode.trim()) return toast.error("Digite o código do cupom.");
    setCheckingCoupon(true);
    try {
      const response = await fetch(caminho("/api/public/coupons/validate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, code: couponCode }),
      });
      const result = (await response.json().catch(() => ({}))) as AppliedCoupon & {
        error?: string;
      };
      if (!response.ok) throw new Error(result.error || "Cupom inválido.");
      setAppliedCoupon(result);
      setCouponCode(result.code);
      toast.success("Cupom aplicado.");
    } catch (error) {
      setAppliedCoupon(null);
      toast.error(error instanceof Error ? error.message : "Cupom inválido.");
    } finally {
      setCheckingCoupon(false);
    }
  };

  const locateDelivery = () => {
    if (!navigator.geolocation) return toast.error("Este navegador não oferece geolocalização.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void fetch(caminho("/api/public/delivery-quote"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slug,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }),
        })
          .then(async (response) => {
            const result = await response.json();
            if (!response.ok || !result.quote)
              throw new Error(result.error || "Fora da área de entrega.");
            setDeliveryZoneId(result.quote.zone_id);
            setDeliveryLocation({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              distanceKm: Number(result.quote.distance_km),
            });
            setCustomer((current) => ({ ...current, neighborhood: result.quote.zone_name }));
            toast.success(
              `Entrega disponível a ${Number(result.quote.distance_km).toFixed(1)} km.`,
            );
          })
          .catch((error) =>
            toast.error(
              error instanceof Error ? error.message : "Não foi possível calcular a entrega.",
            ),
          )
          .finally(() => setLocating(false));
      },
      () => {
        setLocating(false);
        toast.error(
          "Não foi possível acessar sua localização. Você pode escolher o bairro manualmente.",
        );
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const submit = useMutation({
    mutationFn: async () => {
      if (!company) throw new Error("Restaurante não encontrado");
      if (cart.length === 0) throw new Error("Adicione itens ao carrinho");
      if (belowMin) throw new Error(`Pedido mínimo de ${brl(minOrder)}`);
      if (!customer.name.trim()) throw new Error("Informe seu nome");
      if (!isValidBrazilPhone(customer.phone)) throw new Error("Informe um telefone válido");
      if (!isOpen && schedule === "now") {
        throw new Error("O restaurante está fechado agora. Agende o pedido para outro horário.");
      }
      if (orderType === "delivery" && deliveryZones.length > 0 && !deliveryZoneId)
        throw new Error("Escolha o bairro ou região da entrega");
      if (
        orderType === "delivery" &&
        (!customer.street.trim() || !customer.number.trim() || !customer.neighborhood.trim())
      )
        throw new Error("Informe rua, número e bairro");
      if (schedule === "later" && !scheduledFor) throw new Error("Escolha o horário do pedido");
      if (
        schedule === "later" &&
        !restaurantOpenAt(restaurantHours, new Date(scheduledFor), restaurantTimezone)
      ) {
        throw new Error("O restaurante está fechado no horário escolhido.");
      }
      const parsedChange = changeFor.trim() ? Number(changeFor.replace(",", ".")) : null;
      if (payment === "cash_on_delivery" && parsedChange !== null && parsedChange < total) {
        throw new Error("O valor para troco precisa cobrir o total");
      }
      orderToken.current ||= crypto.randomUUID();

      const response = await fetch(caminho("/api/public/orders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug,
          customer: {
            ...customer,
            name: customer.name.trim(),
            phone: normalizeBrazilPhone(customer.phone),
            address: {
              street: customer.street.trim(),
              number: customer.number.trim(),
              complement: customer.complement.trim(),
              neighborhood: customer.neighborhood.trim(),
              reference: customer.reference.trim(),
              latitude: deliveryLocation?.latitude ?? null,
              longitude: deliveryLocation?.longitude ?? null,
            },
            notes: customer.notes.trim(),
          },
          orderType,
          tableToken: naMesa ? mesa : null,
          deliveryZoneId: orderType === "delivery" && deliveryZoneId ? deliveryZoneId : null,
          paymentMethod: payment,
          changeFor: payment === "cash_on_delivery" ? parsedChange : null,
          scheduledFor: schedule === "later" ? new Date(scheduledFor).toISOString() : null,
          couponCode: couponEligible ? appliedCoupon?.code : null,
          useCashback,
          whatsappOptIn,
          orderToken: orderToken.current,
          lines: cart.map((line) => ({
            menuItemId: line.item.id,
            qty: line.qty,
            extras: line.extras.map((extra) => ({ id: extra.id, qty: extra.qty })),
            options: line.options.map((option) => ({ id: option.id, qty: option.qty })),
            notes: line.notes,
          })),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        orderId?: string;
        error?: string;
      };
      if (!response.ok || !result.orderId)
        throw new Error(result.error || "Não foi possível enviar o pedido");
      return result.orderId;
    },
    onSuccess: (orderId) => {
      orderToken.current = null;
      if (typeof window !== "undefined") {
        window.localStorage.setItem(`foodcontrol:last-order:${slug}`, JSON.stringify(cart));
        window.localStorage.removeItem(`foodcontrol:cart:${slug}`);
      }
      setCart([]);
      setCustomer({
        name: "",
        phone: "",
        street: "",
        number: "",
        complement: "",
        neighborhood: "",
        reference: "",
        notes: "",
      });
      setDeliveryZoneId("");
      setDeliveryLocation(null);
      setChangeFor("");
      setSchedule("now");
      setScheduledFor("");
      setCouponCode("");
      setAppliedCoupon(null);
      setUseCashback(false);
      setWhatsappOptIn(false);
      setConfirmedOrderId(orderId);
      toast.success("Pedido recebido!");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Botões de preço na linha adicionam direto, sem abrir a janela do item.
  const [pedidoAberto, setPedidoAberto] = useState(false);
  const [secaoAtiva, setSecaoAtiva] = useState("");
  const precosDoItem = (item: Item) => {
    const groups = optionGroupsByItem[item.id] ?? [];
    const obrigatorios = groups.filter((group) => (group.min_choices ?? 0) > 0);
    if (obrigatorios.length === 0)
      return [{ rotulo: "", valueId: null as string | null, valor: Number(item.price) }];
    if (groups.length === 1 && Number(groups[0].max_choices ?? 1) === 1) {
      return groups[0].values
        .filter((value) => value.available !== false)
        .map((value) => ({
          rotulo: value.name,
          valueId: value.id as string | null,
          valor: Number(item.price) + Number(value.price_delta ?? 0),
        }));
    }
    return null;
  };
  const adicionarRapido = (item: Item, valueId: string | null) => {
    const groups = optionGroupsByItem[item.id] ?? [];
    const escolhidos: Record<string, number> = valueId ? { [valueId]: 1 } : {};
    const erro = validateMenuOptionSelection(groups, escolhidos);
    if (erro) {
      setOpenItem(item);
      return;
    }
    const options = listSelectedMenuOptions(groups, escolhidos);
    const unit = Number(item.price) + calculateMenuOptionDelta(options);
    setCart((linhas) => {
      const igual = linhas.find(
        (linha) =>
          linha.item.id === item.id &&
          linha.extras.length === 0 &&
          !linha.notes &&
          linha.options.map((o) => o.id).join() === options.map((o) => o.id).join(),
      );
      if (igual)
        return linhas.map((linha) =>
          linha.uid === igual.uid
            ? { ...linha, qty: linha.qty + 1, total: linha.unit * (linha.qty + 1) }
            : linha,
        );
      return [
        ...linhas,
        {
          uid: `${item.id}-${Date.now()}`,
          item,
          qty: 1,
          extras: [],
          options,
          notes: "",
          unit,
          total: unit,
        },
      ];
    });
    toast.success(`${item.name}${options[0] ? ` ${options[0].name}` : ""} no pedido`);
  };
  const totalItens = cart.reduce((soma, linha) => soma + linha.qty, 0);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entradas) => entradas.forEach((e) => e.isIntersecting && setSecaoAtiva(e.target.id)),
      { rootMargin: "-140px 0px -60% 0px" },
    );
    document.querySelectorAll("section[data-secao]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [visibleItems.length, cats.length]);

  if (company === null)
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Restaurante não encontrado.
      </div>
    );
  if (!company)
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Carregando…
      </div>
    );

  const itemExtras = openItem ? extras.filter((e) => e.menu_item_id === openItem.id) : [];

  const horario = horarioTexto(restaurantHours);
  const linhasDe = (lista: Item[]) =>
    lista.map((it) => {
      const precos = precosDoItem(it);
      const temExtras = extras.some((e) => e.menu_item_id === it.id);
      const dois = !!precos && precos.length > 1;
      return (
        <li
          key={it.id}
          className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 sm:gap-x-3.5 gap-y-1 border-b border-dashed border-[#6B5847]/30 py-3 last:border-b-0"
        >
          {it.image_url ? (
            <img
              src={it.image_url}
              alt=""
              loading="lazy"
              decoding="async"
              width={72}
              height={72}
              className="h-14 w-14 rounded-xl object-cover sm:h-[72px] sm:w-[72px] sm:rounded-[14px]"
            />
          ) : (
            <span aria-hidden="true" className="w-0" />
          )}
          <div className="min-w-0">
            <div className="font-semibold leading-snug">{it.name}</div>
            {it.description && (
              <p className="max-w-[60ch] text-[14.5px] leading-snug text-[#6B5847]">
                {it.description}
              </p>
            )}
            {temExtras && (
              <button
                type="button"
                onClick={() => setOpenItem(it)}
                className="mt-0.5 inline-flex min-h-8 items-center text-[14.5px] font-semibold text-[#C81E16] underline underline-offset-4"
              >
                Adicionais e observação
              </button>
            )}
          </div>
          <div
            className={`flex flex-wrap gap-2 ${dois ? "col-span-3 justify-start sm:col-span-1 sm:justify-end" : "justify-end"}`}
          >
            {precos ? (
              precos.map((p) => (
                <button
                  key={p.valueId ?? "unico"}
                  type="button"
                  onClick={() => adicionarRapido(it, p.valueId)}
                  aria-label={`Pôr no pedido: ${it.name}${p.rotulo ? ` ${p.rotulo}` : ""}, ${brl(p.valor)}`}
                  className="inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-full border-[1.5px] border-[#6B5847]/50 bg-white py-0 pl-3 pr-1.5 text-base font-semibold tabular-nums transition hover:border-[#C81E16] active:scale-95"
                >
                  {p.rotulo && (
                    <span className="mr-1 text-[12.5px] font-bold tracking-wide text-[#C81E16]">
                      {p.rotulo}
                    </span>
                  )}
                  {brl(p.valor)}
                  <span
                    aria-hidden="true"
                    className="ml-1.5 grid h-8 w-8 place-items-center rounded-full bg-[#C81E16] text-white"
                  >
                    <Plus className="h-4 w-4" />
                  </span>
                </button>
              ))
            ) : (
              <button
                type="button"
                onClick={() => setOpenItem(it)}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border-[1.5px] border-[#6B5847]/50 bg-white pl-3 pr-1.5 text-base font-semibold"
              >
                Escolher
                <span
                  aria-hidden="true"
                  className="ml-1.5 grid h-8 w-8 place-items-center rounded-full bg-[#C81E16] text-white"
                >
                  <Plus className="h-4 w-4" />
                </span>
              </button>
            )}
          </div>
        </li>
      );
    });
  const caixa = (id: string, titulo: string, lista: Item[]) => {
    return (
      <section
        key={id}
        id={id}
        data-secao
        className="cafe-caixa relative mt-12 scroll-mt-32 px-3.5 pb-2 pt-9 sm:px-6"
      >
        <h2 className="cafe-aba absolute left-4 top-0 m-0 -translate-y-1/2 sm:left-6">{titulo}</h2>
        <ul>{linhasDe(lista)}</ul>
      </section>
    );
  };

  return (
    <div className="cafe-mesa min-h-screen pb-28 text-[#2A1F17]">
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#15100C]/95 text-[#FFF1DC] backdrop-blur">
        <div className="mx-auto grid min-h-[62px] max-w-[820px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
          <button
            type="button"
            onClick={repeatLastOrder}
            className="inline-flex min-h-11 items-center gap-1.5 justify-self-start text-[15px] font-medium text-[#FFF1DC]/85"
          >
            <RotateCcw className="h-4 w-4" />
            <span className="hidden sm:inline">Pedir de novo</span>
          </button>
          <img
            src={caminho("/esfihou/logo.webp")}
            alt={company.name}
            className="h-[50px] w-auto"
          />
          <button
            type="button"
            onClick={() => setPedidoAberto(true)}
            className="inline-flex min-h-11 items-center gap-2 justify-self-end rounded-full bg-[#F6B21B] px-4 text-[15px] font-bold text-[#2A1F17]"
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="hidden sm:inline">Pedido</span>
            {totalItens > 0 && <span>· {totalItens}</span>}
          </button>
        </div>
      </header>

      <main className="cafe-folha relative mx-auto mb-[120px] mt-[78px] w-[calc(100%-16px)] max-w-[780px] rounded-xl px-4 pb-10 pt-11 sm:mt-[94px] sm:w-[calc(100%-32px)] sm:px-12 sm:pt-[52px]">
        <div className="cafe-espiral" aria-hidden="true" />
        <div className="grid items-end gap-x-7 gap-y-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="cafe-mao text-[30px] leading-none text-[#C81E16] sm:text-[38px]">
              {naMesa ? `Bem-vindo! ${mesaNome ?? ""}`.trim() : "Bateu a fome?"}
            </p>
            <h1 className="mt-1.5 text-[44px] leading-[.95] sm:text-[60px]">Cardápio</h1>
          </div>
          <div className="text-[16px] text-[#6B5847] sm:text-right">
            {horario && <div>{horario}</div>}
            {naMesa ? (
              <div>Pedido na mesa: a gente leva até você</div>
            ) : (
              deliveryEnabled && <div>Entrega em até 1h15 · retirada em 20 min</div>
            )}
            <div className="mt-1.5 inline-flex items-center gap-2 font-semibold text-[#2A1F17]">
              <i
                className={`inline-block h-2.5 w-2.5 rounded-full ${isOpen ? "bg-[#3E8E41]" : "bg-[#C8563E]"}`}
              />
              {isOpen
                ? "Aberto agora"
                : naMesa
                  ? "Fechado agora"
                  : "Fechado agora, só pedido agendado"}
            </div>
          </div>
        </div>
        <p className="mt-5 max-w-[64ch] rounded-xl bg-[#F6E7CF] px-4 py-3 text-[16px] text-[#6B5847]">
          <b className="text-[#2A1F17]">Sem pedido mínimo.</b> Toque no preço para pôr no pedido e
          escolha entrega ou retirada no fim.
        </p>
        <label className="relative mt-5 block">
          <span className="sr-only">Buscar no cardápio</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#C81E16]" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar: carne, calabresa, nutella..."
            className="min-h-[52px] w-full rounded-full border-[1.5px] border-[#6B5847]/50 bg-white pl-12 pr-5 text-base placeholder:text-[#7A6654] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#2A1F17]"
          />
        </label>

        {cats.length > 0 && (
          <nav
            aria-label="Seções do cardápio"
            className="sticky top-[62px] z-20 -mx-4 mt-4 border-b border-[#6B5847]/25 bg-[#FFF6E6] px-4 py-2 sm:-mx-12 sm:px-12"
          >
            <ul className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]">
              {cats
                .filter((c) => visibleItems.some((i) => i.category_id === c.id))
                .map((c) => {
                  const ativo = secaoAtiva === `cat-${c.id}`;
                  return (
                    <li key={c.id} className="shrink-0">
                      <a
                        href={`#cat-${c.id}`}
                        aria-current={ativo ? "true" : undefined}
                        className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-[9px] border-[1.5px] px-3.5 text-[12.5px] font-bold uppercase tracking-[0.07em] ${ativo ? "border-[#C81E16] bg-[#C81E16] text-white" : "border-[#6B5847]/50"}`}
                      >
                        {c.name}
                      </a>
                    </li>
                  );
                })}
            </ul>
          </nav>
        )}

        {cats.map((c) => {
          const lista = visibleItems.filter((i) => i.category_id === c.id);
          return lista.length ? caixa(`cat-${c.id}`, c.name, lista) : null;
        })}
        {uncategorizedItems.length > 0 && caixa("cat-outros", "Outros", uncategorizedItems)}
        {visibleItems.length === 0 && (
          <p className="mt-8 rounded-xl bg-[#F6E7CF] p-5">
            {items.length === 0
              ? itensCarregando
                ? "Carregando o cardápio…"
                : "Cardápio em breve."
              : `Nada com "${search}" no cardápio. Confira a grafia ou toque numa seção acima.`}
          </p>
        )}
        <p className="mt-10 border-t border-[#6B5847]/30 pt-5 text-[14.5px] text-[#6B5847]">
          Preços podem mudar sem aviso. R. Doutor Vitor Godinho, 215, Capivari, Campos do Jordão.
        </p>
      </main>

      {pedidoAberto && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B0806]/60 sm:items-center"
          onClick={(event) => event.target === event.currentTarget && setPedidoAberto(false)}
        >
          <aside
            id="carrinho"
            role="dialog"
            aria-modal="true"
            aria-label="Seu pedido"
            className="max-h-[92dvh] w-full max-w-[560px] overflow-y-auto rounded-t-[22px] bg-[#FFF6E6] sm:rounded-[22px]"
          >
            <Card className="relative rounded-none border-0 bg-transparent p-5 shadow-none">
              <button
                type="button"
                onClick={() => setPedidoAberto(false)}
                aria-label="Fechar o pedido"
                className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-full hover:bg-[#F6E7CF]"
              >
                <X className="h-5 w-5" />
              </button>
              <h3 className="font-semibold flex items-center gap-2">
                <ShoppingBag className="h-4 w-4" />
                Seu pedido ({cart.length})
              </h3>
              <div className="mt-3 space-y-2 text-sm max-h-72 overflow-y-auto">
                {cart.length === 0 ? (
                  <p className="text-muted-foreground">Carrinho vazio</p>
                ) : (
                  cart.map((c) => (
                    <div key={c.uid} className="flex gap-2 items-start border-b pb-2">
                      <div className="flex-1">
                        <div className="font-medium">
                          {c.qty}× {c.item.name}
                        </div>
                        {c.extras.length > 0 && (
                          <div className="text-xs text-muted-foreground">
                            + {c.extras.map((e) => `${e.qty}× ${e.name}`).join(", ")}
                          </div>
                        )}
                        {c.options.length > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {c.options
                              .map(
                                (option) =>
                                  `${option.group_name}: ${option.qty > 1 ? `${option.qty}× ` : ""}${option.name}`,
                              )
                              .join(" · ")}
                          </div>
                        )}
                        {c.notes && (
                          <div className="text-xs italic text-muted-foreground">"{c.notes}"</div>
                        )}
                      </div>
                      <div className="text-right">
                        <div>{brl(c.total)}</div>
                        <button
                          className="text-xs text-muted-foreground hover:text-destructive"
                          onClick={() => setCart((p) => p.filter((x) => x.uid !== c.uid))}
                        >
                          remover
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
              {featuredItems.length > 0 && cart.length > 0 && (
                <div className="mt-4 rounded-lg border bg-muted/30 p-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Aproveite também
                  </div>
                  <div className="mt-2 space-y-2">
                    {featuredItems.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 text-left text-sm hover:text-primary"
                        onClick={() => setOpenItem(item)}
                      >
                        <span className="truncate">{item.name}</span>
                        <span className="shrink-0 font-semibold">+ {brl(item.price)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {cart.length > 0 && (
                <>
                  <div className="border-t mt-3 pt-3 space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>{brl(subtotal)}</span>
                    </div>
                    {orderType === "delivery" && (
                      <div className="flex justify-between">
                        <span>Entrega</span>
                        <span>{brl(deliveryFee)}</span>
                      </div>
                    )}
                    {discount > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>Desconto</span>
                        <span>- {brl(discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold text-base pt-1">
                      <span>Total</span>
                      <span>{brl(total)}</span>
                    </div>
                  </div>
                  {belowMin && (
                    <p className="mt-2 text-xs text-destructive">
                      Pedido mínimo de {brl(minOrder)}. Faltam {brl(minOrder - subtotal)}.
                    </p>
                  )}
                  <div className="mt-4 space-y-2">
                    <div>
                      <Label>Nome</Label>
                      <Input
                        value={customer.name}
                        onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                        autoComplete="name"
                        placeholder="Seu nome completo"
                      />
                    </div>
                    <div>
                      <Label>Telefone</Label>
                      <Input
                        value={customer.phone}
                        onChange={(e) =>
                          setCustomer({ ...customer, phone: formatBrazilPhone(e.target.value) })
                        }
                        placeholder="(11) 99999-9999"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        maxLength={15}
                      />
                    </div>
                    {naMesa ? (
                      <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
                        Pedido para <strong>{mesaNome ?? "a sua mesa"}</strong>. A gente leva até
                        você.
                      </p>
                    ) : (
                      <div>
                        <Label>Como quer receber?</Label>
                        <RadioGroup
                          value={orderType}
                          onValueChange={(value) => setOrderType(value as "delivery" | "pickup")}
                          className="grid grid-cols-2 gap-2 mt-1"
                        >
                          <label
                            className={`flex items-center gap-2 rounded border p-2 text-sm ${deliveryEnabled ? "cursor-pointer hover:bg-muted" : "cursor-not-allowed opacity-40"}`}
                          >
                            <RadioGroupItem value="delivery" disabled={!deliveryEnabled} />{" "}
                            <MapPin className="h-4 w-4" /> Entrega
                          </label>
                          <label
                            className={`flex items-center gap-2 rounded border p-2 text-sm ${pickupEnabled ? "cursor-pointer hover:bg-muted" : "cursor-not-allowed opacity-40"}`}
                          >
                            <RadioGroupItem value="pickup" disabled={!pickupEnabled} />{" "}
                            <Store className="h-4 w-4" /> Retirada
                          </label>
                        </RadioGroup>
                      </div>
                    )}
                    {orderType === "delivery" && (
                      <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
                        <div className="font-medium">Endereço de entrega</div>
                        {deliveryZones.some((zone) => zone.zone_type === "radius") && (
                          <Button
                            type="button"
                            variant="outline"
                            className="w-full"
                            disabled={locating}
                            onClick={locateDelivery}
                          >
                            <LocateFixed className="mr-2 h-4 w-4" />
                            {locating
                              ? "Calculando sua região…"
                              : deliveryLocation
                                ? `Localização confirmada · ${deliveryLocation.distanceKm.toFixed(1)} km`
                                : "Usar minha localização e calcular entrega"}
                          </Button>
                        )}
                        {deliveryZones.length > 0 && (
                          <div>
                            <Label htmlFor="delivery-zone">Bairro ou região atendida</Label>
                            <select
                              id="delivery-zone"
                              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                              value={deliveryZoneId}
                              onChange={(event) => {
                                const zone = deliveryZones.find(
                                  (item) => item.id === event.target.value,
                                );
                                setDeliveryZoneId(event.target.value);
                                if (zone) {
                                  setCustomer((current) => ({
                                    ...current,
                                    neighborhood: zone.name,
                                  }));
                                }
                              }}
                            >
                              <option value="">Selecione onde será a entrega</option>
                              {deliveryZones
                                .filter(
                                  (zone) =>
                                    zone.zone_type === "neighborhood" || zone.id === deliveryZoneId,
                                )
                                .map((zone) => (
                                  <option key={zone.id} value={zone.id}>
                                    {zone.name} ·{" "}
                                    {brl(Number(zone.delivery_fee ?? company.delivery_fee))} ·{" "}
                                    {zone.eta_minutes} min
                                  </option>
                                ))}
                            </select>
                            {selectedZone && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                Previsão de {selectedZone.eta_minutes} min
                                {selectedZone.min_order != null
                                  ? ` · pedido mínimo ${brl(Number(selectedZone.min_order))}`
                                  : ""}
                              </p>
                            )}
                          </div>
                        )}
                        <div className="grid grid-cols-[1fr_90px] gap-2">
                          <div>
                            <Label>Rua / avenida</Label>
                            <Input
                              value={customer.street}
                              onChange={(event) =>
                                setCustomer({ ...customer, street: event.target.value })
                              }
                              placeholder="Rua das Flores"
                              autoComplete="address-line1"
                            />
                          </div>
                          <div>
                            <Label>Número</Label>
                            <Input
                              value={customer.number}
                              onChange={(event) =>
                                setCustomer({ ...customer, number: event.target.value })
                              }
                              placeholder="123"
                              autoComplete="address-line2"
                            />
                          </div>
                        </div>
                        <div>
                          <Label>Bairro</Label>
                          <Input
                            value={customer.neighborhood}
                            onChange={(event) =>
                              setCustomer({ ...customer, neighborhood: event.target.value })
                            }
                            placeholder="Centro"
                            readOnly={!!selectedZone}
                            autoComplete="address-level3"
                          />
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <Label>Complemento (opcional)</Label>
                            <Input
                              value={customer.complement}
                              onChange={(event) =>
                                setCustomer({ ...customer, complement: event.target.value })
                              }
                              placeholder="Apto, bloco, fundos"
                            />
                          </div>
                          <div>
                            <Label>Referência (opcional)</Label>
                            <Input
                              value={customer.reference}
                              onChange={(event) =>
                                setCustomer({ ...customer, reference: event.target.value })
                              }
                              placeholder="Próximo ao mercado"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                    {!naMesa && (
                      <div>
                        <Label>Quando?</Label>
                        <RadioGroup
                          value={schedule}
                          onValueChange={(value) => setSchedule(value as "now" | "later")}
                          className="grid grid-cols-2 gap-2 mt-1"
                        >
                          <label
                            className={`flex items-center gap-2 rounded border p-2 text-sm ${
                              isOpen
                                ? "cursor-pointer hover:bg-muted"
                                : "cursor-not-allowed opacity-50"
                            }`}
                          >
                            <RadioGroupItem value="now" disabled={!isOpen} />
                            <Clock className="h-4 w-4" /> Agora
                          </label>
                          <label className="flex items-center gap-2 rounded border p-2 text-sm cursor-pointer hover:bg-muted">
                            <RadioGroupItem value="later" /> <CalendarClock className="h-4 w-4" />{" "}
                            Agendar
                          </label>
                        </RadioGroup>
                      </div>
                    )}
                    {schedule === "later" && (
                      <div>
                        <Label>Data e horário</Label>
                        <Input
                          type="datetime-local"
                          min={scheduleMin}
                          max={scheduleMax}
                          value={scheduledFor}
                          onChange={(event) => setScheduledFor(event.target.value)}
                        />
                      </div>
                    )}
                    <div>
                      <Label>
                        {naMesa
                          ? "Pagamento no balcão"
                          : `Pagamento na ${orderType === "delivery" ? "entrega" : "retirada"}`}
                      </Label>
                      <RadioGroup
                        value={payment}
                        onValueChange={(value) => setPayment(value as PaymentMethod)}
                        className="grid grid-cols-2 gap-2 mt-1"
                      >
                        {paymentSettings.cash !== false && (
                          <label className="flex items-center gap-2 rounded border p-2 text-sm cursor-pointer hover:bg-muted">
                            <RadioGroupItem value="cash_on_delivery" />{" "}
                            <Banknote className="h-4 w-4" /> Dinheiro
                          </label>
                        )}
                        {paymentSettings.credit_card !== false && (
                          <label className="flex items-center gap-2 rounded border p-2 text-sm cursor-pointer hover:bg-muted">
                            <RadioGroupItem value="credit_card_on_delivery" />{" "}
                            <CreditCard className="h-4 w-4" /> Crédito
                          </label>
                        )}
                        {paymentSettings.debit_card !== false && (
                          <label className="flex items-center gap-2 rounded border p-2 text-sm cursor-pointer hover:bg-muted">
                            <RadioGroupItem value="debit_card_on_delivery" />{" "}
                            <CreditCard className="h-4 w-4" /> Débito
                          </label>
                        )}
                        {paymentSettings.pix_at_counter === true && (
                          <label className="flex items-center gap-2 rounded border p-2 text-sm cursor-pointer hover:bg-muted">
                            <RadioGroupItem value="pix_on_delivery" />{" "}
                            <span className="text-base">◆</span> Pix no atendimento
                          </label>
                        )}
                      </RadioGroup>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {naMesa
                          ? "Você paga no balcão quando terminar. Nenhuma cobrança acontece neste site."
                          : "O pagamento é feito na entrega ou retirada. Nenhuma cobrança acontece neste site."}
                      </p>
                    </div>
                    {payment === "cash_on_delivery" && (
                      <div>
                        <Label>Troco para quanto? (opcional)</Label>
                        <Input
                          inputMode="decimal"
                          value={changeFor}
                          onChange={(event) => setChangeFor(event.target.value)}
                          placeholder="Ex.: 100,00"
                        />
                      </div>
                    )}
                    {RECURSOS_EXTRAS && (
                      <div>
                        <Label>Cupom de desconto</Label>
                        <div className="flex gap-2">
                          <Input
                            value={couponCode}
                            onChange={(event) => {
                              setCouponCode(event.target.value.toUpperCase().replace(/\s/g, ""));
                              setAppliedCoupon(null);
                            }}
                            placeholder="SEUCUPOM"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            disabled={checkingCoupon}
                            onClick={applyCoupon}
                          >
                            {checkingCoupon ? "Validando…" : "Aplicar"}
                          </Button>
                        </div>
                        {appliedCoupon && !couponEligible && (
                          <p className="mt-1 text-xs text-destructive">
                            Este cupom exige pedido mínimo de {brl(appliedCoupon.minOrder)}.
                          </p>
                        )}
                        {appliedCoupon && couponEligible && (
                          <p className="mt-1 text-xs text-emerald-600">
                            Cupom {appliedCoupon.code} aplicado.
                          </p>
                        )}
                      </div>
                    )}
                    <div>
                      <Label>Observações</Label>
                      <Textarea
                        rows={2}
                        value={customer.notes}
                        onChange={(e) => setCustomer({ ...customer, notes: e.target.value })}
                      />
                    </div>
                    {RECURSOS_EXTRAS && (
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-sm">
                        <Checkbox
                          className="mt-0.5"
                          checked={useCashback}
                          onCheckedChange={(checked) => setUseCashback(checked === true)}
                        />
                        <span>
                          <span className="font-semibold text-amber-950">
                            Usar meu cashback disponível
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-amber-800">
                            O saldo vinculado a este telefone será descontado com segurança ao
                            confirmar o pedido. Se não houver saldo, o total permanece igual.
                          </span>
                        </span>
                      </label>
                    )}
                    {RECURSOS_EXTRAS && (
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-sm">
                        <Checkbox
                          className="mt-0.5"
                          checked={whatsappOptIn}
                          onCheckedChange={(checked) => setWhatsappOptIn(checked === true)}
                        />
                        <span>
                          <span className="flex items-center gap-1.5 font-semibold text-emerald-950">
                            <MessageCircle className="h-4 w-4" /> Receber atualizações no WhatsApp
                          </span>
                          <span className="mt-1 block text-xs leading-5 text-emerald-800">
                            Autorizo este restaurante a avisar quando o pedido for recebido,
                            preparado, enviado ou concluído. Posso pedir para parar a qualquer
                            momento.
                          </span>
                        </span>
                      </label>
                    )}
                    <Button
                      className="w-full"
                      disabled={submit.isPending || belowMin}
                      onClick={() => submit.mutate()}
                    >
                      {submit.isPending ? "Enviando…" : `Confirmar pedido · ${brl(total)}`}
                    </Button>
                    <p className="text-center text-[11px] text-muted-foreground">
                      O restaurante confirmará o pedido e o pagamento será feito no recebimento.
                    </p>
                  </div>
                </>
              )}
            </Card>
          </aside>
        </div>
      )}

      <ItemModal
        item={openItem}
        extras={itemExtras}
        optionGroups={openItem ? (optionGroupsByItem[openItem.id] ?? []) : []}
        onClose={() => setOpenItem(null)}
        onAdd={(line) => {
          setCart((p) => [...p, line]);
          setOpenItem(null);
          toast.success("Adicionado ao carrinho");
        }}
      />

      {cart.length > 0 && !pedidoAberto && (
        <div className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-[560px] items-center gap-3 rounded-full bg-[#2A1F17] py-1.5 pl-5 pr-1.5 text-[#FFF1DC] shadow-2xl">
          <ShoppingBag className="h-5 w-5 shrink-0 text-[#F6B21B]" />
          <p className="min-w-0 flex-1 font-semibold" aria-live="polite">
            {totalItens} {totalItens === 1 ? "item" : "itens"} · {brl(total)}
          </p>
          <button
            type="button"
            onClick={() => setPedidoAberto(true)}
            className="inline-flex min-h-[46px] items-center rounded-full bg-[#F6B21B] px-5 font-bold text-[#2A1F17]"
          >
            Ver pedido
          </button>
        </div>
      )}

      {confirmedOrderId && pedidoAberto && <FechaPedido onFecha={() => setPedidoAberto(false)} />}
      <Dialog open={!!confirmedOrderId} onOpenChange={(o) => !o && setConfirmedOrderId(null)}>
        <DialogContent className="max-w-md text-center">
          <DialogHeader>
            <DialogTitle className="flex flex-col items-center gap-3">
              <CheckCircle2 className="h-12 w-12 text-primary" />
              Pedido recebido!
            </DialogTitle>
            <DialogDescription>
              Seu pedido foi enviado ao restaurante e já pode ser acompanhado em tempo real.
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Seu pedido{" "}
            <span className="font-mono font-semibold">
              #{confirmedOrderId?.slice(0, 8).toUpperCase()}
            </span>{" "}
            foi enviado ao restaurante. Acompanhe o status em tempo real.
          </p>
          <DialogFooter className="sm:justify-center">
            {confirmedOrderId && (
              <Button asChild className="w-full">
                <Link
                  to="/pedir/$slug/status/$orderId"
                  params={{ slug, orderId: confirmedOrderId }}
                >
                  Acompanhar pedido
                </Link>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ItemPrice({ item }: { item: Item }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <span className="font-bold text-primary">{brl(item.price)}</span>
      {item.original_price != null && Number(item.original_price) > Number(item.price) && (
        <>
          <span className="text-xs text-muted-foreground line-through">
            {brl(item.original_price)}
          </span>
          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
            {item.promotion_label || "Oferta"}
          </Badge>
        </>
      )}
      {item.is_combo && <Badge variant="secondary">Combo</Badge>}
    </div>
  );
}

function ItemModal({
  item,
  extras,
  optionGroups,
  onClose,
  onAdd,
}: {
  item: Item | null;
  extras: Extra[];
  optionGroups: MenuOptionGroup[];
  onClose: () => void;
  onAdd: (line: CartLine) => void;
}) {
  const [qty, setQty] = useState(1);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [chosenOptions, setChosenOptions] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");

  useEffect(() => {
    setQty(1);
    setChosen({});
    setChosenOptions({});
    setNotes("");
  }, [item]);

  if (!item) return null;
  const chosenExtras = extras
    .filter((extra) => (chosen[extra.id] ?? 0) > 0)
    .map((extra) => ({ ...extra, qty: chosen[extra.id] }));
  const selectedOptions = listSelectedMenuOptions(optionGroups, chosenOptions);
  const unit =
    Number(item.price) +
    chosenExtras.reduce((sum, extra) => sum + Number(extra.price) * extra.qty, 0) +
    calculateMenuOptionDelta(selectedOptions);
  const total = unit * qty;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex justify-between items-start gap-2">
            <span>{item.name}</span>
            <button onClick={onClose}>
              <X className="h-4 w-4" />
            </button>
          </DialogTitle>
          <DialogDescription className="sr-only">
            Escolha quantidade, adicionais e personalizações para {item.name}.
          </DialogDescription>
        </DialogHeader>
        <MenuImage
          src={item.image_url}
          alt={item.name}
          className="h-48 w-full rounded-md object-cover"
        />
        {item.description && <p className="text-sm text-muted-foreground">{item.description}</p>}
        {!!item.dietary_tags?.length && (
          <div className="flex flex-wrap gap-1">
            {item.dietary_tags.map((tag) => (
              <Badge key={tag} variant="outline">
                {dietaryTagLabel(tag)}
              </Badge>
            ))}
          </div>
        )}
        <ItemPrice item={item} />

        {optionGroups.map((group) => {
          const selectedCount = group.values.reduce(
            (sum, value) => sum + (chosenOptions[value.id] ?? 0),
            0,
          );
          return (
            <div key={group.id} className="rounded-xl border p-3">
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{group.name}</div>
                  {group.description && (
                    <div className="text-xs text-muted-foreground">{group.description}</div>
                  )}
                </div>
                <Badge variant={group.min_choices > 0 ? "default" : "secondary"}>
                  {group.min_choices > 0 ? "Obrigatório" : "Opcional"} · {selectedCount}/
                  {group.max_choices}
                </Badge>
              </div>
              {group.group_kind === "pizza_flavor" && group.pricing_strategy === "highest" && (
                <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  Pizza meio a meio: você pode escolher até {group.max_choices} sabores e paga o
                  valor do sabor mais caro.
                </p>
              )}
              <div className="space-y-1.5">
                {group.values.map((value) => {
                  const selected = chosenOptions[value.id] ?? 0;
                  if (group.max_choices === 1) {
                    return (
                      <button
                        key={value.id}
                        type="button"
                        className={`flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm transition ${selected ? "border-primary bg-primary/5" : "hover:bg-muted"}`}
                        onClick={() =>
                          setChosenOptions((previous) =>
                            setMenuOptionQuantity({
                              groups: optionGroups,
                              selected: previous,
                              groupId: group.id,
                              valueId: value.id,
                              quantity: selected ? 0 : 1,
                            }),
                          )
                        }
                      >
                        <span>
                          <span className="font-medium">{value.name}</span>
                          {Number(value.price_delta) > 0 && (
                            <span className="ml-2 text-muted-foreground">
                              + {brl(Number(value.price_delta))}
                            </span>
                          )}
                        </span>
                        <span
                          className={`grid h-5 w-5 place-items-center rounded-full border ${selected ? "border-primary bg-primary text-primary-foreground" : ""}`}
                        >
                          {selected ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                        </span>
                      </button>
                    );
                  }
                  return (
                    <div
                      key={value.id}
                      className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm"
                    >
                      <span>
                        <span className="font-medium">{value.name}</span>
                        {Number(value.price_delta) > 0 && (
                          <span className="ml-2 text-muted-foreground">
                            + {brl(Number(value.price_delta))}
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          disabled={selected === 0}
                          onClick={() =>
                            setChosenOptions((previous) =>
                              setMenuOptionQuantity({
                                groups: optionGroups,
                                selected: previous,
                                groupId: group.id,
                                valueId: value.id,
                                quantity: selected - 1,
                              }),
                            )
                          }
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-5 text-center font-semibold">{selected}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-7 w-7"
                          disabled={selected >= value.max_qty || selectedCount >= group.max_choices}
                          onClick={() =>
                            setChosenOptions((previous) =>
                              setMenuOptionQuantity({
                                groups: optionGroups,
                                selected: previous,
                                groupId: group.id,
                                valueId: value.id,
                                quantity: selected + 1,
                              }),
                            )
                          }
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {extras.length > 0 && (
          <div>
            <div className="text-sm font-semibold mb-2">Adicionais</div>
            <div className="space-y-1">
              {extras.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-2 rounded border p-2 text-sm cursor-pointer hover:bg-muted"
                >
                  <span>
                    <span className="font-medium">{e.name}</span>
                    <span className="ml-2 text-muted-foreground">+ {brl(e.price)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      disabled={(chosen[e.id] ?? 0) === 0}
                      onClick={() =>
                        setChosen((previous) => ({
                          ...previous,
                          [e.id]: Math.max(0, (previous[e.id] ?? 0) - 1),
                        }))
                      }
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-5 text-center font-semibold">{chosen[e.id] ?? 0}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-7 w-7"
                      disabled={(chosen[e.id] ?? 0) >= e.max_qty}
                      onClick={() =>
                        setChosen((previous) => ({
                          ...previous,
                          [e.id]: Math.min(e.max_qty, (previous[e.id] ?? 0) + 1),
                        }))
                      }
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <Label>Observações</Label>
          <Textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex.: sem cebola, ponto da carne…"
          />
        </div>

        <DialogFooter className="flex items-center justify-between gap-3 sm:justify-between">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" onClick={() => setQty((q) => Math.max(1, q - 1))}>
              <Minus className="h-3 w-3" />
            </Button>
            <span className="w-8 text-center font-semibold">{qty}</span>
            <Button size="icon" variant="outline" onClick={() => setQty((q) => q + 1)}>
              <Plus className="h-3 w-3" />
            </Button>
          </div>
          <Button
            className="flex-1"
            onClick={() => {
              const selectionError = validateMenuOptionSelection(optionGroups, chosenOptions);
              if (selectionError) return toast.error(selectionError);
              onAdd({
                uid: `${item.id}-${Date.now()}`,
                item,
                qty,
                extras: chosenExtras,
                options: selectedOptions,
                notes,
                unit,
                total,
              });
            }}
          >
            Adicionar · {brl(total)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FechaPedido({ onFecha }: { onFecha: () => void }) {
  useEffect(() => onFecha(), [onFecha]);
  return null;
}

const DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const NOME_DIA: Record<string, string> = {
  seg: "Segunda",
  ter: "Terça",
  qua: "Quarta",
  qui: "Quinta",
  sex: "Sexta",
  sab: "Sábado",
  dom: "Domingo",
};
function hora(valor: string) {
  const [h, m] = valor.split(":");
  return m === "00" ? `${Number(h)}h` : `${Number(h)}h${m}`;
}
// "Segunda a sexta, 7h30 às 18h30" a partir de {"seg": "07:30-18:30", ...}
function horarioTexto(horas: Record<string, unknown> | null) {
  if (!horas) return "";
  const abertos = DIAS.filter(
    (d) => typeof horas[d] === "string" && /^\d{2}:\d{2}-\d{2}:\d{2}$/.test(String(horas[d])),
  );
  if (abertos.length === 0) return "";
  // Um dia de folga só e o mesmo horário nos outros: "Todo dia menos quarta, 18h30 às 23h"
  const faixas = [...new Set(abertos.map((d) => String(horas[d])))];
  if (abertos.length === 6 && faixas.length === 1) {
    const folga = DIAS.find((d) => !abertos.includes(d))!;
    const [a, b] = faixas[0].split("-");
    return `Todo dia menos ${NOME_DIA[folga].toLowerCase()}, ${hora(a)} às ${hora(b)}`;
  }
  const grupos: { dias: string[]; faixa: string }[] = [];
  abertos.forEach((d) => {
    const faixa = String(horas[d]);
    const ultimo = grupos[grupos.length - 1];
    if (
      ultimo &&
      ultimo.faixa === faixa &&
      DIAS.indexOf(d) === DIAS.indexOf(ultimo.dias[ultimo.dias.length - 1]) + 1
    )
      ultimo.dias.push(d);
    else grupos.push({ dias: [d], faixa });
  });
  return grupos
    .map((g) => {
      const [a, b] = g.faixa.split("-");
      const dias =
        g.dias.length === 1
          ? NOME_DIA[g.dias[0]]
          : g.dias.length === 2
            ? `${NOME_DIA[g.dias[0]]} e ${NOME_DIA[g.dias[1]].toLowerCase()}`
            : `${NOME_DIA[g.dias[0]]} a ${NOME_DIA[g.dias[g.dias.length - 1]].toLowerCase()}`;
      return `${dias}, ${hora(a)} às ${hora(b)}`;
    })
    .join(" · ");
}
