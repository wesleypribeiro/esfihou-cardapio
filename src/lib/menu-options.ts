export type MenuOptionValue = {
  id: string;
  group_id: string;
  name: string;
  price_delta: number;
  cost_delta?: number;
  max_qty: number;
  sort_order: number;
  available: boolean;
  sku?: string | null;
};

export type MenuOptionGroup = {
  id: string;
  name: string;
  description?: string | null;
  min_choices: number;
  max_choices: number;
  sort_order: number;
  active: boolean;
  group_kind?: "standard" | "pizza_size" | "pizza_flavor" | "pizza_crust";
  pricing_strategy?: "sum" | "highest";
  values: MenuOptionValue[];
};

export type SelectedMenuOption = MenuOptionValue & {
  group_name: string;
  pricing_strategy: "sum" | "highest";
  qty: number;
};

export function selectedCountForGroup(group: MenuOptionGroup, selected: Record<string, number>) {
  return group.values.reduce((sum, value) => sum + Math.max(0, selected[value.id] ?? 0), 0);
}

export function validateMenuOptionSelection(
  groups: MenuOptionGroup[],
  selected: Record<string, number>,
) {
  for (const group of groups.filter((entry) => entry.active)) {
    const count = selectedCountForGroup(group, selected);
    if (count < group.min_choices) {
      return group.min_choices === 1
        ? `Escolha uma opção em “${group.name}”.`
        : `Escolha pelo menos ${group.min_choices} opções em “${group.name}”.`;
    }
    if (count > group.max_choices) {
      return `Escolha no máximo ${group.max_choices} opções em “${group.name}”.`;
    }
    for (const value of group.values) {
      const quantity = selected[value.id] ?? 0;
      if (quantity < 0 || quantity > value.max_qty) {
        return `Revise a quantidade de “${value.name}”.`;
      }
    }
  }
  return null;
}

export function listSelectedMenuOptions(
  groups: MenuOptionGroup[],
  selected: Record<string, number>,
): SelectedMenuOption[] {
  return groups.flatMap((group) =>
    group.values
      .filter((value) => value.available && (selected[value.id] ?? 0) > 0)
      .map((value) => ({
        ...value,
        group_name: group.name,
        pricing_strategy: group.pricing_strategy || "sum",
        qty: selected[value.id],
      })),
  );
}

export function calculateMenuOptionDelta(options: SelectedMenuOption[]) {
  const groups = new Map<string, { strategy: "sum" | "highest"; values: number[] }>();
  for (const option of options) {
    const current = groups.get(option.group_id) || {
      strategy: option.pricing_strategy || "sum",
      values: [],
    };
    current.values.push(Number(option.price_delta) * Number(option.qty));
    groups.set(option.group_id, current);
  }
  return [...groups.values()].reduce(
    (total, group) =>
      total +
      (group.strategy === "highest"
        ? Math.max(0, ...group.values)
        : group.values.reduce((sum, value) => sum + value, 0)),
    0,
  );
}

export function setMenuOptionQuantity({
  groups,
  selected,
  groupId,
  valueId,
  quantity,
}: {
  groups: MenuOptionGroup[];
  selected: Record<string, number>;
  groupId: string;
  valueId: string;
  quantity: number;
}) {
  const group = groups.find((entry) => entry.id === groupId);
  const value = group?.values.find((entry) => entry.id === valueId);
  if (!group || !value || !value.available) return selected;

  const next = { ...selected };
  if (group.max_choices === 1 && quantity > 0) {
    for (const candidate of group.values) delete next[candidate.id];
  }
  const normalized = Math.max(0, Math.min(value.max_qty, Math.trunc(quantity)));
  if (normalized === 0) delete next[value.id];
  else next[value.id] = normalized;

  const groupCount = selectedCountForGroup(group, next);
  if (groupCount > group.max_choices) return selected;
  return next;
}
