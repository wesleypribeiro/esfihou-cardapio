import { createFileRoute } from "@tanstack/react-router";
import { Armchair, Clock3, Plus, ReceiptText, Users } from "lucide-react";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { brl } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/demo/atendimento")({ component: DemoAtendimento });

const tables = [
  {
    name: "Mesa 01",
    capacity: 4,
    status: "occupied",
    customer: "Família Souza",
    guests: 4,
    total: 186.5,
    minutes: 38,
  },
  {
    name: "Mesa 02",
    capacity: 2,
    status: "available",
    customer: "",
    guests: 0,
    total: 0,
    minutes: 0,
  },
  {
    name: "Mesa 03",
    capacity: 6,
    status: "occupied",
    customer: "Aniversário Bia",
    guests: 6,
    total: 328,
    minutes: 64,
  },
  {
    name: "Mesa 04",
    capacity: 4,
    status: "reserved",
    customer: "Reserva 20h",
    guests: 4,
    total: 0,
    minutes: 0,
  },
  {
    name: "Mesa 05",
    capacity: 4,
    status: "cleaning",
    customer: "",
    guests: 0,
    total: 0,
    minutes: 0,
  },
  {
    name: "Mesa 06",
    capacity: 8,
    status: "available",
    customer: "",
    guests: 0,
    total: 0,
    minutes: 0,
  },
  {
    name: "Balcão 01",
    capacity: 2,
    status: "occupied",
    customer: "Rafael",
    guests: 1,
    total: 54,
    minutes: 12,
  },
  {
    name: "Varanda 01",
    capacity: 4,
    status: "available",
    customer: "",
    guests: 0,
    total: 0,
    minutes: 0,
  },
] as const;

const statusLabel = {
  occupied: "Ocupada",
  available: "Livre",
  reserved: "Reservada",
  cleaning: "Limpeza",
} as const;

function DemoAtendimento() {
  const open = tables.filter((table) => table.status === "occupied");
  return (
    <div className="space-y-6">
      <PageHeader
        title="Salão e balcão"
        description="Mesas, comandas e atendimento interno conectados à cozinha"
        actions={
          <Button onClick={() => toast.success("Nova comanda aberta (demo)")}>
            <Plus className="mr-2 h-4 w-4" />
            Novo atendimento
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Mesas livres"
          value={tables.filter((table) => table.status === "available").length}
        />
        <KpiCard label="Comandas abertas" value={open.length} />
        <KpiCard
          label="Pessoas no salão"
          value={open.reduce((sum, table) => sum + table.guests, 0)}
        />
        <KpiCard label="Em aberto" value={brl(open.reduce((sum, table) => sum + table.total, 0))} />
      </div>
      <Card className="p-5">
        <div className="mb-4">
          <h2 className="font-semibold">Mapa do salão</h2>
          <p className="text-sm text-muted-foreground">
            Clique para lançar itens, transferir ou fechar a conta.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tables.map((table) => (
            <button
              key={table.name}
              type="button"
              onClick={() => toast.message(`${table.name} aberta no modo demonstração`)}
              className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${table.status === "occupied" ? "border-orange-300 bg-orange-50" : table.status === "cleaning" ? "border-blue-200 bg-blue-50" : "bg-white"}`}
            >
              <div className="flex items-start justify-between">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-zinc-950 text-white">
                  <Armchair className="h-4 w-4" />
                </span>
                <Badge variant="outline">{statusLabel[table.status]}</Badge>
              </div>
              <div className="mt-3 font-bold">{table.name}</div>
              <div className="text-xs text-muted-foreground">Até {table.capacity} pessoas</div>
              {table.status === "occupied" && (
                <div className="mt-3 space-y-1 border-t pt-3 text-xs">
                  <div className="flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {table.customer} · {table.guests}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-muted-foreground">
                      <Clock3 className="h-3 w-3" />
                      {table.minutes} min
                    </span>
                    <strong className="text-orange-700">{brl(table.total)}</strong>
                  </div>
                </div>
              )}
            </button>
          ))}
        </div>
      </Card>
      <Card className="p-5">
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <ReceiptText className="h-4 w-4" />
          Detalhes que evitam erro
        </h2>
        <div className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {[
            "Atendente e número de pessoas",
            "Itens enviados à mesma cozinha",
            "Pagamento recebido no fechamento",
            "Mesa vai para limpeza antes de liberar",
          ].map((item) => (
            <div key={item} className="rounded-xl bg-muted/50 p-3">
              ✓ {item}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
