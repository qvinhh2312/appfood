/** Thêm quán mà bản đồ chưa có: tìm quán trùng, gửi chờ duyệt. */
import { authHeaders, signedOutHere } from "./account";
import { API } from "./api";
import type { LatLng } from "./distance";
import { failure } from "./reviews";
import { ticksToForm } from "./reviewRules";
export { hoursFrom, parseCoords } from "./suggestParse";

/** "other": loại khác (tạp hóa, trạm xăng...) do người dùng tự ghi; người duyệt chọn loại thật. */
export type NewKind = "cafe" | "restaurant" | "other";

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
  /** Loại nơi người dùng tự ghi khi chọn "Khác". */
  kindNote: string;
  /** Loại "Khác": điều nơi này hợp với ai, người dùng tự ghi. */
  purposeNote: string;
  /** Tick Tốt (true) hoặc Không tốt (false) theo tiêu chí của cafe, quán ăn. */
  ticks: Record<string, boolean>;
  /** Cách liên lạc người dùng để lại (không bắt buộc); chỉ người duyệt thấy. */
  contact: string;
  photos: Blob[];
  /** Sửa quán đang chờ duyệt: tên các ảnh cũ muốn giữ. */
  keep?: string[];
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

export const KIND_LABEL: Record<NewKind, string> = { cafe: "Cafe", restaurant: "Quán ăn", other: "Khác" };

/** Tên loại để đọc: loại khác thì dùng chữ người dùng ghi. */
export const kindName = (kind: NewKind, note: string | null) => (kind === "other" ? note?.trim() || "Loại khác" : KIND_LABEL[kind]);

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

/** Quán đã gửi của chính mình, kèm trạng thái duyệt. */
export type Mine = {
  id: string;
  name: string;
  category: NewKind;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  lat: number;
  lng: number;
  address: string | null;
  hours: string | null;
  tags: string[];
  rating: number;
  text: string | null;
  photos: string[];
  contact: string | null;
  kind_note: string | null;
  criteria: Record<string, boolean> | null;
  purpose_note: string | null;
};

export async function listMine(): Promise<Mine[]> {
  const response = await fetch(`${API}/suggestions/mine`, { headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa tải được các quán bạn đã gửi.");
  return response.json();
}

/** Ảnh của quán chưa duyệt chỉ chủ quán xem được, nên tải kèm thông tin đăng nhập. */
export async function getMyPhoto(name: string): Promise<Blob> {
  const response = await fetch(`${API}/suggestions/mine/photos/${name}`, { headers: authHeaders() });
  if (!response.ok) throw new Error("Không tải được ảnh");
  return response.blob();
}

function body(p: NewPlace): FormData {
  const form = new FormData();
  form.set("name", p.name.trim());
  form.set("category", p.kind);
  form.set("lat", String(p.at.lat));
  form.set("lng", String(p.at.lng));
  form.set("rating", String(p.rating));
  form.set("text", p.text);
  form.set("address", p.address);
  form.set("hours", hoursText(p));
  form.set("contact", p.contact.trim());
  form.set("kind_note", p.kind === "other" ? p.kindNote.trim() : "");
  form.set("purpose_note", p.kind === "other" ? p.purposeNote.trim() : "");
  ticksToForm(p.kind === "other" ? {} : p.ticks).forEach((item) => form.append("criteria", item));
  p.tags.forEach((tag) => form.append("tags", tag));
  p.keep?.forEach((name) => form.append("keep", name));
  p.photos.forEach((photo, i) => form.append("photos", photo, `anh-${i + 1}.jpg`));
  return form;
}

export async function sendNewPlace(p: NewPlace): Promise<void> {
  const response = await fetch(`${API}/suggestions`, { method: "POST", body: body(p), headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa gửi được quán, bạn thử lại nhé.");
}

/** Sửa quán đang chờ duyệt. */
export async function updateNewPlace(id: string, p: NewPlace): Promise<void> {
  const response = await fetch(`${API}/suggestions/${id}`, { method: "PUT", body: body(p), headers: authHeaders() });
  if (response.status === 401) signedOutHere();
  if (!response.ok) throw await failure(response, "Chưa lưu được thay đổi, bạn thử lại nhé.");
}
