/* eslint-disable @typescript-eslint/no-explicit-any -- New migration types are regenerated after cloud apply. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/PageHeader";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/format";
import { CalendarClock, Coins, Gift, Percent, Plus, TicketPercent, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/app/promocoes")({ component: PromotionsPage });

type Coupon = {
  id: string;
  code: string;
  name: string;
  discount_type: "fixed" | "percent";
  discount_value: number;
  min_order: number;
  max_uses: number | null;
  uses_count: number;
  ends_at: string | null;
  active: boolean;
};
type MenuItem = { id: string; name: string; price: number };
type Campaign = {
  id: string;
  name: string;
  promotion_type: "scheduled_price" | "buy_x_get_y" | "cashback";
  menu_item_id: string | null;
  reward_menu_item_id: string | null;
  promotional_price: number | null;
  buy_quantity: number | null;
  reward_quantity: number | null;
  cashback_percent: number | null;
  weekdays: number[];
  daily_start: string | null;
  daily_end: string | null;
  starts_at: string | null;
  ends_at: string | null;
  active: boolean;
};

const initialForm = {
  code: "",
  name: "",
  discountType: "percent" as "fixed" | "percent",
  discountValue: 10,
  minOrder: 0,
  maxUses: "",
  endsAt: "",
};

function PromotionsPage() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initialForm);
  const [campaign, setCampaign] = useState({
    name: "",
    type: "scheduled_price" as Campaign["promotion_type"],
    menuItemId: "",
    rewardMenuItemId: "",
    value: 0,
    buyQuantity: 2,
    rewardQuantity: 1,
    weekdays: [0, 1, 2, 3, 4, 5, 6] as number[],
    dailyStart: "",
    dailyEnd: "",
    startsAt: "",
    endsAt: "",
  });

  const { data: coupons = [] } = useQuery({
    queryKey: ["coupons", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("coupon")
        .select(
          "id,code,name,discount_type,discount_value,min_order,max_uses,uses_count,ends_at,active",
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Coupon[];
    },
  });

  const { data: menuItems = [] } = useQuery({
    queryKey: ["promotion-menu-items", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_item")
        .select("id,name,price")
        .eq("company_id", companyId)
        .neq("publication_status", "archived")
        .order("name");
      if (error) throw error;
      return (data ?? []) as MenuItem[];
    },
  });

  const { data: campaigns = [] } = useQuery({
    queryKey: ["promotion-campaigns", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("promotion_campaign")
        .select(
          "id,name,promotion_type,menu_item_id,reward_menu_item_id,promotional_price,buy_quantity,reward_quantity,cashback_percent,weekdays,daily_start,daily_end,starts_at,ends_at,active",
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Campaign[];
    },
  });

  const createCampaign = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      if (campaign.name.trim().length < 2) throw new Error("Informe o nome da campanha.");
      if (campaign.type !== "cashback" && !campaign.menuItemId)
        throw new Error("Escolha o produto da promoção.");
      if (campaign.type === "buy_x_get_y" && !campaign.rewardMenuItemId)
        throw new Error("Escolha o produto grátis.");
      if (
        campaign.type !== "buy_x_get_y" &&
        (!Number.isFinite(campaign.value) || campaign.value <= 0)
      )
        throw new Error("Informe um valor maior que zero.");
      const payload = {
        company_id: companyId,
        name: campaign.name.trim(),
        promotion_type: campaign.type,
        menu_item_id: campaign.type === "cashback" ? null : campaign.menuItemId,
        reward_menu_item_id: campaign.type === "buy_x_get_y" ? campaign.rewardMenuItemId : null,
        promotional_price: campaign.type === "scheduled_price" ? campaign.value : null,
        buy_quantity: campaign.type === "buy_x_get_y" ? campaign.buyQuantity : null,
        reward_quantity: campaign.type === "buy_x_get_y" ? campaign.rewardQuantity : null,
        cashback_percent: campaign.type === "cashback" ? campaign.value : null,
        weekdays: campaign.weekdays,
        daily_start: campaign.dailyStart || null,
        daily_end: campaign.dailyEnd || null,
        starts_at: campaign.startsAt ? new Date(campaign.startsAt).toISOString() : null,
        ends_at: campaign.endsAt ? new Date(campaign.endsAt).toISOString() : null,
      };
      const { error } = await (supabase as any).from("promotion_campaign").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      setCampaign((current) => ({
        ...current,
        name: "",
        menuItemId: "",
        rewardMenuItemId: "",
        value: 0,
      }));
      void queryClient.invalidateQueries({ queryKey: ["promotion-campaigns"] });
      toast.success("Campanha programada.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createCoupon = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      const normalizedCode = form.code.trim().toUpperCase();
      const normalizedName = form.name.trim();
      if (normalizedName.length < 2 || normalizedName.length > 120) {
        throw new Error("Informe um nome entre 2 e 120 caracteres.");
      }
      if (!/^[A-Z0-9_-]{1,40}$/.test(normalizedCode)) {
        throw new Error("Use até 40 letras, números, hífen ou sublinhado no código.");
      }
      if (!Number.isFinite(form.discountValue) || form.discountValue <= 0) {
        throw new Error("Informe um desconto maior que zero.");
      }
      if (form.discountType === "percent" && form.discountValue > 100) {
        throw new Error("O desconto percentual não pode ultrapassar 100%.");
      }
      if (!Number.isFinite(form.minOrder) || form.minOrder < 0) {
        throw new Error("O pedido mínimo não pode ser negativo.");
      }
      const maxUses = form.maxUses ? Number(form.maxUses) : null;
      if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
        throw new Error("O limite de usos precisa ser um número inteiro maior que zero.");
      }
      const endsAt = form.endsAt ? new Date(form.endsAt) : null;
      if (endsAt && (!Number.isFinite(endsAt.getTime()) || endsAt.getTime() <= Date.now())) {
        throw new Error("Escolha uma validade futura.");
      }
      const { error } = await (supabase as any).from("coupon").insert({
        company_id: companyId,
        code: normalizedCode,
        name: normalizedName,
        discount_type: form.discountType,
        discount_value: form.discountValue,
        min_order: form.minOrder,
        max_uses: maxUses,
        ends_at: endsAt?.toISOString() ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm(initialForm);
      void queryClient.invalidateQueries({ queryKey: ["coupons"] });
      toast.success("Cupom criado.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleCoupon = async (coupon: Coupon) => {
    const { error } = await (supabase as any)
      .from("coupon")
      .update({ active: !coupon.active })
      .eq("id", coupon.id)
      .eq("company_id", companyId);
    if (error) return toast.error(error.message);
    void queryClient.invalidateQueries({ queryKey: ["coupons"] });
  };

  const removeCoupon = async (coupon: Coupon) => {
    if (!window.confirm(`Excluir o cupom ${coupon.code}?`)) return;
    const { error } = await (supabase as any)
      .from("coupon")
      .delete()
      .eq("id", coupon.id)
      .eq("company_id", companyId);
    if (error) return toast.error(error.message);
    void queryClient.invalidateQueries({ queryKey: ["coupons"] });
    toast.success("Cupom excluído.");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Promoções"
        description="Preço por horário, compre e ganhe, cashback e cupons para vender mais"
      />

      <Card className="p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-amber-100 text-amber-700">
            <CalendarClock className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-semibold">Campanhas automáticas</h2>
            <p className="text-sm text-muted-foreground">
              O servidor aplica a regra somente nos dias e horários escolhidos. Cashback entra na
              carteira após o pedido ser entregue.
            </p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <Label>Nome</Label>
            <Input
              value={campaign.name}
              onChange={(event) => setCampaign({ ...campaign, name: event.target.value })}
              placeholder="Terça da pizza"
            />
          </div>
          <div>
            <Label>Tipo</Label>
            <select
              className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={campaign.type}
              onChange={(event) =>
                setCampaign({ ...campaign, type: event.target.value as Campaign["promotion_type"] })
              }
            >
              <option value="scheduled_price">Preço promocional</option>
              <option value="buy_x_get_y">Compre e ganhe</option>
              <option value="cashback">Cashback na entrega</option>
            </select>
          </div>
          {campaign.type !== "cashback" && (
            <div>
              <Label>Produto</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={campaign.menuItemId}
                onChange={(event) => setCampaign({ ...campaign, menuItemId: event.target.value })}
              >
                <option value="">Escolha</option>
                {menuItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <Label>
              {campaign.type === "cashback"
                ? "Cashback (%)"
                : campaign.type === "scheduled_price"
                  ? "Preço promocional"
                  : "Regra"}
            </Label>
            {campaign.type === "buy_x_get_y" ? (
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={campaign.buyQuantity}
                  onChange={(event) =>
                    setCampaign({ ...campaign, buyQuantity: Number(event.target.value), value: 1 })
                  }
                  aria-label="Quantidade comprada"
                />
                <Input
                  type="number"
                  min={1}
                  max={50}
                  value={campaign.rewardQuantity}
                  onChange={(event) =>
                    setCampaign({
                      ...campaign,
                      rewardQuantity: Number(event.target.value),
                      value: 1,
                    })
                  }
                  aria-label="Quantidade grátis"
                />
              </div>
            ) : (
              <Input
                type="number"
                min={0.01}
                max={campaign.type === "cashback" ? 50 : undefined}
                step="0.01"
                value={campaign.value}
                onChange={(event) =>
                  setCampaign({ ...campaign, value: Number(event.target.value) })
                }
              />
            )}
          </div>
          {campaign.type === "buy_x_get_y" && (
            <div>
              <Label>Produto grátis</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={campaign.rewardMenuItemId}
                onChange={(event) =>
                  setCampaign({ ...campaign, rewardMenuItemId: event.target.value })
                }
              >
                <option value="">Escolha</option>
                {menuItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <Label>Início diário</Label>
            <Input
              type="time"
              value={campaign.dailyStart}
              onChange={(event) => setCampaign({ ...campaign, dailyStart: event.target.value })}
            />
          </div>
          <div>
            <Label>Fim diário</Label>
            <Input
              type="time"
              value={campaign.dailyEnd}
              onChange={(event) => setCampaign({ ...campaign, dailyEnd: event.target.value })}
            />
          </div>
          <div className="flex items-end">
            <Button
              className="w-full"
              disabled={createCampaign.isPending}
              onClick={() => createCampaign.mutate()}
            >
              <Plus className="mr-1 h-4 w-4" /> Criar campanha
            </Button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((label, day) => {
            const selected = campaign.weekdays.includes(day);
            return (
              <Button
                key={label}
                type="button"
                size="sm"
                variant={selected ? "default" : "outline"}
                onClick={() =>
                  setCampaign({
                    ...campaign,
                    weekdays: selected
                      ? campaign.weekdays.filter((value) => value !== day)
                      : [...campaign.weekdays, day].sort(),
                  })
                }
              >
                {label}
              </Button>
            );
          })}
        </div>
        {!!campaigns.length && (
          <div className="mt-5 grid gap-3 lg:grid-cols-3">
            {campaigns.map((entry) => (
              <div key={entry.id} className="rounded-xl border p-3">
                <div className="flex items-center gap-2 font-semibold">
                  {entry.promotion_type === "cashback" ? (
                    <Coins className="h-4 w-4 text-emerald-600" />
                  ) : entry.promotion_type === "buy_x_get_y" ? (
                    <Gift className="h-4 w-4 text-violet-600" />
                  ) : (
                    <CalendarClock className="h-4 w-4 text-amber-600" />
                  )}
                  {entry.name}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {entry.promotion_type === "cashback"
                    ? `${entry.cashback_percent}% de cashback`
                    : entry.promotion_type === "buy_x_get_y"
                      ? `Compre ${entry.buy_quantity} e ganhe ${entry.reward_quantity}`
                      : `Preço programado ${brl(Number(entry.promotional_price))}`}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit p-5">
          <div className="flex items-center gap-2 font-semibold">
            <Plus className="h-4 w-4" /> Novo cupom
          </div>
          <div className="mt-4 space-y-3">
            <div>
              <Label>Nome da promoção</Label>
              <Input
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Volte e ganhe 10%"
              />
            </div>
            <div>
              <Label>Código</Label>
              <Input
                value={form.code}
                onChange={(event) =>
                  setForm({ ...form, code: event.target.value.toUpperCase().replace(/\s/g, "") })
                }
                placeholder="VOLTE10"
              />
            </div>
            <div>
              <Label>Tipo de desconto</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={form.discountType}
                onChange={(event) =>
                  setForm({ ...form, discountType: event.target.value as "fixed" | "percent" })
                }
              >
                <option value="percent">Porcentagem</option>
                <option value="fixed">Valor fixo</option>
              </select>
            </div>
            <div>
              <Label>{form.discountType === "percent" ? "Desconto (%)" : "Desconto (R$)"}</Label>
              <Input
                type="number"
                min="0.01"
                max={form.discountType === "percent" ? "100" : undefined}
                step="0.01"
                value={form.discountValue}
                onChange={(event) =>
                  setForm({ ...form, discountValue: Number(event.target.value) })
                }
              />
            </div>
            <div>
              <Label>Pedido mínimo (R$)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.minOrder}
                onChange={(event) => setForm({ ...form, minOrder: Number(event.target.value) })}
              />
            </div>
            <div>
              <Label>Limite de usos (opcional)</Label>
              <Input
                type="number"
                min="1"
                value={form.maxUses}
                onChange={(event) => setForm({ ...form, maxUses: event.target.value })}
              />
            </div>
            <div>
              <Label>Validade (opcional)</Label>
              <Input
                type="datetime-local"
                value={form.endsAt}
                onChange={(event) => setForm({ ...form, endsAt: event.target.value })}
              />
            </div>
            <Button
              className="w-full"
              disabled={createCoupon.isPending}
              onClick={() => createCoupon.mutate()}
            >
              {createCoupon.isPending ? "Criando…" : "Criar cupom"}
            </Button>
          </div>
        </Card>

        <div className="space-y-3">
          {coupons.map((coupon) => (
            <Card key={coupon.id} className="flex flex-wrap items-center gap-4 p-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                {coupon.discount_type === "percent" ? (
                  <Percent className="h-5 w-5" />
                ) : (
                  <TicketPercent className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-[180px] flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{coupon.name}</span>
                  <Badge variant="secondary">{coupon.code}</Badge>
                </div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {coupon.discount_type === "percent"
                    ? `${coupon.discount_value}% de desconto`
                    : `${brl(Number(coupon.discount_value))} de desconto`}
                  {Number(coupon.min_order) > 0 ? ` · mínimo ${brl(Number(coupon.min_order))}` : ""}
                  {` · ${coupon.uses_count}${coupon.max_uses ? `/${coupon.max_uses}` : ""} usos`}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Switch checked={coupon.active} onCheckedChange={() => void toggleCoupon(coupon)} />
                <Button variant="ghost" size="icon" onClick={() => void removeCoupon(coupon)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </Card>
          ))}
          {coupons.length === 0 && (
            <Card className="p-10 text-center text-sm text-muted-foreground">
              Nenhum cupom criado ainda.
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
