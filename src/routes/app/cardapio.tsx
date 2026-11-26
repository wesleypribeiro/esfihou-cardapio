import { caminho } from "@/lib/base-path";
/* eslint-disable @typescript-eslint/no-explicit-any -- Growth fields are added by the isolated migration. */
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { DragDropContext, Droppable, Draggable, type DropResult } from "@hello-pangea/dnd";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import {
  Archive,
  Copy,
  ExternalLink,
  Plus,
  Trash2,
  GripVertical,
  Upload,
  Pencil,
  X,
} from "lucide-react";
import { brl } from "@/lib/format";
import { DIETARY_TAGS, dietaryTagLabel, normalizeDietaryTags } from "@/lib/menu-tags";
import { toast } from "sonner";
import { MenuImage } from "@/components/MenuImage";
import { MenuOptionGroupManager } from "@/components/MenuOptionGroupManager";
import type { MenuOptionGroup, MenuOptionValue } from "@/lib/menu-options";
import { prepareMenuImage } from "@/lib/menu-image-upload";

export const Route = createFileRoute("/app/cardapio")({ component: Cardapio });

type Cat = {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
  image_url: string | null;
};
type Item = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  category_id: string | null;
  image_url: string | null;
  available: boolean;
  featured: boolean;
  prep_time_minutes: number;
  dietary_tags: string[];
  original_price: number | null;
  promotion_label: string | null;
  is_combo: boolean;
  combo_components: Array<{ id: string; name: string }>;
  cost_price: number;
  publication_status: "draft" | "published" | "archived";
  sort_order: number;
};
type Extra = { id: string; menu_item_id: string; name: string; price: number; max_qty: number };
type OptionAssignment = { menu_item_id: string; option_group_id: string; sort_order: number };

function Cardapio() {
  const { companyId, membership } = useAuth();
  const qc = useQueryClient();

  const { data: cats = [] } = useQuery<Cat[]>({
    queryKey: ["menu_category", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data } = await supabase
        .from("menu_category")
        .select("*")
        .eq("company_id", companyId!)
        .order("sort_order");
      return (data ?? []) as Cat[];
    },
  });
  const { data: items = [] } = useQuery<Item[]>({
    queryKey: ["menu_item", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data } = await supabase
        .from("menu_item")
        .select("*")
        .eq("company_id", companyId!)
        .order("name");
      return (data ?? []) as unknown as Item[];
    },
  });
  const { data: extras = [] } = useQuery<Extra[]>({
    queryKey: ["menu_item_extra", companyId],
    enabled: !!companyId && items.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("menu_item_extra")
        .select("*")
        .in(
          "menu_item_id",
          items.map((item) => item.id),
        );
      return (data ?? []) as Extra[];
    },
  });
  const { data: rawOptionGroups = [] } = useQuery({
    queryKey: ["menu-option-groups", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_option_group")
        .select(
          "id,name,description,min_choices,max_choices,sort_order,active,group_kind,pricing_strategy",
        )
        .eq("company_id", companyId)
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: optionValues = [] } = useQuery({
    queryKey: ["menu-option-values", companyId],
    enabled: !!companyId && rawOptionGroups.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("menu_option_value")
        .select("id,group_id,name,price_delta,cost_delta,max_qty,sku,sort_order,available")
        .in(
          "group_id",
          rawOptionGroups.map((group: { id: string }) => group.id),
        )
        .order("sort_order")
        .order("name");
      if (error) throw error;
      return (data ?? []) as MenuOptionValue[];
    },
  });
  const { data: assignments = [] } = useQuery<OptionAssignment[]>({
    queryKey: ["menu-item-option-groups", companyId],
    enabled: !!companyId && items.length > 0,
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
      return (data ?? []) as OptionAssignment[];
    },
  });
  const optionGroups = useMemo<MenuOptionGroup[]>(
    () =>
      rawOptionGroups.map((group: Omit<MenuOptionGroup, "values">) => ({
        ...group,
        values: optionValues.filter((value) => value.group_id === group.id),
      })),
    [rawOptionGroups, optionValues],
  );
  const assignmentCount = useMemo(
    () =>
      assignments.reduce<Record<string, number>>((count, assignment) => {
        count[assignment.option_group_id] = (count[assignment.option_group_id] ?? 0) + 1;
        return count;
      }, {}),
    [assignments],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cardápio"
        description={`${cats.length} categorias · ${items.length} itens · ${extras.length} extras`}
        actions={
          membership?.company?.slug ? (
            <Button asChild variant="outline">
              <a href={caminho(`/pedir/${membership.company.slug}`)} target="_blank" rel="noreferrer">
                <ExternalLink className="mr-2 h-4 w-4" /> Ver cardápio publicado
              </a>
            </Button>
          ) : null
        }
      />
      <Tabs defaultValue="itens">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="itens">Itens</TabsTrigger>
          <TabsTrigger value="categorias">Categorias</TabsTrigger>
          <TabsTrigger value="personalizacoes">Grupos e variações</TabsTrigger>
          <TabsTrigger value="extras">Adicionais simples</TabsTrigger>
        </TabsList>
        <TabsContent value="itens">
          <ItemsTab
            cats={cats}
            items={items}
            companyId={companyId}
            optionGroups={optionGroups}
            assignments={assignments}
          />
        </TabsContent>
        <TabsContent value="categorias">
          <CategoriesTab cats={cats} companyId={companyId} qc={qc} />
        </TabsContent>
        <TabsContent value="extras">
          <ExtrasTab items={items} extras={extras} companyId={companyId} />
        </TabsContent>
        <TabsContent value="personalizacoes">
          <MenuOptionGroupManager groups={optionGroups} assignmentCount={assignmentCount} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function CategoriesTab({
  cats,
  companyId,
  qc,
}: {
  cats: Cat[];
  companyId: string | null;
  qc: ReturnType<typeof useQueryClient>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Cat | null>(null);

  const add = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      const normalizedName = name.trim();
      if (normalizedName.length < 2 || normalizedName.length > 80) {
        throw new Error("Informe uma categoria entre 2 e 80 caracteres.");
      }
      const sort = (cats[cats.length - 1]?.sort_order ?? 0) + 1;
      const { error } = await supabase
        .from("menu_category")
        .insert({ name: normalizedName, company_id: companyId, sort_order: sort });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["menu_category"] });
      toast.success("Categoria criada");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { error } = await supabase
        .from("menu_category")
        .update({ active })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_category"] }),
    onError: (error: Error) => toast.error(error.message),
  });
  const rename = useMutation({
    mutationFn: async () => {
      if (!editing || !companyId) throw new Error("Categoria não encontrada.");
      const normalizedName = name.trim();
      if (normalizedName.length < 2 || normalizedName.length > 80)
        throw new Error("Informe uma categoria entre 2 e 80 caracteres.");
      const { error } = await supabase
        .from("menu_category")
        .update({ name: normalizedName })
        .eq("id", editing.id)
        .eq("company_id", companyId);
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setEditing(null);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["menu_category"] });
      toast.success("Categoria atualizada");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const del = useMutation({
    mutationFn: async (id: string) => {
      const category = cats.find((entry) => entry.id === id);
      if (
        !window.confirm(
          `Excluir a categoria “${category?.name ?? "selecionada"}”? Os produtos ficarão sem categoria.`,
        )
      )
        return;
      const { error } = await supabase
        .from("menu_category")
        .delete()
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_category"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const onDragEnd = async (r: DropResult) => {
    if (!r.destination || r.destination.index === r.source.index) return;
    const reordered = Array.from(cats);
    const [moved] = reordered.splice(r.source.index, 1);
    reordered.splice(r.destination.index, 0, moved);
    qc.setQueryData(
      ["menu_category", companyId],
      reordered.map((c, i) => ({ ...c, sort_order: i + 1 })),
    );
    const results = await Promise.all(
      reordered.map((c, i) =>
        supabase
          .from("menu_category")
          .update({ sort_order: i + 1 })
          .eq("id", c.id)
          .eq("company_id", companyId!),
      ),
    );
    await qc.invalidateQueries({ queryKey: ["menu_category"] });
    const failed = results.find((result) => result.error)?.error;
    if (failed) {
      toast.error(`Não foi possível salvar toda a ordem: ${failed.message}`);
      return;
    }
    toast.success("Ordem salva");
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button
              onClick={() => {
                setEditing(null);
                setName("");
              }}
            >
              <Plus className="h-4 w-4 mr-1" />
              Nova categoria
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing ? "Editar categoria" : "Nova categoria"}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Label>Nome</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <DialogFooter>
              <Button
                onClick={() => (editing ? rename.mutate() : add.mutate())}
                disabled={!name || add.isPending || rename.isPending}
              >
                {add.isPending || rename.isPending ? "Salvando…" : "Salvar"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <Card className="p-0 overflow-hidden">
        <DragDropContext onDragEnd={onDragEnd}>
          <Droppable droppableId="cats">
            {(prov) => (
              <div ref={prov.innerRef} {...prov.droppableProps}>
                {cats.map((c, i) => (
                  <Draggable key={c.id} draggableId={c.id} index={i}>
                    {(p) => (
                      <div
                        ref={p.innerRef}
                        {...p.draggableProps}
                        className="flex items-center gap-3 border-b px-4 py-3 bg-card"
                      >
                        <button {...p.dragHandleProps} className="text-muted-foreground">
                          <GripVertical className="h-4 w-4" />
                        </button>
                        <div className="flex-1 font-medium">{c.name}</div>
                        <Badge variant="outline">#{c.sort_order}</Badge>
                        <Switch
                          checked={c.active}
                          onCheckedChange={(v) => toggle.mutate({ id: c.id, active: v })}
                        />
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => {
                            setEditing(c);
                            setName(c.name);
                            setOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button size="icon" variant="ghost" onClick={() => del.mutate(c.id)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </Draggable>
                ))}
                {prov.placeholder}
                {cats.length === 0 && (
                  <p className="p-6 text-sm text-muted-foreground">
                    Nenhuma categoria. Crie a primeira.
                  </p>
                )}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      </Card>
    </div>
  );
}

function ItemsTab({
  cats,
  items,
  companyId,
  optionGroups,
  assignments,
}: {
  cats: Cat[];
  items: Item[];
  companyId: string | null;
  optionGroups: MenuOptionGroup[];
  assignments: OptionAssignment[];
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const empty = {
    id: "",
    name: "",
    description: "",
    price: "",
    category_id: "",
    image_url: "",
    available: true,
    featured: false,
    prep_time_minutes: 15,
    dietary_tags: [] as string[],
    cost_price: "",
    publication_status: "published" as Item["publication_status"],
    option_group_ids: [] as string[],
  };
  const [form, setForm] = useState<typeof empty>(empty);
  const [uploading, setUploading] = useState(false);

  const openNew = () => {
    setEditing(null);
    setForm(empty);
    setOpen(true);
  };
  const openEdit = (it: Item) => {
    setEditing(it);
    setForm({
      id: it.id,
      name: it.name,
      description: it.description ?? "",
      price: String(it.price),
      category_id: it.category_id ?? "",
      image_url: it.image_url ?? "",
      available: it.available,
      featured: it.featured,
      prep_time_minutes: it.prep_time_minutes,
      dietary_tags: it.dietary_tags ?? [],
      cost_price: String(it.cost_price ?? 0),
      publication_status: it.publication_status ?? "published",
      option_group_ids: assignments
        .filter((assignment) => assignment.menu_item_id === it.id)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((assignment) => assignment.option_group_id),
    });
    setOpen(true);
  };

  const upload = async (file: File) => {
    if (!companyId) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Escolha um arquivo de imagem.");
      return;
    }
    setUploading(true);
    try {
      const optimized = await prepareMenuImage(file);
      const path = `${companyId}/menu/${crypto.randomUUID()}-${optimized.name}`;
      const { error } = await supabase.storage
        .from("tenant-assets")
        .upload(path, optimized, { upsert: true, contentType: "image/webp" });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("tenant-assets").getPublicUrl(path);
      setForm((formState) => ({ ...formState, image_url: pub.publicUrl }));
      toast.success("Imagem enviada");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar a imagem.");
    } finally {
      setUploading(false);
    }
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      const normalizedName = form.name.trim();
      const price = Number(form.price);
      const costPrice = Number(form.cost_price || 0);
      const prepTime = Number(form.prep_time_minutes);
      if (normalizedName.length < 2 || normalizedName.length > 120) {
        throw new Error("Informe um nome entre 2 e 120 caracteres.");
      }
      if (!Number.isFinite(price) || price < 0) throw new Error("Informe um preço válido.");
      if (!Number.isFinite(costPrice) || costPrice < 0) throw new Error("Informe um custo válido.");
      if (!Number.isInteger(prepTime) || prepTime < 1 || prepTime > 1440) {
        throw new Error("O tempo de preparo deve ficar entre 1 e 1440 minutos.");
      }
      if (form.category_id && !cats.some((category) => category.id === form.category_id)) {
        throw new Error("Selecione uma categoria válida.");
      }
      const payload = {
        company_id: companyId,
        name: normalizedName,
        description: form.description.trim().slice(0, 500) || null,
        price,
        category_id: form.category_id || null,
        image_url: form.image_url || null,
        available: form.available,
        featured: form.featured,
        prep_time_minutes: prepTime,
        dietary_tags: normalizeDietaryTags(form.dietary_tags),
        cost_price: costPrice,
        publication_status: form.publication_status,
      };
      let savedItemId = editing?.id ?? "";
      if (editing) {
        const { data, error } = await (supabase as any)
          .from("menu_item")
          .update(payload)
          .eq("id", editing.id)
          .eq("company_id", companyId!)
          .select("id")
          .single();
        if (error) throw error;
        savedItemId = data.id;
      } else {
        const { data, error } = await (supabase as any)
          .from("menu_item")
          .insert(payload)
          .select("id")
          .single();
        if (error) throw error;
        savedItemId = data.id;
      }
      const { error: assignmentError } = await (supabase as any).rpc(
        "save_menu_item_option_assignments_v1",
        { _menu_item_id: savedItemId, _group_ids: form.option_group_ids },
      );
      if (assignmentError) throw assignmentError;
    },
    onSuccess: () => {
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["menu_item"] });
      void qc.invalidateQueries({ queryKey: ["menu-item-option-groups"] });
      toast.success("Item salvo");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const archive = useMutation({
    mutationFn: async (item: Item) => {
      if (
        !window.confirm(
          `Arquivar “${item.name}”? Ele sairá do cardápio, mas continuará no histórico dos pedidos.`,
        )
      )
        return false;
      const { error } = await (supabase as any)
        .from("menu_item")
        .update({ publication_status: "archived", available: false })
        .eq("id", item.id)
        .eq("company_id", companyId!);
      if (error) throw error;
      return true;
    },
    onSuccess: (changed) => {
      if (!changed) return;
      void qc.invalidateQueries({ queryKey: ["menu_item"] });
      toast.success("Produto arquivado.");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const duplicate = useMutation({
    mutationFn: async (item: Item) => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      const { data, error } = await (supabase as any)
        .from("menu_item")
        .insert({
          company_id: companyId,
          category_id: item.category_id,
          name: `${item.name} — cópia`.slice(0, 120),
          description: item.description,
          price: item.price,
          image_url: item.image_url,
          available: false,
          featured: false,
          prep_time_minutes: item.prep_time_minutes,
          dietary_tags: item.dietary_tags,
          cost_price: item.cost_price ?? 0,
          publication_status: "draft",
          original_price: null,
          promotion_label: null,
          is_combo: item.is_combo,
          combo_components: item.combo_components ?? [],
        })
        .select("id")
        .single();
      if (error) throw error;
      const groupIds = assignments
        .filter((assignment) => assignment.menu_item_id === item.id)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((assignment) => assignment.option_group_id);
      const { error: assignmentError } = await (supabase as any).rpc(
        "save_menu_item_option_assignments_v1",
        { _menu_item_id: data.id, _group_ids: groupIds },
      );
      if (assignmentError) throw assignmentError;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["menu_item"] });
      void qc.invalidateQueries({ queryKey: ["menu-item-option-groups"] });
      toast.success("Produto duplicado como rascunho.");
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const toggleAvail = useMutation({
    mutationFn: async ({ id, available }: { id: string; available: boolean }) => {
      const { error } = await supabase
        .from("menu_item")
        .update({ available })
        .eq("id", id)
        .eq("company_id", companyId!);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_item"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={openNew}>
          <Plus className="h-4 w-4 mr-1" />
          Novo item
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => {
          const cat = cats.find((c) => c.id === it.category_id);
          return (
            <Card key={it.id} className="overflow-hidden">
              <MenuImage src={it.image_url} alt={it.name} className="h-36 w-full object-cover" />
              <div className="p-4 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="font-medium">{it.name}</div>
                      {it.publication_status === "draft" && (
                        <Badge variant="outline">Rascunho</Badge>
                      )}
                      {it.publication_status === "archived" && (
                        <Badge variant="secondary">Arquivado</Badge>
                      )}
                    </div>
                    {cat && <div className="text-xs text-muted-foreground">{cat.name}</div>}
                  </div>
                  <div className="flex gap-1">
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Duplicar como rascunho"
                      onClick={() => duplicate.mutate(it)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => openEdit(it)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    {it.publication_status !== "archived" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Arquivar"
                        onClick={() => archive.mutate(it)}
                      >
                        <Archive className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {it.is_combo && <Badge variant="secondary">Combo</Badge>}
                  {it.original_price != null && (
                    <Badge className="bg-emerald-100 text-emerald-800">
                      {it.promotion_label || "Oferta ativa"}
                    </Badge>
                  )}
                </div>
                {it.description && (
                  <p className="text-sm text-muted-foreground line-clamp-2">{it.description}</p>
                )}
                {!!it.dietary_tags?.length && (
                  <div className="flex flex-wrap gap-1">
                    {it.dietary_tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="text-[10px]">
                        {dietaryTagLabel(tag)}
                      </Badge>
                    ))}
                  </div>
                )}
                {assignments.some((assignment) => assignment.menu_item_id === it.id) && (
                  <div className="text-xs text-muted-foreground">
                    {assignments.filter((assignment) => assignment.menu_item_id === it.id).length}{" "}
                    grupo(s) de personalização
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-lg font-bold">{brl(it.price)}</div>
                    {it.original_price != null && (
                      <div className="text-xs text-muted-foreground line-through">
                        {brl(it.original_price)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">Disponível</span>
                    <Switch
                      checked={it.available}
                      onCheckedChange={(v) => toggleAvail.mutate({ id: it.id, available: v })}
                    />
                  </div>
                </div>
              </div>
            </Card>
          );
        })}
        {items.length === 0 && <p className="text-muted-foreground">Nenhum item.</p>}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar item" : "Novo item"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto">
            <div>
              <Label>Nome</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <Label>Preço de venda</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                />
              </div>
              <div>
                <Label>Custo estimado</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.cost_price}
                  onChange={(e) => setForm({ ...form, cost_price: e.target.value })}
                />
                {Number(form.price) > 0 && (
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Margem bruta:{" "}
                    {(
                      ((Number(form.price) - Number(form.cost_price || 0)) / Number(form.price)) *
                      100
                    ).toFixed(1)}
                    %
                  </div>
                )}
              </div>
              <div>
                <Label>Tempo preparo (min)</Label>
                <Input
                  type="number"
                  value={form.prep_time_minutes}
                  onChange={(e) => setForm({ ...form, prep_time_minutes: Number(e.target.value) })}
                />
              </div>
            </div>
            <div>
              <Label>Categoria</Label>
              <Select
                value={form.category_id}
                onValueChange={(v) => setForm({ ...form, category_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecionar" />
                </SelectTrigger>
                <SelectContent>
                  {cats.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Foto</Label>
              <div className="flex items-center gap-3">
                {form.image_url && (
                  <MenuImage
                    src={form.image_url}
                    alt={form.name || "Prévia do item"}
                    className="h-16 w-16 rounded object-cover"
                    compact
                  />
                )}
                <label className="cursor-pointer inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent">
                  <Upload className="h-4 w-4" />
                  {uploading ? "Enviando..." : "Enviar foto"}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) upload(f);
                    }}
                  />
                </label>
                {form.image_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setForm({ ...form, image_url: "" })}
                  >
                    <X className="mr-1 h-4 w-4" /> Remover
                  </Button>
                )}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                JPG, PNG ou HEIC. A imagem é validada, redimensionada e convertida para WebP antes
                do envio.
              </p>
            </div>
            <div>
              <Label>Publicação</Label>
              <Select
                value={form.publication_status}
                onValueChange={(value) =>
                  setForm({ ...form, publication_status: value as Item["publication_status"] })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Rascunho — só aparece no painel</SelectItem>
                  <SelectItem value="published">Publicado — aparece no cardápio</SelectItem>
                  <SelectItem value="archived">Arquivado — preserva o histórico</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Grupos e variações deste produto</Label>
              <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-xl border p-2">
                {optionGroups
                  .filter((group) => group.active)
                  .map((group) => {
                    const checked = form.option_group_ids.includes(group.id);
                    return (
                      <label
                        key={group.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg p-2 text-sm hover:bg-muted"
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(value) =>
                            setForm({
                              ...form,
                              option_group_ids: value
                                ? [...form.option_group_ids, group.id]
                                : form.option_group_ids.filter((id) => id !== group.id),
                            })
                          }
                        />
                        <span className="flex-1">
                          <span className="font-medium">{group.name}</span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            {group.min_choices > 0 ? "obrigatório" : "opcional"} · até{" "}
                            {group.max_choices}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                {!optionGroups.some((group) => group.active) && (
                  <p className="p-2 text-xs text-muted-foreground">
                    Crie primeiro um grupo na aba “Grupos e variações”.
                  </p>
                )}
              </div>
            </div>
            <div>
              <Label>Selos do cardápio</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {DIETARY_TAGS.map((tag) => {
                  const active = form.dietary_tags.includes(tag.value);
                  return (
                    <Button
                      key={tag.value}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "outline"}
                      onClick={() =>
                        setForm({
                          ...form,
                          dietary_tags: active
                            ? form.dietary_tags.filter((value) => value !== tag.value)
                            : [...form.dietary_tags, tag.value],
                        })
                      }
                    >
                      {tag.label}
                    </Button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={form.available}
                  onCheckedChange={(v) => setForm({ ...form, available: v })}
                />{" "}
                Disponível
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={form.featured}
                  onCheckedChange={(v) => setForm({ ...form, featured: v })}
                />{" "}
                Destaque
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => save.mutate()}
              disabled={!form.name || !form.price || save.isPending}
            >
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ExtrasTab({
  items,
  extras,
  companyId,
}: {
  items: Item[];
  extras: Extra[];
  companyId: string | null;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ menu_item_id: "", name: "", price: "", max_qty: "1" });

  const add = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("Restaurante não encontrado.");
      if (!items.some((item) => item.id === form.menu_item_id)) {
        throw new Error("Selecione um item válido.");
      }
      const normalizedName = form.name.trim();
      const price = Number(form.price);
      const maxQty = Number(form.max_qty);
      if (normalizedName.length < 2 || normalizedName.length > 80) {
        throw new Error("Informe um adicional entre 2 e 80 caracteres.");
      }
      if (!Number.isFinite(price) || price < 0) throw new Error("Informe um preço válido.");
      if (!Number.isInteger(maxQty) || maxQty < 1 || maxQty > 20) {
        throw new Error("A quantidade máxima deve ficar entre 1 e 20.");
      }
      const { error } = await supabase.from("menu_item_extra").insert({
        menu_item_id: form.menu_item_id,
        name: normalizedName,
        price,
        max_qty: maxQty,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm({ menu_item_id: "", name: "", price: "", max_qty: "1" });
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["menu_item_extra"] });
      toast.success("Extra criado");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: async (extra: Extra) => {
      if (!companyId || !items.some((item) => item.id === extra.menu_item_id))
        throw new Error("Extra não encontrado.");
      const { error } = await supabase
        .from("menu_item_extra")
        .delete()
        .eq("id", extra.id)
        .eq("menu_item_id", extra.menu_item_id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["menu_item_extra"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4 mr-1" />
              Novo extra
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Novo extra</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label>Item</Label>
                <Select
                  value={form.menu_item_id}
                  onValueChange={(v) => setForm({ ...form, menu_item_id: v })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar item" />
                  </SelectTrigger>
                  <SelectContent>
                    {items.map((it) => (
                      <SelectItem key={it.id} value={it.id}>
                        {it.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Nome do extra</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex: Bacon, Catupiry"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Preço</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                  />
                </div>
                <div>
                  <Label>Qtd máx</Label>
                  <Input
                    type="number"
                    value={form.max_qty}
                    onChange={(e) => setForm({ ...form, max_qty: e.target.value })}
                  />
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => add.mutate()} disabled={!form.menu_item_id || !form.name}>
                Salvar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-3">Item</th>
              <th className="p-3">Extra</th>
              <th className="p-3">Preço</th>
              <th className="p-3">Qtd máx</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody>
            {extras.map((x) => {
              const it = items.find((i) => i.id === x.menu_item_id);
              return (
                <tr key={x.id} className="border-t">
                  <td className="p-3">{it?.name ?? "—"}</td>
                  <td className="p-3 font-medium">{x.name}</td>
                  <td className="p-3">{brl(x.price)}</td>
                  <td className="p-3">{x.max_qty}</td>
                  <td className="p-3 text-right">
                    <Button size="icon" variant="ghost" onClick={() => del.mutate(x)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
            {extras.length === 0 && (
              <tr>
                <td colSpan={5} className="p-6 text-center text-muted-foreground">
                  Nenhum extra cadastrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
