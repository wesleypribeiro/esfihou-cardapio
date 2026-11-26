import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgePercent,
  Boxes,
  Building2,
  Calculator,
  CircleDollarSign,
  PackageOpen,
  Plus,
  Users,
  WalletCards,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { brl } from "@/lib/format";
import { demoCustomers, demoFinancial, demoItems } from "@/lib/demoData";

export const Route = createFileRoute("/demo/gestao")({ component: ManagementDemo });

const stock = demoItems.slice(0, 10).map((item, index) => ({
  ...item,
  sku: `FC-${String(index + 1).padStart(3, "0")}`,
  cost: Math.round(item.price * (0.28 + (index % 3) * 0.05) * 100) / 100,
  quantity: index % 4 === 0 ? 3 : 18 + index * 2,
  min: 6,
}));

const suppliers = [
  ["Frigorífico Bom Corte", "Carnes e proteínas", "(11) 98811-2200"],
  ["Hortifruti Santa Clara", "Verduras e hortaliças", "(11) 97622-3100"],
  ["Distribuidora Avenida", "Bebidas e descartáveis", "(11) 96533-4400"],
];

function ManagementDemo() {
  const [cashOpen, setCashOpen] = useState(true);
  const [search, setSearch] = useState("");
  const revenue = demoFinancial
    .filter((entry) => entry.type === "entrada")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const expense = demoFinancial
    .filter((entry) => entry.type === "saida")
    .reduce((sum, entry) => sum + entry.amount, 0);
  const filteredStock = stock.filter((item) =>
    `${item.name} ${item.sku}`.toLowerCase().includes(search.toLowerCase()),
  );
  const inventoryValue = useMemo(
    () => stock.reduce((sum, item) => sum + item.cost * item.quantity, 0),
    [],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestão do negócio"
        description="Financeiro, caixa, estoque, clientes, fornecedores e ofertas em um só lugar"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/demo/vendas">
                <TrendingUp className="mr-1 h-4 w-4" />
                Analisar vendas
              </Link>
            </Button>
            <Button onClick={() => toast.success("Cadastro aberto na versão do restaurante.")}>
              <Plus className="mr-1 h-4 w-4" />
              Novo cadastro
            </Button>
          </div>
        }
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        <KpiCard
          label="Resultado 30 dias"
          value={brl(revenue - expense)}
          hint="Receitas menos despesas"
        />
        <KpiCard label="Contas pendentes" value={brl(8420)} hint="3 vencem esta semana" />
        <KpiCard label="Valor em estoque" value={brl(inventoryValue)} />
        <KpiCard label="Clientes ativos" value={demoCustomers.length} />
        <KpiCard label="Ofertas ativas" value={7} hint="3 combos + 4 descontos" />
      </div>

      <Tabs defaultValue="finance">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="finance">
            <CircleDollarSign className="mr-1 h-4 w-4" />
            Financeiro
          </TabsTrigger>
          <TabsTrigger value="cash">
            <WalletCards className="mr-1 h-4 w-4" />
            Caixa
          </TabsTrigger>
          <TabsTrigger value="stock">
            <Boxes className="mr-1 h-4 w-4" />
            Estoque
          </TabsTrigger>
          <TabsTrigger value="crm">
            <Users className="mr-1 h-4 w-4" />
            Clientes
          </TabsTrigger>
          <TabsTrigger value="offers">
            <BadgePercent className="mr-1 h-4 w-4" />
            Ofertas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="finance" className="mt-5 grid gap-5 xl:grid-cols-[1.3fr_1fr]">
          <Card className="overflow-hidden p-0">
            <div className="flex items-center justify-between border-b p-4">
              <div>
                <h3 className="font-semibold">Contas a pagar e receber</h3>
                <p className="text-xs text-muted-foreground">
                  Vencimentos e baixas ficam separados do caixa.
                </p>
              </div>
              <Button size="sm" onClick={() => toast.success("Lançamento demonstrativo criado.")}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                Lançar
              </Button>
            </div>
            <div className="divide-y">
              {[
                ["Fornecedor de carnes", "Hoje", -3280, "Vencido"],
                ["Venda corporativa", "25/10", 1840, "A receber"],
                ["Energia elétrica", "28/10", -1260, "Pendente"],
                ["Aluguel", "05/11", -4200, "Agendado"],
              ].map(([name, due, amount, status]) => (
                <div key={String(name)} className="flex items-center gap-3 p-4">
                  <span
                    className={`grid h-9 w-9 place-items-center rounded-full ${Number(amount) > 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}
                  >
                    <CircleDollarSign className="h-4 w-4" />
                  </span>
                  <div className="flex-1">
                    <div className="font-medium">{name}</div>
                    <div className="text-xs text-muted-foreground">Vencimento {due}</div>
                  </div>
                  <Badge variant={status === "Vencido" ? "destructive" : "secondary"}>
                    {status}
                  </Badge>
                  <strong>
                    {Number(amount) > 0 ? "+" : "−"} {brl(Math.abs(Number(amount)))}
                  </strong>
                </div>
              ))}
            </div>
          </Card>
          <Card className="p-5">
            <h3 className="font-semibold">Saúde financeira</h3>
            <div className="mt-5 space-y-5">
              {[
                ["Custo de insumos", 31, "Meta até 35%"],
                ["Pessoal", 24, "Meta até 28%"],
                ["Margem operacional", 22, "Acima da meta"],
              ].map(([label, value, hint]) => (
                <div key={String(label)}>
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span>{label}</span>
                    <strong>{value}%</strong>
                  </div>
                  <Progress value={Number(value)} />
                  <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
                </div>
              ))}
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="cash" className="mt-5 space-y-5">
          <Card className="border-0 bg-gradient-to-br from-zinc-950 to-zinc-800 p-6 text-white">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <Badge className={cashOpen ? "bg-emerald-500" : "bg-white/15"}>
                  {cashOpen ? "CAIXA ABERTO" : "CAIXA FECHADO"}
                </Badge>
                <h3 className="mt-3 text-2xl font-bold">
                  {cashOpen ? "Turno da noite · desde 17:45" : "Turno encerrado"}
                </h3>
                <p className="text-sm text-white/60">Fundo inicial R$ 300,00 · 14 movimentações</p>
              </div>
              <div>
                <div className="text-xs uppercase tracking-widest text-white/60">
                  Saldo esperado
                </div>
                <div className="text-4xl font-black">R$ 3.784,50</div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => toast.success("Suprimento registrado.")}>
                Registrar entrada
              </Button>
              <Button
                variant="outline"
                className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                onClick={() => toast.success("Sangria registrada.")}
              >
                Registrar sangria
              </Button>
              <Button
                className="ml-auto"
                onClick={() => {
                  setCashOpen(!cashOpen);
                  toast.success(cashOpen ? "Caixa conferido e fechado." : "Caixa aberto.");
                }}
              >
                {cashOpen ? "Conferir e fechar" : "Abrir caixa"}
              </Button>
            </div>
          </Card>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
            <KpiCard label="Dinheiro" value={brl(1284.5)} />
            <KpiCard label="Cartão" value={brl(1960)} />
            <KpiCard label="Pix" value={brl(540)} />
            <KpiCard label="Diferença prevista" value={brl(0)} />
          </div>
        </TabsContent>

        <TabsContent value="stock" className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Input
              className="max-w-sm"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar produto ou SKU"
            />
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => toast.success("Fornecedor demonstrativo cadastrado.")}
              >
                <Building2 className="mr-1 h-4 w-4" />
                Fornecedor
              </Button>
              <Button onClick={() => toast.success("Entrada demonstrativa registrada.")}>
                <Plus className="mr-1 h-4 w-4" />
                Entrada
              </Button>
            </div>
          </div>
          <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
            <Card className="overflow-hidden p-0">
              <div className="divide-y">
                {filteredStock.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 p-4">
                    <span
                      className={`grid h-10 w-10 place-items-center rounded-xl ${item.quantity <= item.min ? "bg-red-50 text-red-700" : "bg-orange-50 text-orange-700"}`}
                    >
                      {item.quantity <= item.min ? (
                        <AlertTriangle className="h-5 w-5" />
                      ) : (
                        <Boxes className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{item.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {item.sku} · custo {brl(item.cost)}
                      </div>
                    </div>
                    <div className="text-right">
                      <strong>{item.quantity} un.</strong>
                      <div className="text-xs text-muted-foreground">mín. {item.min}</div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="font-semibold">Fornecedores ativos</h3>
              <div className="mt-3 space-y-3">
                {suppliers.map(([name, category, phone]) => (
                  <div key={name} className="rounded-xl border p-3">
                    <div className="font-medium">{name}</div>
                    <div className="text-xs text-muted-foreground">{category}</div>
                    <div className="mt-1 text-xs">{phone}</div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="crm" className="mt-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-5">
              <div className="text-sm text-muted-foreground">Segmento VIP</div>
              <div className="mt-1 text-3xl font-black">38</div>
              <p className="mt-2 text-sm">Clientes com alto ticket e recorrência.</p>
              <Button
                className="mt-4 w-full"
                variant="outline"
                onClick={() => toast.success("Segmento VIP selecionado.")}
              >
                Ver clientes
              </Button>
            </Card>
            <Card className="p-5">
              <div className="text-sm text-muted-foreground">Inativos 30+ dias</div>
              <div className="mt-1 text-3xl font-black">18</div>
              <p className="mt-2 text-sm">Base pronta para campanha de retorno.</p>
              <Button
                className="mt-4 w-full"
                variant="outline"
                onClick={() => toast.success("Campanha preparada.")}
              >
                Criar campanha
              </Button>
            </Card>
            <Card className="p-5">
              <div className="text-sm text-muted-foreground">Aniversariantes</div>
              <div className="mt-1 text-3xl font-black">8</div>
              <p className="mt-2 text-sm">Clientes que fazem aniversário no mês.</p>
              <Button
                className="mt-4 w-full"
                variant="outline"
                onClick={() => toast.success("Lista de aniversariantes aberta.")}
              >
                Ver lista
              </Button>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="offers" className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <Badge className="mb-2">Desconto ativo</Badge>
                <h3 className="text-xl font-bold">Terça do Smash</h3>
              </div>
              <BadgePercent className="h-8 w-8 text-emerald-600" />
            </div>
            <div className="mt-4 flex items-end gap-2">
              <span className="text-3xl font-black text-emerald-600">R$ 27,90</span>
              <span className="pb-1 text-muted-foreground line-through">R$ 36,00</span>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Preço aparece no cardápio e é usado no cálculo do pedido.
            </p>
          </Card>
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <div>
                <Badge className="mb-2" variant="secondary">
                  Combo
                </Badge>
                <h3 className="text-xl font-bold">Combo Smash Completo</h3>
              </div>
              <PackageOpen className="h-8 w-8 text-orange-600" />
            </div>
            <div className="mt-4 flex flex-wrap gap-1">
              <Badge variant="outline">Smash Burger</Badge>
              <Badge variant="outline">Batata Rústica</Badge>
              <Badge variant="outline">Refrigerante</Badge>
            </div>
            <div className="mt-4 text-3xl font-black">R$ 49,90</div>
          </Card>
          <Button
            className="lg:col-span-2"
            onClick={() => toast.success("Nova oferta criada na demonstração.")}
          >
            <Plus className="mr-1 h-4 w-4" />
            Criar nova oferta
          </Button>
        </TabsContent>
      </Tabs>
    </div>
  );
}
