/* eslint-disable @typescript-eslint/no-explicit-any -- V2.3 tables are typed after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlertTriangle,
  Boxes,
  ClipboardList,
  PackagePlus,
  Pencil,
  Plus,
  Search,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/format";
import { formatBrazilPhone } from "@/lib/input-format";

export const Route = createFileRoute("/app/estoque")({ component: InventoryPage });

type StockItem = {
  id: string;
  name: string;
  price: number;
  cost_price: number;
  sku: string | null;
  track_stock: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  available: boolean;
};

type Supplier = {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  document: string | null;
  notes: string | null;
  active: boolean;
};

const supplierEmpty = {
  name: "",
  contact_name: "",
  phone: "",
  email: "",
  document: "",
  notes: "",
};

function InventoryPage() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [editItem, setEditItem] = useState<StockItem | null>(null);
  const [itemForm, setItemForm] = useState({
    sku: "",
    cost: "",
    stock: "",
    threshold: "",
    track: false,
  });
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState(supplierEmpty);

  const { data: items = [] } = useQuery({
    queryKey: ["management-stock", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_item")
        .select(
          "id,name,price,cost_price,sku,track_stock,stock_quantity,low_stock_threshold,available",
        )
        .eq("company_id", companyId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as StockItem[];
    },
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["management-suppliers", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("supplier")
        .select("id,name,contact_name,phone,email,document,notes,active")
        .eq("company_id", companyId)
        .order("active", { ascending: false })
        .order("name");
      if (error) throw error;
      return (data ?? []) as Supplier[];
    },
  });

  const { data: movements = [] } = useQuery({
    queryKey: ["management-inventory-movements", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("inventory_movement")
        .select(
          "id,movement_type,quantity,previous_quantity,new_quantity,unit_cost,reason,created_at,menu_item(name),supplier(name)",
        )
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(80);
      if (error) throw error;
      return data ?? [];
    },
  });

  const stats = useMemo(() => {
    const tracked = items.filter((item) => item.track_stock);
    const low = tracked.filter(
      (item) => Number(item.stock_quantity) <= Number(item.low_stock_threshold),
    );
    const value = tracked.reduce(
      (sum, item) => sum + Number(item.stock_quantity) * Number(item.cost_price),
      0,
    );
    const margin = items.length
      ? items.reduce((sum, item) => {
          const price = Number(item.price);
          return sum + (price > 0 ? ((price - Number(item.cost_price)) / price) * 100 : 0);
        }, 0) / items.length
      : 0;
    return { tracked: tracked.length, low: low.length, value, margin };
  }, [items]);

  const visibleItems = items.filter((item) =>
    `${item.name} ${item.sku || ""}`.toLowerCase().includes(search.toLowerCase()),
  );

  const openItem = (item: StockItem) => {
    setEditItem(item);
    setItemForm({
      sku: item.sku || "",
      cost: String(item.cost_price ?? 0),
      stock: String(item.stock_quantity ?? 0),
      threshold: String(item.low_stock_threshold ?? 0),
      track: item.track_stock,
    });
  };

  const saveItem = useMutation({
    mutationFn: async () => {
      if (!editItem || !companyId) throw new Error("Produto não encontrado.");
      const cost = Number(itemForm.cost);
      const threshold = Number(itemForm.threshold);
      const stock = Number(itemForm.stock);
      if (
        ![cost, threshold, stock].every(Number.isFinite) ||
        cost < 0 ||
        threshold < 0 ||
        stock < 0
      ) {
        throw new Error("Revise custo, estoque e estoque mínimo.");
      }
      const { error: updateError } = await (supabase as any)
        .from("menu_item")
        .update({
          sku: itemForm.sku.trim() || null,
          cost_price: cost,
          low_stock_threshold: threshold,
          track_stock: itemForm.track,
        })
        .eq("id", editItem.id)
        .eq("company_id", companyId);
      if (updateError) throw updateError;
      if (stock !== Number(editItem.stock_quantity)) {
        const { error: adjustmentError } = await (supabase as any).rpc("adjust_inventory_v1", {
          _menu_item_id: editItem.id,
          _new_quantity: stock,
          _reason: stock > Number(editItem.stock_quantity) ? "Entrada manual" : "Ajuste manual",
          _notes: "Ajuste realizado pelo painel de estoque",
          _supplier_id: null,
          _unit_cost: cost,
        });
        if (adjustmentError) throw adjustmentError;
      }
    },
    onSuccess: () => {
      setEditItem(null);
      void queryClient.invalidateQueries({ queryKey: ["management-stock"] });
      void queryClient.invalidateQueries({ queryKey: ["management-inventory-movements"] });
      toast.success("Produto e estoque atualizados.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const createSupplier = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      if (supplierForm.name.trim().length < 2) throw new Error("Informe o nome do fornecedor.");
      const { error } = await (supabase as any).from("supplier").insert({
        company_id: companyId,
        name: supplierForm.name.trim(),
        contact_name: supplierForm.contact_name.trim() || null,
        phone: supplierForm.phone.replace(/\D/g, "") || null,
        email: supplierForm.email.trim().toLowerCase() || null,
        document: supplierForm.document.trim() || null,
        notes: supplierForm.notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setSupplierOpen(false);
      setSupplierForm(supplierEmpty);
      void queryClient.invalidateQueries({ queryKey: ["management-suppliers"] });
      toast.success("Fornecedor cadastrado.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleSupplier = async (supplier: Supplier) => {
    const { error } = await (supabase as any)
      .from("supplier")
      .update({ active: !supplier.active })
      .eq("id", supplier.id)
      .eq("company_id", companyId);
    if (error) return toast.error(error.message);
    void queryClient.invalidateQueries({ queryKey: ["management-suppliers"] });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Estoque e fornecedores"
        description="Custos, margem, níveis mínimos e histórico de movimentações"
      />

      <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Itens controlados" value={stats.tracked} />
        <KpiCard label="Estoque baixo" value={stats.low} hint="Requer atenção" />
        <KpiCard label="Valor em estoque" value={brl(stats.value)} />
        <KpiCard label="Margem média" value={`${stats.margin.toFixed(1)}%`} />
      </div>

      <Tabs defaultValue="stock">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="stock">
            <Boxes className="mr-1.5 h-4 w-4" />
            Produtos
          </TabsTrigger>
          <TabsTrigger value="suppliers">
            <Truck className="mr-1.5 h-4 w-4" />
            Fornecedores
          </TabsTrigger>
          <TabsTrigger value="history">
            <ClipboardList className="mr-1.5 h-4 w-4" />
            Movimentações
          </TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="space-y-4">
          <Card className="p-4">
            <div className="relative max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-9"
                placeholder="Buscar produto ou SKU"
              />
            </div>
          </Card>
          <div className="grid gap-3 lg:grid-cols-2">
            {visibleItems.map((item) => {
              const low =
                item.track_stock && Number(item.stock_quantity) <= Number(item.low_stock_threshold);
              const margin =
                Number(item.price) > 0
                  ? ((Number(item.price) - Number(item.cost_price)) / Number(item.price)) * 100
                  : 0;
              return (
                <Card key={item.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-orange-50 text-orange-700">
                      {low ? <AlertTriangle className="h-5 w-5" /> : <Boxes className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{item.name}</span>
                        {item.sku && <Badge variant="outline">SKU {item.sku}</Badge>}
                        {low && <Badge variant="destructive">Estoque baixo</Badge>}
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
                        <div>
                          <span className="block text-xs text-muted-foreground">Saldo</span>
                          <strong>{item.track_stock ? Number(item.stock_quantity) : "—"}</strong>
                        </div>
                        <div>
                          <span className="block text-xs text-muted-foreground">Custo</span>
                          <strong>{brl(Number(item.cost_price))}</strong>
                        </div>
                        <div>
                          <span className="block text-xs text-muted-foreground">Margem</span>
                          <strong>{margin.toFixed(1)}%</strong>
                        </div>
                      </div>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => openItem(item)}>
                      <Pencil className="mr-1 h-3.5 w-3.5" />
                      Gerir
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="suppliers" className="space-y-4">
          <div className="flex justify-end">
            <Button onClick={() => setSupplierOpen(true)}>
              <Plus className="mr-1 h-4 w-4" />
              Novo fornecedor
            </Button>
          </div>
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-3">Fornecedor</th>
                    <th className="p-3">Contato</th>
                    <th className="p-3">Documento</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Ativo</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((supplier) => (
                    <tr key={supplier.id} className="border-t">
                      <td className="p-3">
                        <div className="font-medium">{supplier.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {supplier.contact_name || "Sem responsável informado"}
                        </div>
                      </td>
                      <td className="p-3">
                        <div>{supplier.phone ? formatBrazilPhone(supplier.phone) : "—"}</div>
                        <div className="text-xs text-muted-foreground">{supplier.email || "—"}</div>
                      </td>
                      <td className="p-3">{supplier.document || "—"}</td>
                      <td className="p-3">
                        <Badge variant={supplier.active ? "default" : "secondary"}>
                          {supplier.active ? "Ativo" : "Inativo"}
                        </Badge>
                      </td>
                      <td className="p-3 text-right">
                        <Switch
                          checked={supplier.active}
                          onCheckedChange={() => void toggleSupplier(supplier)}
                        />
                      </td>
                    </tr>
                  ))}
                  {!suppliers.length && (
                    <tr>
                      <td colSpan={5} className="p-10 text-center text-muted-foreground">
                        Cadastre fornecedores para relacionar compras, custos e reposições.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        <TabsContent value="history">
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th className="p-3">Data</th>
                    <th className="p-3">Produto</th>
                    <th className="p-3">Motivo</th>
                    <th className="p-3">Fornecedor</th>
                    <th className="p-3 text-right">Variação</th>
                    <th className="p-3 text-right">Novo saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((movement: any) => (
                    <tr key={movement.id} className="border-t">
                      <td className="p-3 text-muted-foreground">
                        {format(new Date(movement.created_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                      </td>
                      <td className="p-3 font-medium">
                        {movement.menu_item?.name || "Produto removido"}
                      </td>
                      <td className="p-3">{movement.reason}</td>
                      <td className="p-3">{movement.supplier?.name || "—"}</td>
                      <td
                        className={`p-3 text-right font-semibold ${Number(movement.quantity) > 0 ? "text-emerald-600" : "text-red-600"}`}
                      >
                        {Number(movement.quantity) > 0 ? "+" : ""}
                        {Number(movement.quantity)}
                      </td>
                      <td className="p-3 text-right">{Number(movement.new_quantity)}</td>
                    </tr>
                  ))}
                  {!movements.length && (
                    <tr>
                      <td colSpan={6} className="p-10 text-center text-muted-foreground">
                        Os ajustes de estoque aparecerão aqui.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!editItem} onOpenChange={(open) => !open && setEditItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Gerir {editItem?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>SKU / código interno</Label>
                <Input
                  value={itemForm.sku}
                  onChange={(event) => setItemForm({ ...itemForm, sku: event.target.value })}
                  placeholder="BURGER-001"
                />
              </div>
              <div>
                <Label>Custo unitário</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemForm.cost}
                  onChange={(event) => setItemForm({ ...itemForm, cost: event.target.value })}
                />
              </div>
              <div>
                <Label>Quantidade atual</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemForm.stock}
                  onChange={(event) => setItemForm({ ...itemForm, stock: event.target.value })}
                />
              </div>
              <div>
                <Label>Alerta abaixo de</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={itemForm.threshold}
                  onChange={(event) => setItemForm({ ...itemForm, threshold: event.target.value })}
                />
              </div>
            </div>
            <label className="flex items-center justify-between rounded-xl border p-3 text-sm">
              <span>
                <strong>Controlar estoque</strong>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Mostra saldo, custo e alertas deste produto.
                </span>
              </span>
              <Switch
                checked={itemForm.track}
                onCheckedChange={(value) => setItemForm({ ...itemForm, track: value })}
              />
            </label>
          </div>
          <DialogFooter>
            <Button onClick={() => saveItem.mutate()} disabled={saveItem.isPending}>
              <PackagePlus className="mr-1 h-4 w-4" />
              Salvar e registrar ajuste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={supplierOpen} onOpenChange={setSupplierOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo fornecedor</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label>Empresa / nome</Label>
              <Input
                value={supplierForm.name}
                onChange={(event) => setSupplierForm({ ...supplierForm, name: event.target.value })}
              />
            </div>
            <div>
              <Label>Responsável</Label>
              <Input
                value={supplierForm.contact_name}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, contact_name: event.target.value })
                }
              />
            </div>
            <div>
              <Label>Telefone</Label>
              <Input
                type="tel"
                inputMode="tel"
                value={supplierForm.phone}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, phone: formatBrazilPhone(event.target.value) })
                }
              />
            </div>
            <div>
              <Label>E-mail</Label>
              <Input
                type="email"
                value={supplierForm.email}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, email: event.target.value })
                }
              />
            </div>
            <div>
              <Label>CNPJ / CPF</Label>
              <Input
                value={supplierForm.document}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, document: event.target.value })
                }
              />
            </div>
            <div className="col-span-2">
              <Label>Observações</Label>
              <Textarea
                value={supplierForm.notes}
                onChange={(event) =>
                  setSupplierForm({ ...supplierForm, notes: event.target.value })
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => createSupplier.mutate()} disabled={createSupplier.isPending}>
              Cadastrar fornecedor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
