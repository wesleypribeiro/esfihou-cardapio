export const DIETARY_TAGS = [
  { value: "vegetariano", label: "Vegetariano" },
  { value: "vegano", label: "Vegano" },
  { value: "sem_gluten", label: "Sem glúten" },
  { value: "sem_lactose", label: "Sem lactose" },
  { value: "picante", label: "Picante" },
] as const;

export type DietaryTag = (typeof DIETARY_TAGS)[number]["value"];

const dietaryTagSet = new Set<DietaryTag>(DIETARY_TAGS.map((tag) => tag.value));

export function normalizeDietaryTags(values: readonly string[]): DietaryTag[] {
  return [...new Set(values)].filter((value): value is DietaryTag =>
    dietaryTagSet.has(value as DietaryTag),
  );
}

export function dietaryTagLabel(value: string) {
  return DIETARY_TAGS.find((tag) => tag.value === value)?.label ?? value;
}
