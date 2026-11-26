/* eslint-disable @typescript-eslint/no-explicit-any -- Cloud-generated types follow the migration. */
import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { MenuOptionGroup } from "@/lib/menu-options";
import { brl } from "@/lib/format";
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
import { Textarea } from "@/components/ui/textarea";

type DraftValue = {
  id: string;
  name: string;
  price_delta: string;
  cost_delta: string;
  max_qty: string;
  sku: string;
  available: boolean;
};

type GroupDraft = {
  id: string;
  name: string;
  description: string;
  min_choices: string;
  max_choices: string;
  active: boolean;
  group_kind: "standard" | "pizza_size" | "pizza_flavor" | "pizza_crust";
  pricing_strategy: "sum" | "highest";
  values: DraftValue[];
};

const blankValue = (): DraftValue => ({
  id: "",
  name: "",
  price_delta: "0",
  cost_delta: "0",
  max_qty: "1",
  sku: "",
  available: true,
});

const blankGroup = (): GroupDraft => ({
  id: "",
  name: "",
  description: "",
  min_choices: "0",
  max_choices: "1",
  active: true,
  group_kind: "standard",
  pricing_strategy: "sum",
  values: [blankValue()],
});

export function MenuOptionGroupManager({
  groups,
  assignmentCount,
}: {
  groups: MenuOptionGroup[];
  assignmentCount: Record<string, number>;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<GroupDraft>(blankGroup);

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    [groups],
  );

  const openNew = () => {
    setDraft(blankGroup());
    setOpen(true);
  };

  const openEdit = (group: MenuOptionGroup) => {
    setDraft({
      id: group.id,
      name: group.name,
      description: group.description || "",
      min_choices: String(group.min_choices),
      max_choices: String(group.max_choices),
      active: group.active,
      group_kind: group.group_kind || "standard",
      pricing_strategy: group.pricing_strategy || "sum",
      values: group.values.map((value) => ({
        id: value.id,
        name: value.name,
        price_delta: String(value.price_delta),
        cost_delta: String(value.cost_delta ?? 0),
        max_qty: String(value.max_qty),
        sku: value.sku || "",
        available: value.available,
      })),
    });
    setOpen(true);
  };

  const save = useMutation({
    mutationFn: async (candidate: GroupDraft) => {
      const min = Number(candidate.min_choices);
      const max = Number(candidate.max_choices);
      if (candidate.name.trim().length < 2 || candidate.name.trim().length > 80)
        throw new Error("Informe um nome entre 2 e 80 caracteres.");
      if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 1 || min > max)
        throw new Error("Revise o mínimo e o máximo de escolhas.");
      if (candidate.values.length < 1) throw new Error("Adicione pelo menos uma opção.");
      const values = candidate.values.map((value) => {
        const price = Number(value.price_delta);
        const cost = Number(value.cost_delta);
        const maxQty = Number(value.max_qty);
        if (!value.name.trim()) throw new Error("Informe o nome de todas as opções.");
        if (!Number.isFinite(price) || price < 0 || !Number.isFinite(cost) || cost < 0)
          throw new Error("Preço e custo adicionais não podem ser negativos.");
        if (!Number.isInteger(maxQty) || maxQty < 1 || maxQty > 20)
          throw new Error("A quantidade máxima deve ficar entre 1 e 20.");
        return {
          id: value.id || null,
          name: value.name.trim(),
          price_delta: price,
          cost_delta: cost,
          max_qty: maxQty,
          sku: value.sku.trim() || null,
          available: value.available,
        };
      });
      if (candidate.pricing_strategy === "highest" && candidate.group_kind !== "pizza_flavor") {
        throw new Error("A regra de maior valor é exclusiva do grupo de sabores.");
      }
      const { error } = await (supabase as any).rpc("save_menu_option_group_v2", {
        _group_id: candidate.id || null,
        _name: candidate.name.trim(),
        _description: candidate.description.trim() || null,
        _min_choices: min,
        _max_choices: max,
        _active: candidate.active,
        _group_kind: candidate.group_kind,
        _pricing_strategy: candidate.pricing_strategy,
        _values: values,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["menu-option-groups"] });
      void queryClient.invalidateQueries({ queryKey: ["menu-option-values"] });
      toast.success("Grupo de personalização salvo.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const duplicate = async (group: MenuOptionGroup) => {
    const candidate: GroupDraft = {
      id: "",
      name: `${group.name} — cópia`.slice(0, 80),
      description: group.description || "",
      min_choices: String(group.min_choices),
      max_choices: String(group.max_choices),
      active: group.active,
      group_kind: group.group_kind || "standard",
      pricing_strategy: group.pricing_strategy || "sum",
      values: group.values.map((value) => ({
        id: "",
        name: value.name,
        price_delta: String(value.price_delta),
        cost_delta: String(value.cost_delta ?? 0),
        max_qty: String(value.max_qty),
        sku: "",
        available: value.available,
      })),
    };
    await save.mutateAsync(candidate);
  };

  const remove = async (group: MenuOptionGroup) => {
    const attached = assignmentCount[group.id] ?? 0;
    const detail = attached
      ? ` Ele está ligado a ${attached} produto${attached === 1 ? "" : "s"}.`
      : "";
    if (!window.confirm(`Excluir o grupo “${group.name}”?${detail}`)) return;
    const { error } = await (supabase as any).from("menu_option_group").delete().eq("id", group.id);
    if (error) return toast.error(error.message);
    void queryClient.invalidateQueries({ queryKey: ["menu-option-groups"] });
    void queryClient.invalidateQueries({ queryKey: ["menu-option-values"] });
    void queryClient.invalidateQueries({ queryKey: ["menu-item-option-groups"] });
    toast.success("Grupo excluído.");
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            <Settings2 className="h-4 w-4 text-primary" /> Grupos reutilizáveis
          </div>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Crie uma vez e use em vários produtos: tamanho, ponto da carne, sabores, bordas e
            adicionais.
          </p>
        </div>
        <Button onClick={openNew}>
          <Plus className="mr-1 h-4 w-4" /> Novo grupo
        </Button>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {sortedGroups.map((group) => (
          <Card key={group.id} className="p-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{group.name}</h3>
                  <Badge variant={group.min_choices > 0 ? "default" : "secondary"}>
                    {group.min_choices > 0 ? "Obrigatório" : "Opcional"}
                  </Badge>
                  {!group.active && <Badge variant="outline">Pausado</Badge>}
                  {group.group_kind === "pizza_flavor" && (
                    <Badge variant="outline">Sabores de pizza</Badge>
                  )}
                  {group.pricing_strategy === "highest" && (
                    <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                      Cobra o maior valor
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Escolha de {group.min_choices} a {group.max_choices} · usado em{" "}
                  {assignmentCount[group.id] ?? 0} produto(s)
                </p>
                {group.description && (
                  <p className="mt-2 text-sm text-muted-foreground">{group.description}</p>
                )}
              </div>
              <div className="flex gap-1">
                <Button
                  size="icon"
                  variant="ghost"
                  title="Duplicar"
                  onClick={() => void duplicate(group)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button size="icon" variant="ghost" title="Editar" onClick={() => openEdit(group)}>
                  <Pencil className="h-4 w-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  title="Excluir"
                  onClick={() => void remove(group)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {group.values.map((value) => (
                <span
                  key={value.id}
                  className={`rounded-full border px-2.5 py-1 text-xs ${value.available ? "bg-background" : "bg-muted text-muted-foreground line-through"}`}
                >
                  {value.name}
                  {Number(value.price_delta) > 0 ? ` + ${brl(Number(value.price_delta))}` : ""}
                </span>
              ))}
            </div>
          </Card>
        ))}
      </div>
      {!sortedGroups.length && (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Nenhum grupo criado. Comece por “Tamanho”, “Ponto da carne” ou “Adicionais”.
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft.id ? "Editar grupo" : "Novo grupo de personalização"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label>Nome do grupo</Label>
              <Input
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Ex.: Escolha o tamanho"
                maxLength={80}
              />
            </div>
            <div className="sm:col-span-2">
              <Label>Orientação para o cliente</Label>
              <Textarea
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                placeholder="Ex.: Escolha exatamente uma opção"
                maxLength={240}
              />
            </div>
            <div>
              <Label>Mínimo de escolhas</Label>
              <Input
                type="number"
                min={0}
                max={30}
                value={draft.min_choices}
                onChange={(event) => setDraft({ ...draft, min_choices: event.target.value })}
              />
            </div>
            <div>
              <Label>Máximo de escolhas</Label>
              <Input
                type="number"
                min={1}
                max={30}
                value={draft.max_choices}
                onChange={(event) => setDraft({ ...draft, max_choices: event.target.value })}
              />
            </div>
            <div>
              <Label>Tipo do grupo</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={draft.group_kind}
                onChange={(event) => {
                  const group_kind = event.target.value as GroupDraft["group_kind"];
                  setDraft({
                    ...draft,
                    group_kind,
                    pricing_strategy:
                      group_kind === "pizza_flavor" ? draft.pricing_strategy : "sum",
                  });
                }}
              >
                <option value="standard">Personalização comum</option>
                <option value="pizza_size">Tamanho da pizza</option>
                <option value="pizza_flavor">Sabores / meio a meio</option>
                <option value="pizza_crust">Borda</option>
              </select>
            </div>
            <div>
              <Label>Regra de preço</Label>
              <select
                className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm"
                value={draft.pricing_strategy}
                disabled={draft.group_kind !== "pizza_flavor"}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    pricing_strategy: event.target.value as GroupDraft["pricing_strategy"],
                  })
                }
              >
                <option value="sum">Somar opções</option>
                <option value="highest">Meio a meio: cobrar maior sabor</option>
              </select>
            </div>
          </div>

          <div className="mt-2 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-semibold">Opções</h4>
                <p className="text-xs text-muted-foreground">
                  Arraste não é necessário: a ordem abaixo será a ordem do cardápio.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDraft({ ...draft, values: [...draft.values, blankValue()] })}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Adicionar opção
              </Button>
            </div>
            {draft.values.map((value, index) => (
              <Card key={`${value.id || "new"}-${index}`} className="p-3">
                <div className="grid gap-3 md:grid-cols-[1.4fr_.7fr_.7fr_.6fr_auto]">
                  <div>
                    <Label>Nome</Label>
                    <Input
                      value={value.name}
                      onChange={(event) => {
                        const values = [...draft.values];
                        values[index] = { ...value, name: event.target.value };
                        setDraft({ ...draft, values });
                      }}
                      placeholder="Ex.: Grande"
                    />
                  </div>
                  <div>
                    <Label>Acréscimo</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={value.price_delta}
                      onChange={(event) => {
                        const values = [...draft.values];
                        values[index] = { ...value, price_delta: event.target.value };
                        setDraft({ ...draft, values });
                      }}
                    />
                  </div>
                  <div>
                    <Label>Custo extra</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={value.cost_delta}
                      onChange={(event) => {
                        const values = [...draft.values];
                        values[index] = { ...value, cost_delta: event.target.value };
                        setDraft({ ...draft, values });
                      }}
                    />
                  </div>
                  <div>
                    <Label>Máx.</Label>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      value={value.max_qty}
                      onChange={(event) => {
                        const values = [...draft.values];
                        values[index] = { ...value, max_qty: event.target.value };
                        setDraft({ ...draft, values });
                      }}
                    />
                  </div>
                  <div className="flex items-end gap-2 pb-1">
                    <Switch
                      checked={value.available}
                      onCheckedChange={(available) => {
                        const values = [...draft.values];
                        values[index] = { ...value, available };
                        setDraft({ ...draft, values });
                      }}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={draft.values.length === 1}
                      onClick={() =>
                        setDraft({
                          ...draft,
                          values: draft.values.filter(
                            (_, candidateIndex) => candidateIndex !== index,
                          ),
                        })
                      }
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-xl border p-3">
            <div>
              <div className="font-medium">Grupo ativo</div>
              <div className="text-xs text-muted-foreground">
                Grupos pausados somem de todos os produtos sem serem excluídos.
              </div>
            </div>
            <Switch
              checked={draft.active}
              onCheckedChange={(active) => setDraft({ ...draft, active })}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={save.isPending} onClick={() => save.mutate(draft)}>
              {save.isPending ? "Salvando…" : "Salvar grupo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
