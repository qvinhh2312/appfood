/** So sánh 2 đến 3 quán. */
import { call } from "./account.ts";
import type { Place } from "./api.ts";
import type { PlaceProfile } from "./reviews.ts";

export const MIN_COMPARE = 2;
export const MAX_COMPARE = 3;

export type Compared = { place: Place; profile: PlaceProfile };
export type Comparison = {
  places: Compared[];
  /** Tiêu chí có ít nhất một quán được chấm. */
  criteria: { code: string; group: string; label: string }[];
};

export const comparePlaces = (ids: string[]) => call<Comparison>("/compare", "POST", { place_ids: ids });

/** Chạm để chọn hoặc bỏ; đủ rồi thì quán mới không vào. */
export function togglePick(picked: string[], id: string): string[] {
  if (picked.includes(id)) return picked.filter((p) => p !== id);
  return picked.length < MAX_COMPARE ? [...picked, id] : picked;
}

/** Quán gần nhất, chỉ khi mọi quán đều có khoảng cách và không bằng nhau hết. */
export function nearest(distances: (number | null)[]): number | null {
  if (distances.some((d) => d === null)) return null;
  const known = distances as number[];
  const least = Math.min(...known);
  return known.every((d) => d === least) ? null : known.indexOf(least);
}
