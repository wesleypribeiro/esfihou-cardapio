/* eslint-disable @typescript-eslint/no-explicit-any -- V2.3 fields are typed after cloud migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  Archive,
  BadgePercent,
  PackageOpen,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader, KpiCard } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { brl } from "@/lib/format";
import { MenuImage } from "@/components/MenuImage";
import { prepareMenuImage } from "@/lib/menu-image-upload";

export const Route = createFileRoute("/app/ofertas")({ component: OffersPage });

type Item = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  original_price: number | null;
  promotion_label: string | null;
  category_id: string | null;
  is_combo: boolean;
  combo_components: Array<{ id: string; name: string }>;
  available: boolean;
  image_url: string | null;
  publication_status: "draft" | "published" | "archived";
};

type Category = { id: string; name: string; active: boolean };

function OffersPage() {
  const { companyId } = useAuth();
  const queryClient = useQueryClient();
  const [discount, setDiscount] = useState({ itemId: "", percent: "10", label: "Oferta da casa" });
  const [combo, setCombo] = useState({
    id: "",
    name: "",
    description: "",
    price: "",
    categoryId: "",
    itemIds: [] as string[],
    imageUrl: "",
    publicationStatus: "published" as Item["publication_status"],
  });
  const [uploadingComboImage, setUploadingComboImage] = useState(false);

  const { data: items = [] } = useQuery({
    queryKey: ["offer-items", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_item")
        .select(
          "id,name,description,price,original_price,promotion_label,category_id,is_combo,combo_components,available,image_url,publication_status",
        )
        .eq("company_id", companyId)
        .order("name");
      if (error) throw error;
      return (data ?? []) as Item[];
    },
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["offer-categories", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menu_category")
        .select("id,name,active")
        .eq("company_id", companyId!)
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as Category[];
    },
  });

  const regularItems = items.filter((item) => !item.is_combo);
  const promos = items.filter((item) => item.original_price != null);
  const combos = items.filter((item) => item.is_combo);
  const discountPreview = useMemo(() => {
    const item = items.find((entry) => entry.id === discount.itemId);
    const percent = Number(discount.percent);
    const base = Number(item?.original_price ?? item?.price ?? 0);
    return item && Number.isFinite(percent)
      ? Math.max(0, Math.round(base * (1 - percent / 100) * 100) / 100)
      : 0;
  }, [discount, items]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["offer-items"] });

  const applyDiscount = useMutation({
    mutationFn: async () => {
      const item = items.find((entry) => entry.id === discount.itemId);
      const percent = Number(discount.percent);
      if (!item) throw new Error("Escolha um produto.");
      if (!Number.isFinite(percent) || percent <= 0 || percent >= 100)
        throw new Error("Use um desconto entre 1% e 99%.");
      const base = Number(item.original_price ?? item.price);
      const newPrice = Math.round(base * (1 - percent / 100) * 100) / 100;
      const { error } = await (supabase as any)
        .from("menu_item")
        .update({
          original_price: base,
          price: newPrice,
          promotion_label: discount.label.trim() || "Oferta",
        })
        .eq("id", item.id)
        .eq("company_id", companyId);
      if (error) throw error;
    },
    onSuccess: () => {
      setDiscount({ itemId: "", percent: "10", label: "Oferta da casa" });
      refresh();
      toast.success("Desconto ativado no cardápio e no pedido.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const removeDiscount = async (item: Item) => {
    if (item.original_price == null) return;
    const { error } = await (supabase as any)
      .from("menu_item")
      .update({ price: item.original_price, original_price: null, promotion_label: null })
      .eq("id", item.id)
      .eq("company_id", companyId);
    if (error) return toast.error(error.message);
    refresh();
    toast.success("Preço normal restaurado.");
  };

  const createCombo = useMutation({
    mutationFn: async () => {
      const price = Number(combo.price);
      if (combo.name.trim().length < 2) throw new Error("Informe o nome do combo.");
      if (!Number.isFinite(price) || price <= 0) throw new Error("Informe o preço do combo.");
      if (combo.itemIds.length < 2) throw new Error("Escolha pelo menos dois itens para o combo.");
      const components = combo.itemIds.map((id) => {
        const item = regularItems.find((entry) => entry.id === id)!;
        return { id: item.id, name: item.name };
      });
      const payload = {
        company_id: companyId,
        name: combo.name.trim(),
        description: combo.description.trim() || components.map((item) => item.name).join(" + "),
        price,
        category_id: combo.categoryId || null,
        is_combo: true,
        combo_components: components,
        featured: true,
        available: combo.publicationStatus === "published",
        publication_status: combo.publicationStatus,
        image_url: combo.imageUrl || null,
      };
      const query = combo.id
        ? (supabase as any)
            .from("menu_item")
            .update(payload)
            .eq("id", combo.id)
            .eq("company_id", companyId)
        : (supabase as any).from("menu_item").insert(payload);
      const { error } = await query;
      if (error) throw error;
    },
    onSuccess: () => {
      setCombo({
        id: "",
        name: "",
        description: "",
        price: "",
        categoryId: "",
        itemIds: [],
        imageUrl: "",
        publicationStatus: "published",
      });
      refresh();
      toast.success(combo.id ? "Combo atualizado." : "Combo criado.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const uploadComboImage = async (file: File) => {
    if (!companyId) return;
    setUploadingComboImage(true);
    try {
      const optimized = await prepareMenuImage(file);
      const path = `${companyId}/menu/${crypto.randomUUID()}-${optimized.name}`;
      const { error } = await supabase.storage
        .from("tenant-assets")
        .upload(path, optimized, { upsert: true, contentType: "image/webp" });
      if (error) throw error;
      const { data } = supabase.storage.from("tenant-assets").getPublicUrl(path);
      setCombo((current) => ({ ...current, imageUrl: data.publicUrl }));
      toast.success("Foto do combo preparada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar a foto.");
    } finally {
      setUploadingComboImage(false);
    }
  };

  const editCombo = (item: Item) => {
    setCombo({
      id: item.id,
      name: item.name,
      description: item.description || "",
      price: String(item.price),
      categoryId: item.category_id || "",
      itemIds: (item.combo_components || []).map((component) => component.id),
      imageUrl: item.image_url || "",
      publicationStatus: item.publication_status || "published",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const archiveCombo = async (item: Item) => {
    if (!window.confirm(`Arquivar o combo “${item.name}”?`)) return;
    const { error } = await (supabase as any)
      .from("menu_item")
      .update({ publication_status: "archived", available: false })
      .eq("id", item.id)
      .eq("company_id", companyId);
    if (error) return toast.error(error.message);
    refresh();
    toast.success("Combo arquivado.");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Combos e descontos"
        description="Crie ofertas que entram no cardápio e são cobradas pelo preço correto"
      />
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Descontos ativos" value={promos.length} />
        <KpiCard label="Combos publicados" value={combos.length} />
        <KpiCard label="Produtos elegíveis" value={regularItems.length} />
        <KpiCard
          label="Ofertas disponíveis"
          value={
            promos.filter((item) => item.available).length +
            combos.filter((item) => item.available).length
          }
        />
      </div>

      <Tabs defaultValue="discounts">
        <TabsList>
          <TabsTrigger value="discounts">
            <BadgePercent className="mr-1 h-4 w-4" />
            Descontos
          </TabsTrigger>
          <TabsTrigger value="combos">
            <PackageOpen className="mr-1 h-4 w-4" />
            Combos
          </TabsTrigger>
        </TabsList>
        <TabsContent value="discounts" className="mt-5 grid gap-6 xl:grid-cols-[380px_1fr]">
          <Card className="h-fit p-5">
            <h3 className="flex items-center gap-2 font-semibold">
              <Sparkles className="h-4 w-4" />
              Ativar desconto
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <Label>Produto</Label>
                <Select
                  value={discount.itemId}
                  onValueChange={(value) => setDiscount({ ...discount, itemId: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {regularItems.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name} · {brl(Number(item.original_price ?? item.price))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-[110px_1fr] gap-3">
                <div>
                  <Label>Desconto</Label>
                  <div className="relative">
                    <Input
                      type="number"
                      min="1"
                      max="99"
                      value={discount.percent}
                      onChange={(event) =>
                        setDiscount({ ...discount, percent: event.target.value })
                      }
                    />
                    <span className="absolute right-3 top-2 text-sm text-muted-foreground">%</span>
                  </div>
                </div>
                <div>
                  <Label>Selo da oferta</Label>
                  <Input
                    value={discount.label}
                    onChange={(event) => setDiscount({ ...discount, label: event.target.value })}
                    maxLength={80}
                  />
                </div>
              </div>
              {discount.itemId && (
                <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                  Novo preço: <strong className="float-right">{brl(discountPreview)}</strong>
                </div>
              )}
              <Button
                className="w-full"
                onClick={() => applyDiscount.mutate()}
                disabled={applyDiscount.isPending}
              >
                Ativar desconto
              </Button>
            </div>
          </Card>
          <div className="space-y-3">
            {promos.map((item) => (
              <Card key={item.id} className="flex flex-wrap items-center gap-4 p-4">
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                  <BadgePercent className="h-5 w-5" />
                </span>
                <div className="min-w-[180px] flex-1">
                  <div className="font-semibold">{item.name}</div>
                  <div className="text-sm text-muted-foreground">
                    <span className="line-through">{brl(Number(item.original_price))}</span>{" "}
                    <strong className="ml-2 text-emerald-700">{brl(Number(item.price))}</strong> ·{" "}
                    {item.promotion_label}
                  </div>
                </div>
                <Button variant="outline" size="sm" onClick={() => void removeDiscount(item)}>
                  <RotateCcw className="mr-1 h-3.5 w-3.5" />
                  Restaurar preço
                </Button>
              </Card>
            ))}
            {!promos.length && (
              <Card className="p-10 text-center text-sm text-muted-foreground">
                Nenhum desconto ativo.
              </Card>
            )}
          </div>
        </TabsContent>

        <TabsContent value="combos" className="mt-5 grid gap-6 xl:grid-cols-[420px_1fr]">
          <Card className="h-fit p-5">
            <h3 className="flex items-center gap-2 font-semibold">
              <Plus className="h-4 w-4" />
              {combo.id ? "Editar combo" : "Novo combo"}
            </h3>
            <div className="mt-4 space-y-3">
              <div>
                <Label>Nome</Label>
                <Input
                  value={combo.name}
                  onChange={(event) => setCombo({ ...combo, name: event.target.value })}
                  placeholder="Combo Smash Completo"
                />
              </div>
              <div>
                <Label>Descrição</Label>
                <Textarea
                  value={combo.description}
                  onChange={(event) => setCombo({ ...combo, description: event.target.value })}
                  placeholder="Se deixar vazio, montamos com os itens selecionados."
                />
              </div>
              <div>
                <Label>Foto do combo</Label>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  {combo.imageUrl && (
                    <MenuImage
                      src={combo.imageUrl}
                      alt={combo.name || "Combo"}
                      className="h-20 w-24 rounded-xl"
                      compact
                    />
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                    <Upload className="h-4 w-4" />
                    {uploadingComboImage ? "Preparando…" : "Enviar foto"}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void uploadComboImage(file);
                      }}
                    />
                  </label>
                  {combo.imageUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setCombo({ ...combo, imageUrl: "" })}
                    >
                      <X className="mr-1 h-4 w-4" /> Remover
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Preço final</Label>
                  <Input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={combo.price}
                    onChange={(event) => setCombo({ ...combo, price: event.target.value })}
                  />
                </div>
                <div>
                  <Label>Categoria</Label>
                  <Select
                    value={combo.categoryId}
                    onValueChange={(value) => setCombo({ ...combo, categoryId: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Opcional" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories
                        .filter((category) => category.active)
                        .map((category) => (
                          <SelectItem key={category.id} value={category.id}>
                            {category.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label>Itens incluídos</Label>
                <div className="mt-1 max-h-52 space-y-1 overflow-y-auto rounded-xl border p-2">
                  {regularItems.map((item) => {
                    const checked = combo.itemIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg p-2 text-sm hover:bg-muted"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) =>
                            setCombo({
                              ...combo,
                              itemIds: value
                                ? [...combo.itemIds, item.id]
                                : combo.itemIds.filter((id) => id !== item.id),
                            })
                          }
                        />
                        <span className="flex-1">{item.name}</span>
                        <span className="text-muted-foreground">{brl(Number(item.price))}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div>
                <Label>Publicação</Label>
                <Select
                  value={combo.publicationStatus}
                  onValueChange={(value) =>
                    setCombo({
                      ...combo,
                      publicationStatus: value as Item["publication_status"],
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="draft">Salvar como rascunho</SelectItem>
                    <SelectItem value="published">Publicar agora</SelectItem>
                    <SelectItem value="archived">Arquivar</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                className="w-full"
                onClick={() => createCombo.mutate()}
                disabled={createCombo.isPending}
              >
                {combo.id ? "Salvar alterações" : "Criar combo"}
              </Button>
              {combo.id && (
                <Button
                  variant="ghost"
                  onClick={() =>
                    setCombo({
                      id: "",
                      name: "",
                      description: "",
                      price: "",
                      categoryId: "",
                      itemIds: [],
                      imageUrl: "",
                      publicationStatus: "published",
                    })
                  }
                >
                  Cancelar edição
                </Button>
              )}
            </div>
          </Card>
          <div className="grid content-start gap-3 md:grid-cols-2">
            {combos.map((item) => (
              <Card key={item.id} className="overflow-hidden p-0">
                <MenuImage src={item.image_url} alt={item.name} className="h-32 w-full" />
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="mb-2 flex flex-wrap gap-1">
                        <Badge>Combo</Badge>
                        {item.publication_status !== "published" && (
                          <Badge variant="outline">
                            {item.publication_status === "draft" ? "Rascunho" : "Arquivado"}
                          </Badge>
                        )}
                      </div>
                      <h3 className="font-semibold">{item.name}</h3>
                    </div>
                    <div className="text-right">
                      <strong className="block text-primary">{brl(Number(item.price))}</strong>
                      <div className="mt-1 flex gap-1">
                        <Button size="icon" variant="ghost" onClick={() => editCombo(item)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {item.publication_status !== "archived" && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => void archiveCombo(item)}
                          >
                            <Archive className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{item.description}</p>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {(item.combo_components || []).map((part) => (
                      <Badge key={part.id} variant="secondary">
                        {part.name}
                      </Badge>
                    ))}
                  </div>
                </div>
              </Card>
            ))}
            {!combos.length && (
              <Card className="p-10 text-center text-sm text-muted-foreground md:col-span-2">
                Nenhum combo criado.
              </Card>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
