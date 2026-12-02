import { distanceM, type Area } from "./geo.ts";

export type SavedArea = Area & { id: string; label: string; at: number; pinned: boolean };

export const MAX_AREAS = 50;
const TTL_MS = 180 * 24 * 60 * 60 * 1000;
const KEY = "appfood.areas.v1";

/** Vùng ghim luôn trên cùng; vùng không ghim hết hạn sau 180 ngày; giữ tối đa 50 vùng. */
export function normalize(areas: SavedArea[], now: number): SavedArea[] {
  return areas
    .filter((a) => a.pinned || now - a.at < TTL_MS)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at)
    .slice(0, MAX_AREAS);
}

export function addArea(areas: SavedArea[], area: Area, label: string, now: number): SavedArea[] {
  const same = areas.find((a) => a.radius === area.radius && distanceM(a, area) < 100);
  const entry: SavedArea = {
    lat: area.lat,
    lng: area.lng,
    radius: area.radius,
    label,
    at: now,
    id: same?.id ?? `${now}-${Math.random().toString(36).slice(2, 8)}`,
    pinned: same?.pinned ?? false,
  };
  return normalize([entry, ...areas.filter((a) => a !== same)], now);
}

export function loadAreas(): SavedArea[] {
  try {
    return normalize(JSON.parse(localStorage.getItem(KEY) ?? "[]"), Date.now());
  } catch {
    return [];
  }
}

export function storeAreas(areas: SavedArea[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(areas));
  } catch {
    // Chế độ riêng tư hoặc hết dung lượng: bỏ qua, lịch sử chỉ sống trong phiên.
  }
}
