/* eslint-disable @typescript-eslint/no-explicit-any -- Operational columns are introduced by the V2.1 migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MapPin, Bike, Plus, Phone, Clock3, WalletCards } from "lucide-react";
import { brl } from "@/lib/format";
import { formatBrazilPhone, isValidBrazilPhone, normalizeBrazilPhone } from "@/lib/input-format";
import { assignRestaurantOrderRider } from "@/lib/order.functions";
import { toast } from "sonner";

export const Route = createFileRoute("/app/entregas")({ component: Page });

type Rider = {
  id: string;
  name: string;
  phone: string;
  vehicle_type: string | null;
  plate: string | null;
  active: boolean;
  commission_pct: number;
  availability: "available" | "on_route" | "offline";
  fee_type: "percent" | "fixed";
  fee_value: number | null;
};
type DeliveryZone = {
  id: string;
  name: string;
  city: string | null;
  region: string | null;
  delivery_fee: number | null;
  min_order: number | null;
  eta_minutes: number;
  active: boolean;
  zone_type: "neighborhood" | "radius";
  center_latitude: number | null;
  center_longitude: number | null;
  radius_km: number | null;
};
type Order = {
  id: string;
  customer_name: string;
  status: string;
  total: number;
  rider_id: string | null;
  type: string;
  created_at: string;
};

function Page() {
  const { companyId } = useAuth();
  const qc = useQueryClient();
  const assignRider = useServerFn(assignRestaurantOrderRider);
  const [open, setOpen] = useState(false);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    vehicle_type: "moto",
    plate: "",
    fee_type: "fixed" as "fixed" | "percent",
    fee_value: 0,
  });
  const [zoneForm, setZoneForm] = useState({
    name: "",
    city: "",
    region: "",
    delivery_fee: 0,
    min_order: 0,
    eta_minutes: 45,
    zone_type: "neighborhood" as "neighborhood" | "radius",
    center_latitude: "",
    center_longitude: "",
    radius_km: 5,
  });

  const { data: riders = [] } = useQuery({
    queryKey: ["riders", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("rider")
        .select("*")
        .eq("company_id", companyId!)
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as Rider[];
    },
  });

  const { data: zones = [] } = useQuery({
    queryKey: ["delivery-zones", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("delivery_zone")
        .select(
          "id,name,city,region,delivery_fee,min_order,eta_minutes,active,zone_type,center_latitude,center_longitude,radius_km",
        )
        .eq("company_id", companyId!)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as DeliveryZone[];
    },
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["deliveries", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("order")
        .select("id,customer_name,status,total,rider_id,type,created_at")
        .eq("company_id", companyId!)
        .in("status", ["pronto", "saiu"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Order[];
    },
  });

  const createRider = useMutation({
    mutationFn: async () => {
      if (!isValidBrazilPhone(form.phone)) {
        throw new Error("Informe um telefone válido com DDD.");
      }
      if (!form.name.trim()) throw new Error("Informe o nome do entregador.");
      if (!Number.isFinite(form.fee_value) || form.fee_value < 0)
        throw new Error("Informe uma comissão válida.");
      const { error } = await (supabase as any).from("rider").insert({
        ...form,
        name: form.name.trim(),
        phone: normalizeBrazilPhone(form.phone),
        plate: form.plate.trim().toUpperCase(),
        company_id: companyId!,
        commission_pct: form.fee_type === "percent" ? form.fee_value : 0,
        availability: "available",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["riders"] });
      setOpen(false);
      setForm({
        name: "",
        phone: "",
        vehicle_type: "moto",
        plate: "",
        fee_type: "fixed",
        fee_value: 0,
      });
      toast.success("Entregador cadastrado");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const createZone = useMutation({
    mutationFn: async () => {
      if (zoneForm.name.trim().length < 2) throw new Error("Informe o nome do bairro ou região.");
      if (
        !Number.isFinite(zoneForm.delivery_fee) ||
        zoneForm.delivery_fee < 0 ||
        !Number.isFinite(zoneForm.min_order) ||
        zoneForm.min_order < 0
      ) {
        throw new Error("Revise a taxa e o pedido mínimo.");
      }
      if (zoneForm.eta_minutes < 5 || zoneForm.eta_minutes > 360)
        throw new Error("A previsão deve ficar entre 5 e 360 minutos.");
      const latitude = Number(zoneForm.center_latitude);
      const longitude = Number(zoneForm.center_longitude);
      if (
        zoneForm.zone_type === "radius" &&
        (!Number.isFinite(latitude) ||
          latitude < -90 ||
          latitude > 90 ||
          !Number.isFinite(longitude) ||
          longitude < -180 ||
          longitude > 180 ||
          !Number.isFinite(zoneForm.radius_km) ||
          zoneForm.radius_km <= 0 ||
          zoneForm.radius_km > 100)
      )
        throw new Error("Revise latitude, longitude e raio de atendimento.");
      const { error } = await (supabase as any).from("delivery_zone").insert({
        company_id: companyId!,
        name: zoneForm.name.trim(),
        city: zoneForm.city.trim() || null,
        region: zoneForm.region.trim() || null,
        delivery_fee: zoneForm.delivery_fee,
        min_order: zoneForm.min_order,
        eta_minutes: zoneForm.eta_minutes,
        active: true,
        zone_type: zoneForm.zone_type,
        center_latitude: zoneForm.zone_type === "radius" ? latitude : null,
        center_longitude: zoneForm.zone_type === "radius" ? longitude : null,
        radius_km: zoneForm.zone_type === "radius" ? zoneForm.radius_km : null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["delivery-zones"] });
      setZoneOpen(false);
      setZoneForm({
        name: "",
        city: "",
        region: "",
        delivery_fee: 0,
        min_order: 0,
        eta_minutes: 45,
        zone_type: "neighborhood",
        center_latitude: "",
        center_longitude: "",
        radius_km: 5,
      });
      toast.success("Bairro adicionado à área de entrega");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleZone = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await (supabase as any)
        .from("delivery_zone")
        .update({ active })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["delivery-zones"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const setRiderAvailability = useMutation({
    mutationFn: async ({
      id,
      availability,
    }: {
      id: string;
      availability: Rider["availability"];
    }) => {
      const { error } = await (supabase as any)
        .from("rider")
        .update({ availability })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["riders"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const assign = useMutation({
    mutationFn: async ({ orderId, riderId }: { orderId: string; riderId: string }) => {
      if (
        !riders.some(
          (rider) => rider.id === riderId && rider.active && rider.availability === "available",
        )
      ) {
        throw new Error("Selecione um entregador disponível deste restaurante.");
      }
      return assignRider({ data: { orderId, riderId } });
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["deliveries"] });
      qc.invalidateQueries({ queryKey: ["riders"] });
      qc.invalidateQueries({ queryKey: ["orders-v2"] });
      toast.success(
        result.whatsappNotified
          ? "Entregador atribuído e cliente avisado no WhatsApp."
          : "Entregador atribuído.",
      );
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const enRoute = orders.filter((o) => o.status === "saiu").length;
  const pending = orders.filter((o) => o.status === "pronto" && !o.rider_id).length;
  const activeRiders = riders.filter((r) => r.active && r.availability !== "offline").length;
  const activeZones = zones.filter((zone) => zone.active);
  const averageFee = activeZones.length
    ? activeZones.reduce((sum, zone) => sum + Number(zone.delivery_fee ?? 0), 0) /
      activeZones.length
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Entregas"
        description="Bairros, taxas, motoboys e despacho manual em uma única central"
        actions={
          <div className="flex flex-wrap gap-2">
            <Dialog open={zoneOpen} onOpenChange={setZoneOpen}>
              <DialogTrigger asChild>
                <Button variant="outline">
                  <MapPin className="mr-1 h-4 w-4" /> Nova área
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Adicionar área de entrega</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label>Tipo da área</Label>
                    <Select
                      value={zoneForm.zone_type}
                      onValueChange={(value) =>
                        setZoneForm({ ...zoneForm, zone_type: value as "neighborhood" | "radius" })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="neighborhood">
                          Bairro / região escolhida pelo cliente
                        </SelectItem>
                        <SelectItem value="radius">Raio calculado pela geolocalização</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Nome *</Label>
                    <Input
                      value={zoneForm.name}
                      onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                      placeholder="Ex.: Centro"
                    />
                  </div>
                  <div>
                    <Label>Cidade</Label>
                    <Input
                      value={zoneForm.city}
                      onChange={(e) => setZoneForm({ ...zoneForm, city: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label>Região</Label>
                    <Input
                      value={zoneForm.region}
                      onChange={(e) => setZoneForm({ ...zoneForm, region: e.target.value })}
                      placeholder="Ex.: Zona Norte"
                    />
                  </div>
                  {zoneForm.zone_type === "radius" && (
                    <>
                      <div>
                        <Label>Latitude do restaurante</Label>
                        <Input
                          type="number"
                          step="0.000001"
                          value={zoneForm.center_latitude}
                          onChange={(event) =>
                            setZoneForm({ ...zoneForm, center_latitude: event.target.value })
                          }
                          placeholder="-23.550520"
                        />
                      </div>
                      <div>
                        <Label>Longitude do restaurante</Label>
                        <Input
                          type="number"
                          step="0.000001"
                          value={zoneForm.center_longitude}
                          onChange={(event) =>
                            setZoneForm({ ...zoneForm, center_longitude: event.target.value })
                          }
                          placeholder="-46.633308"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label>Raio atendido (km)</Label>
                        <Input
                          type="number"
                          min={0.1}
                          max={100}
                          step="0.1"
                          value={zoneForm.radius_km}
                          onChange={(event) =>
                            setZoneForm({ ...zoneForm, radius_km: Number(event.target.value) })
                          }
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          O cliente autoriza a localização; o servidor mede a distância e escolhe a
                          menor faixa válida.
                        </p>
                      </div>
                    </>
                  )}
                  <div>
                    <Label>Taxa (R$)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={zoneForm.delivery_fee}
                      onChange={(e) =>
                        setZoneForm({ ...zoneForm, delivery_fee: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div>
                    <Label>Pedido mínimo (R$)</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={zoneForm.min_order}
                      onChange={(e) =>
                        setZoneForm({ ...zoneForm, min_order: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Previsão de entrega (min)</Label>
                    <Input
                      type="number"
                      min={5}
                      max={360}
                      value={zoneForm.eta_minutes}
                      onChange={(e) =>
                        setZoneForm({ ...zoneForm, eta_minutes: Number(e.target.value) })
                      }
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button onClick={() => createZone.mutate()} disabled={createZone.isPending}>
                    {createZone.isPending ? "Salvando…" : "Adicionar área"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Plus className="h-4 w-4 mr-1" />
                  Novo entregador
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Cadastrar entregador</DialogTitle>
                </DialogHeader>
                <div className="space-y-3">
                  <Input
                    placeholder="Nome"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      value={form.fee_type}
                      onValueChange={(value) =>
                        setForm({ ...form, fee_type: value as "fixed" | "percent" })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="fixed">Valor por entrega</SelectItem>
                        <SelectItem value="percent">Percentual</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.fee_value}
                      onChange={(e) => setForm({ ...form, fee_value: Number(e.target.value) })}
                      placeholder={form.fee_type === "fixed" ? "R$ por entrega" : "% por entrega"}
                    />
                  </div>
                  <Input
                    placeholder="Telefone"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: formatBrazilPhone(e.target.value) })}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={15}
                  />
                  <Select
                    value={form.vehicle_type}
                    onValueChange={(v) => setForm({ ...form, vehicle_type: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="moto">Moto</SelectItem>
                      <SelectItem value="bike">Bicicleta</SelectItem>
                      <SelectItem value="carro">Carro</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder="Placa (opcional)"
                    value={form.plate}
                    onChange={(e) =>
                      setForm({ ...form, plate: e.target.value.toUpperCase().slice(0, 8) })
                    }
                    autoCapitalize="characters"
                    spellCheck={false}
                  />
                </div>
                <DialogFooter>
                  <Button onClick={() => createRider.mutate()} disabled={!form.name || !form.phone}>
                    Cadastrar
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
        <KpiCard label="Entregadores ativos" value={activeRiders} />
        <KpiCard label="Em rota agora" value={enRoute} />
        <KpiCard
          label="Aguardando entregador"
          value={pending}
          hint={pending > 0 ? "Atribua abaixo" : "Tudo certo"}
        />
        <KpiCard
          label="Bairros ativos"
          value={activeZones.length}
          hint={activeZones.length ? `Taxa média ${brl(averageFee)}` : "Cadastre a cobertura"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <Bike className="h-4 w-4" />
            Entregadores
          </h3>
          <div className="space-y-2">
            {riders.map((r) => (
              <div key={r.id} className="rounded-xl border p-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground flex items-center gap-2">
                      <Phone className="h-3 w-3" />
                      {formatBrazilPhone(r.phone)} · {r.vehicle_type}
                      {r.plate ? ` · ${r.plate}` : ""}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                      <WalletCards className="h-3 w-3" />
                      {r.fee_type === "fixed"
                        ? `${brl(Number(r.fee_value ?? 0))} por entrega`
                        : `${Number(r.fee_value ?? r.commission_pct ?? 0)}% por entrega`}
                    </div>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      r.availability === "available"
                        ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700"
                        : r.availability === "on_route"
                          ? "border-blue-500/30 bg-blue-500/15 text-blue-700"
                          : "bg-muted"
                    }
                  >
                    {r.availability === "available"
                      ? "Disponível"
                      : r.availability === "on_route"
                        ? "Em rota"
                        : "Offline"}
                  </Badge>
                </div>
                <Select
                  value={r.availability}
                  onValueChange={(availability) =>
                    setRiderAvailability.mutate({
                      id: r.id,
                      availability: availability as Rider["availability"],
                    })
                  }
                >
                  <SelectTrigger className="mt-3 h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="available">Disponível para entrega</SelectItem>
                    <SelectItem value="on_route">Em rota</SelectItem>
                    <SelectItem value="offline">Fora do turno</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}
            {riders.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum entregador cadastrado.</p>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            Bairros e regiões atendidas
          </h3>
          <div className="space-y-2">
            {zones.map((zone) => (
              <div key={zone.id} className="flex items-center gap-3 rounded-xl border p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{zone.name}</div>
                  <Badge variant="outline" className="mt-1 text-[10px]">
                    {zone.zone_type === "radius"
                      ? `Raio de ${Number(zone.radius_km).toFixed(1)} km`
                      : "Bairro / região"}
                  </Badge>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{brl(Number(zone.delivery_fee ?? 0))} de taxa</span>
                    <span>Mínimo {brl(Number(zone.min_order ?? 0))}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock3 className="h-3 w-3" /> {zone.eta_minutes} min
                    </span>
                    {(zone.city || zone.region) && (
                      <span>{[zone.city, zone.region].filter(Boolean).join(" · ")}</span>
                    )}
                  </div>
                </div>
                <Switch
                  checked={zone.active}
                  aria-label={`${zone.active ? "Desativar" : "Ativar"} ${zone.name}`}
                  onCheckedChange={(active) => toggleZone.mutate({ id: zone.id, active })}
                />
              </div>
            ))}
            {zones.length === 0 && (
              <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                Cadastre os bairros para cobrar a taxa, o mínimo e o prazo corretos no checkout.
              </div>
            )}
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <h3 className="font-semibold mb-3">Pedidos prontos / em rota</h3>
        <div className="space-y-2">
          {orders.map((o) => {
            const rider = riders.find((r) => r.id === o.rider_id);
            return (
              <div
                key={o.id}
                className="flex justify-between items-center border rounded p-3 text-sm gap-3"
              >
                <div className="flex-1">
                  <div className="font-medium">{o.customer_name}</div>
                  <div className="text-xs text-muted-foreground capitalize">
                    {o.status} · {o.type} · {brl(o.total)}
                  </div>
                </div>
                {rider ? (
                  <Badge
                    variant="outline"
                    className="bg-blue-500/15 text-blue-700 border-blue-500/30"
                  >
                    {rider.name}
                  </Badge>
                ) : (
                  <Select onValueChange={(v) => assign.mutate({ orderId: o.id, riderId: v })}>
                    <SelectTrigger className="w-44">
                      <SelectValue placeholder="Atribuir entregador" />
                    </SelectTrigger>
                    <SelectContent>
                      {riders
                        .filter((r) => r.active && r.availability === "available")
                        .map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            {r.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            );
          })}
          {orders.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum pedido aguardando entrega.</p>
          )}
        </div>
      </Card>
    </div>
  );
}
