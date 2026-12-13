/** Thêm quán mà bản đồ chưa có: tìm quán trùng, gửi chờ duyệt. */
import { authHeaders, signedOutHere } from "./account";
import { API } from "./api";
import type { LatLng } from "./distance";
import { failure } from "./reviews";

export type NewKind = "cafe" | "restaurant";

export type SamePlace = {
  id: string;
  name: string;
  address: string | null;
  category: string;
  meters: number;
  /** Ảnh của đánh giá đã duyệt, nếu quán có. */
  photo: string | null;
};

export type HoursChoice = "unknown" | "range" | "all";

export type NewPlace = {
  name: string;
  kind: NewKind;
  at: LatLng;
  address: string;
  hours: HoursChoice;
  open: string;
  close: string;
  rating: number;
  text: string;
  tags: string[];
  photos: Blob[];
};

/** Giờ gửi lên máy chủ theo dạng "07:00-22:00" hoặc "24/7"; chưa rõ thì để trống. */
export function hoursText(p: Pick<NewPlace, "hours" | "open" | "close">): string {
  if (p.hours === "all") return "24/7";
  if (p.hours === "range" && p.open && p.close) return `${p.open}-${p.close}`;
  return "";
}

/** Chữ cho người đọc lại trước khi gửi. */
export function hoursLabel(p: Pick<NewPlace, "hours" | "open" | "close">): string {
  if (p.hours === "all") return "Mở cả ngày";
  if (p.hours === "range" && p.open && p.close) return `Mỗi ngày ${p.open} đến ${p.close}`;
  return "Chưa rõ giờ mở cửa";
}

export const KIND_LABEL: Record<NewKind, string> = { cafe: "Cafe", restaurant: "Quán ăn" };

/** Tên và toạ độ bạn đưa có trùng quán nào đang có ở sát đó không. */
export async function findSame(name: string, at: LatLng): Promise<SamePlace[]> {
  const response = await fetch(`${API}/suggestions/same`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: JSON.stringify({ name, lat: at.lat, lng: at.lng }),
  });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa kiểm tra được quán trùng, bạn thử lại nhé.");
  return response.json();
}

export async function sendNewPlace(p: NewPlace): Promise<void> {
  const form = new FormData();
  form.set("name", p.name.trim());
  form.set("category", p.kind);
  form.set("lat", String(p.at.lat));
  form.set("lng", String(p.at.lng));
  form.set("rating", String(p.rating));
  form.set("text", p.text);
  form.set("address", p.address);
  form.set("hours", hoursText(p));
  p.tags.forEach((tag) => form.append("tags", tag));
  p.photos.forEach((photo, i) => form.append("photos", photo, `anh-${i + 1}.jpg`));
  const response = await fetch(`${API}/suggestions`, { method: "POST", body: form, headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa gửi được quán, bạn thử lại nhé.");
}
