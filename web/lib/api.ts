import type { VerifySource } from "./field.ts";
import type { Area, LatLng } from "./geo";
import type { Mention } from "./mentions";

export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type Category =
  "restaurant" | "cafe" | "fuel" | "pharmacy" | "convenience" | "photobooth" | "hospital";

export const CATEGORIES: Record<Category, { label: string; color: string }> = {
  restaurant: { label: "Quán ăn", color: "#ea580c" },
  cafe: { label: "Cafe", color: "#92400e" },
  fuel: { label: "Trạm xăng", color: "#2563eb" },
  pharmacy: { label: "Hiệu thuốc", color: "#16a34a" },
  convenience: { label: "Tiện lợi", color: "#9333ea" },
  photobooth: { label: "Photobooth", color: "#be185d" },
  hospital: { label: "Bệnh viện", color: "#6a3fb5" },
};

export type Place = {
  id: string;
  name: string;
  category: Category;
  sub_tags: string[];
  tags: string[];
  lat: number;
  lng: number;
  address: string | null;
  /** Phường, xã theo ranh giới OpenStreetMap; chưa gán thì trống. */
  ward?: string | null;
  distance_m: number | null;
  is_open: boolean | null;
  opening_hours: string | null;
  source: string;
  origin?: string | null;
  source_date?: string | null;
  /** Số nguồn cùng ghi nơi này; không phải người đã kiểm. */
  source_count?: number | null;
  data_updated_at: string;
  /** Lần gần nhất người quản trị kiểm quán; null là chưa kiểm. */
  verified_at?: string | null;
  verify_source?: VerifySource | null;
  mentions: Mention[];
  recent_sources: number;
  /** Trung bình đánh giá đã duyệt trong app; null là chưa có. */
  rating: number | null;
  review_count: number;
  /** Tên ảnh đại diện lấy từ đánh giá. */
  cover: string | null;
  review_tags: Record<string, number>;
};

export type SearchResult = {
  places: Place[];
  total: number;
  unknown_hours: number;
};
export type TagGroup = {
  label: string;
  any_of: boolean;
  tags: { key: string; label: string }[];
};
export type TagCatalog = Partial<Record<Category, TagGroup[]>>;
export type Suggestion = { label: string; ref: string };

async function get<T>(
  path: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${API}${path}?${params}`, { signal });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.json();
}

const point = ({ lat, lng }: LatLng) => ({
  lat: lat.toFixed(6),
  lng: lng.toFixed(6),
});

export function searchPlaces(
  area: Area,
  filters: {
    categories?: Category[];
    openNow?: boolean;
    q?: string;
    limit?: number;
  },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    ...point(area),
    radius_m: String(area.radius),
  });
  filters.categories?.forEach((c) => params.append("category", c));
  if (filters.openNow) params.set("open_now", "true");
  if (filters.q) params.set("q", filters.q);
  if (filters.limit) params.set("limit", String(filters.limit));
  return get<SearchResult>("/places/search", params, signal);
}

/** Quán ăn, cafe, photobooth theo tên ở cả thành phố; không gửi vị trí. */
export const placesByName = (q: string, signal?: AbortSignal) => get<Place[]>("/places/by-name", new URLSearchParams({ q }), signal);

export type TextSearchResult = SearchResult & {
  /** Mã lượt tìm, gửi kèm khi chạm vào một kết quả. */
  search_id?: string | null;
  /** Máy hiểu câu gõ thành những gì. */
  understood: string[];
  category: Category | null;
  notes: string[];
  /** Có khi câu gõ nói một chỗ khác với vùng đang xem. */
  center: { label: string; lat: number; lng: number } | null;
  why: Record<string, string>;
};

/** Ô tìm: máy chủ hiểu vị trí, tiêu chí, giá, giờ trong câu gõ. POST để toạ độ không nằm trên URL. */
export async function searchText(
  area: Area,
  q: string,
  filters: { categories?: Category[]; openNow?: boolean; device?: string | null; personal?: boolean; replaces?: string; cityWide?: boolean },
  signal?: AbortSignal,
): Promise<TextSearchResult> {
  const response = await fetch(`${API}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      area: { lat: area.lat, lng: area.lng, radius_m: area.radius },
      q,
      category: filters.categories ?? [],
      open_now: filters.openNow ?? false,
      limit: 200,
      device: filters.device ?? null,
      personal: filters.personal ?? true,
      replaces: filters.replaces,
      city_wide: filters.cityWide ?? false,
    }),
    signal,
  });
  if (!response.ok) throw new Error(`API ${response.status}`);
  return response.json();
}

export function getPlace(id: string) {
  return get<Place>(`/places/${encodeURIComponent(id)}`, new URLSearchParams());
}

/** Mọi cơ sở có tên khớp, gần trước. */
export function findBranches(q: string, near: LatLng, signal?: AbortSignal) {
  return get<Place[]>("/places/branches", new URLSearchParams({ ...point(near), q, limit: "40" }), signal);
}

export function getTrending(area: Area, signal?: AbortSignal) {
  const params = new URLSearchParams({
    ...point(area),
    radius_m: String(area.radius),
  });
  return get<Place[]>("/places/trending", params, signal);
}

export async function submitLink(url: string): Promise<void> {
  const response = await fetch(`${API}/links`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : "Link không hợp lệ.");
  }
}

export function reverseGeocode(at: LatLng, signal?: AbortSignal) {
  return get<{ address: string | null }>(
    "/geocode/reverse",
    new URLSearchParams(point(at)),
    signal,
  );
}

export function searchAddress(q: string, near: LatLng, signal?: AbortSignal) {
  return get<Suggestion[]>(
    "/geocode/search",
    new URLSearchParams({ q, ...point(near) }),
    signal,
  );
}

export function addressLocation(ref: string) {
  return get<LatLng>("/geocode/location", new URLSearchParams({ ref }));
}

export type StartPoint = LatLng & { label: string; approximate: boolean };

/** Địa chỉ người dùng gõ làm điểm đi. */
export async function findStart(q: string): Promise<StartPoint> {
  const response = await fetch(`${API}/geocode/spot?${new URLSearchParams({ q })}`).catch(() => null);
  if (!response) throw new Error("Mình chưa kết nối được máy chủ, bạn thử lại nha.");
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.detail;
    throw new Error(typeof detail === "string" ? detail : "Mình chưa tìm được, bạn thử lại nha.");
  }
  return response.json();
}

export function getTags() {
  return get<TagCatalog>("/tags", new URLSearchParams());
}
