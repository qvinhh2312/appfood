/** Bảng xếp hạng và quán được vinh danh. Lượt đếm gộp, không gắn với ai. */
import { API } from "./api.ts";
import type { Area, BestEntry, TopEntry } from "./explore.ts";
import type { Area as Circle } from "./geo.ts";

/** Thêm mục mới ở đây (và GROUPS bên máy chủ); màn xếp hạng cuộn được nên không giới hạn số mục. */
export const GROUPS = [
  { key: "cafe", label: "Cafe", kind: "cafe", note: "" },
  { key: "quan_an", label: "Quán ăn", kind: "restaurant", note: "Chia theo tên quán" },
  { key: "nha_hang", label: "Nhà hàng", kind: "restaurant", note: "Chia theo tên quán" },
  { key: "photobooth", label: "Photobooth", kind: "photobooth", note: "" },
] as const;
export type Group = (typeof GROUPS)[number]["key"];

export const PERIODS = [
  { key: "week", label: "Tuần", span: "7 ngày qua" },
  { key: "month", label: "Tháng", span: "30 ngày qua" },
  { key: "all", label: "Tổng", span: "từ trước tới nay" },
] as const;
export type Period = (typeof PERIODS)[number]["key"];

/** Khoá khu khớp với máy chủ (app/areas.py). */
export const TOP_DISTRICTS = [
  { key: "cau_giay", name: "Cầu Giấy" },
  { key: "dong_da", name: "Đống Đa" },
  { key: "hoan_kiem", name: "Hoàn Kiếm" },
  { key: "ba_dinh", name: "Ba Đình" },
  { key: "hai_ba_trung", name: "Hai Bà Trưng" },
  { key: "tay_ho", name: "Tây Hồ" },
  { key: "thanh_xuan", name: "Thanh Xuân" },
  { key: "long_bien", name: "Long Biên" },
  { key: "gia_lam", name: "Gia Lâm" },
] as const;

/** here: vùng điểm đang xem (quanh ghim, quanh bạn). */
export type Scope = "ha_noi" | "here" | (typeof TOP_DISTRICTS)[number]["key"];

/** Khung bản đồ khi xem cả Hà Nội: ôm các khu đang có trong danh sách chọn. */
export const CITY = { lat: 21.028, lng: 105.855, radius: 8000 };

/** Vùng cần lọc theo phạm vi đã chọn; null là cả Hà Nội. */
export function scopeArea(scope: Scope, current: Area): Area | null {
  if (scope === "here") return current.type === "point" ? current : null;
  const district = TOP_DISTRICTS.find((d) => d.key === scope);
  return district ? { type: "district", name: district.name } : null;
}

/** Trợ lý nói "vùng đang xem": đổi ra phạm vi tương ứng trên màn xếp hạng. */
export function askedScope(scope: string, current: Area): Scope {
  if (scope !== "dang_xem") return scope as Scope;
  if (current.type === "point") return "here";
  return TOP_DISTRICTS.find((d) => d.name === current.name)?.key ?? "ha_noi";
}

const query = (circle: Circle | null) => (circle ? `lat=${circle.lat}&lng=${circle.lng}&radius_m=${circle.radius}` : "");

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${API}${path}`);
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.json();
}

export const getTop = (group: Group, period: Period, circle: Circle | null) =>
  get<{ days: number | null; min_score: number; entries: TopEntry[] }>(`/top?group=${group}&period=${period}&${query(circle)}`);

export const getBest = (circle: Circle | null) =>
  get<{ days: number; min_good: number; entries: BestEntry[] }>(`/top/best?${query(circle)}`);

/** Đếm không được thì thôi, không làm phiền người đang xem quán. */
export function hit(placeId: string, kind: "view" | "directions"): void {
  fetch(`${API}/places/${placeId}/hit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind }),
  }).catch(() => {});
}
