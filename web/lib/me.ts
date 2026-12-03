/** Gu của bạn: chỉ ghi nhớ khi bạn đồng ý. Máy tạo một mã ngẫu nhiên, không có tên hay số máy. */
import { useSyncExternalStore } from "react";
import { API, type Place } from "./api.ts";
import type { Match } from "./chatApi.ts";
import type { Area } from "./geo.ts";

const KEY = "appfood.gu";
const listeners = new Set<() => void>();

export function deviceId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** randomUUID chỉ có trên HTTPS hoặc localhost; mở qua địa chỉ mạng nội bộ thì tự ghép. */
function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const hex = [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b, i) => (i === 6 ? (b & 0x0f) | 0x40 : i === 8 ? (b & 0x3f) | 0x80 : b).toString(16).padStart(2, "0"))
    .join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

const changed = () => listeners.forEach((tell) => tell());

export function remember(): void {
  localStorage.setItem(KEY, deviceId() ?? uuid());
  changed();
}

export function useDevice(): string | null {
  return useSyncExternalStore(
    (tell) => {
      listeners.add(tell);
      return () => listeners.delete(tell);
    },
    deviceId,
    () => null,
  );
}

export type Action = "view" | "directions" | "save" | "hide" | "rated";
export type Profile = { saved: Place[]; hidden: Place[]; likes: string[]; known: number };
export type Suggestions = { matches: Match[]; known: number; community: boolean };

async function post(path: string, body: unknown): Promise<Response> {
  const response = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : `Máy chủ báo lỗi ${response.status}`);
  }
  return response;
}

/** Chưa đồng ý ghi nhớ thì không gửi gì. */
export async function record(placeId: string, kind: Action, on = true, value?: number): Promise<void> {
  const device = deviceId();
  if (device) await post("/me/events", { device, place_id: placeId, kind, on, value });
}

export const getProfile = async (device: string): Promise<Profile> => (await post("/me/profile", { device })).json();

export const getSuggestions = async (device: string, area: Area): Promise<Suggestions> =>
  (await post("/me/suggest", { device, area: { lat: area.lat, lng: area.lng, radius_m: area.radius } })).json();

/** Xoá trên máy chủ trước; xoá được mới bỏ mã trên máy. */
export async function forget(): Promise<void> {
  const device = deviceId();
  if (device) await post("/me/forget", { device });
  localStorage.removeItem(KEY);
  changed();
}
