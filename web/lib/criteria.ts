export type FoodCategory = "restaurant" | "cafe";
export type Criteria = {
  category: FoodCategory;
  required: string[];
  preferred: string[];
  excluded: string[];
  open_now: boolean;
  arrive_at?: string | null;
  leave_at?: string | null;
  arrive_date?: string | null;
  name_query?: string | null;
  radius_m?: number | null;
};
export type Level = "none" | "preferred" | "required" | "excluded";

export const emptyCriteria = (category: FoodCategory): Criteria => ({
  category,
  required: [],
  preferred: [],
  excluded: [],
  open_now: false,
});

export function levelOf(criteria: Criteria, tag: string): Level {
  if (criteria.required.includes(tag)) return "required";
  if (criteria.preferred.includes(tag)) return "preferred";
  return criteria.excluded.includes(tag) ? "excluded" : "none";
}

/** Chạm lần lượt: không quan tâm → ưu tiên → bắt buộc → không quan tâm. */
export function cycle(criteria: Criteria, tag: string): Criteria {
  const level = levelOf(criteria, tag);
  const next: Level = level === "none" ? "preferred" : level === "preferred" ? "required" : "none";
  const without = (list: string[]) => list.filter((t) => t !== tag);
  const result = {
    ...criteria,
    required: without(criteria.required),
    preferred: without(criteria.preferred),
    excluded: without(criteria.excluded),
  };
  if (next === "preferred") result.preferred.push(tag);
  if (next === "required") result.required.push(tag);
  return result;
}
