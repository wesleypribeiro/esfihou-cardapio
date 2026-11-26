import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { demoRiders, demoZones, demoOrders } from "@/lib/demoData";
import { brl } from "@/lib/format";
import { MapPin, Bike, Clock3, Navigation, Route as RouteIcon, Store } from "lucide-react";

export const Route = createFileRoute("/demo/entregas")({ component: Page });

function Page() {
  const ativos = demoRiders.filter((r) => r.active);
  const onRoute = demoOrders.filter((o) => o.status === "saiu");

  return (
    <div className="space-y-6">
      <PageHeader title="Entregas" description="Frota, zonas e pedidos em rota" />

      <div className="grid gap-3 md:grid-cols-4">
        <KpiCard label="Entregadores ativos" value={ativos.length} />
        <KpiCard label="Pedidos na rua" value={onRoute.length} />
        <KpiCard label="Zonas configuradas" value={demoZones.length} />
        <KpiCard
          label="Taxa média entrega"
          value={brl(demoZones.reduce((s, z) => s + z.delivery_fee, 0) / demoZones.length)}
        />
      </div>

      <Card className="overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h3 className="flex items-center gap-2 font-semibold">
              <RouteIcon className="h-4 w-4" /> Rotas em andamento
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Visão operacional demonstrativa dos pedidos que já saíram.
            </p>
          </div>
          <Badge
            variant="outline"
            className="gap-1.5 border-emerald-200 bg-emerald-50 text-emerald-700"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Atualizado agora
          </Badge>
        </div>
        <div className="relative h-[310px] overflow-hidden bg-[#f4f0e7]">
          <div
            className="absolute inset-0 opacity-60"
            style={{
              backgroundImage:
                "linear-gradient(28deg, transparent 46%, rgba(255,255,255,.95) 47%, rgba(255,255,255,.95) 53%, transparent 54%), linear-gradient(92deg, transparent 47%, rgba(255,255,255,.9) 48%, rgba(255,255,255,.9) 52%, transparent 53%), linear-gradient(152deg, transparent 47%, rgba(255,255,255,.75) 48%, rgba(255,255,255,.75) 52%, transparent 53%)",
              backgroundSize: "190px 150px, 240px 180px, 220px 165px",
            }}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 1000 310"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
          >
            <path
              d="M445 162 C390 150, 315 112, 236 74"
              fill="none"
              stroke="#fb7185"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="9 10"
            />
            <path
              d="M448 164 C535 174, 626 207, 770 242"
              fill="none"
              stroke="#f97316"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="9 10"
            />
            <path
              d="M451 160 C540 124, 650 96, 825 88"
              fill="none"
              stroke="#10b981"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray="9 10"
            />
          </svg>

          <div className="absolute left-[44%] top-[43%] -translate-x-1/2 -translate-y-1/2">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border-4 border-white bg-zinc-950 text-white shadow-xl">
              <Store className="h-5 w-5" />
            </div>
            <span className="mt-1 block whitespace-nowrap rounded-full bg-white px-2 py-1 text-[10px] font-bold shadow-sm">
              Hamburgueria do Zé
            </span>
          </div>

          {[
            { left: "21%", top: "17%", customer: "Juliana", eta: "8 min", tone: "bg-rose-500" },
            { left: "75%", top: "70%", customer: "Rafael", eta: "14 min", tone: "bg-orange-500" },
            { left: "81%", top: "19%", customer: "Camila", eta: "19 min", tone: "bg-emerald-500" },
          ].map((stop) => (
            <div
              key={stop.customer}
              className="absolute"
              style={{ left: stop.left, top: stop.top }}
            >
              <div
                className={`grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-white text-white shadow-lg ${stop.tone}`}
              >
                <MapPin className="h-3.5 w-3.5" />
              </div>
              <div className="mt-1 -translate-x-1/2 whitespace-nowrap rounded-lg border bg-white/95 px-2 py-1 shadow-sm">
                <p className="text-[10px] font-bold">{stop.customer}</p>
                <p className="flex items-center gap-1 text-[9px] text-muted-foreground">
                  <Clock3 className="h-2.5 w-2.5" /> {stop.eta}
                </p>
              </div>
            </div>
          ))}

          <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white/95 px-3 py-2 shadow-sm backdrop-blur">
            <div className="flex items-center gap-2 text-xs font-medium">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-zinc-950 text-white">
                <Bike className="h-3.5 w-3.5" />
              </span>
              3 motoboys em rota
            </div>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Navigation className="h-3.5 w-3.5 text-emerald-600" /> Próxima entrega em 8 min
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <Bike className="h-4 w-4" />
            Entregadores
          </h3>
          <div className="space-y-2">
            {demoRiders.map((r) => (
              <div
                key={r.id}
                className="flex justify-between items-center border rounded p-3 text-sm"
              >
                <div>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.phone} · {r.vehicle_type}
                    {r.plate ? ` · ${r.plate}` : ""} · {r.commission_pct}%
                  </div>
                </div>
                <Badge variant={r.active ? "default" : "secondary"}>
                  {r.active ? "Ativo" : "Inativo"}
                </Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold mb-3">Zonas de delivery</h3>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground uppercase">
              <tr>
                <th className="pb-2">Zona</th>
                <th className="pb-2">Taxa</th>
                <th className="pb-2">Mínimo</th>
                <th className="pb-2">ETA</th>
              </tr>
            </thead>
            <tbody>
              {demoZones.map((z) => (
                <tr key={z.id} className="border-t">
                  <td className="py-2 font-medium">{z.name}</td>
                  <td className="py-2">{brl(z.delivery_fee)}</td>
                  <td className="py-2">{brl(z.min_order)}</td>
                  <td className="py-2">{z.eta_minutes} min</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
