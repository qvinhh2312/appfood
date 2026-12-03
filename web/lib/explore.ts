/** Logic của màn khám phá: vùng tìm, dòng kết quả từ API và những gì ghi lên phiếu. */
import type { Place, TagCatalog } from "./api.ts";
import type { Match } from "./chatApi.ts";
import type { Criteria } from "./criteria.ts";
import type { LatLng } from "./distance.ts";
import type { Mention } from "./mentions.ts";

export type Kind = "restaurant" | "cafe" | "fuel" | "pharmacy" | "convenience";

export type Area =
  | { type: "district"; name: string }
  | { type: "point"; from: "me" | "pin" | "name"; label: string; at: LatLng; radius: number };

// Dữ liệu mới nhập ba khu này; tâm và bán kính là khung gần đúng, không phải ranh giới.
export const DISTRICTS: Record<string, LatLng & { radius: number }> = {
  "Cầu Giấy": { lat: 21.034, lng: 105.79, radius: 2500 },
  "Đống Đa": { lat: 21.016, lng: 105.825, radius: 2200 },
  "Hoàn Kiếm": { lat: 21.029, lng: 105.852, radius: 1700 },
};

export function circleOf(area: Area): LatLng & { radius: number } {
  return area.type === "district" ? DISTRICTS[area.name] : { ...area.at, radius: area.radius };
}

export type Row = {
  id: string;
  name: string;
  kind: Kind;
  lat: number;
  lng: number;
  address: string | null;
  isOpen: boolean | null;
  hours: string | null;
  /** Cách tâm vùng; null khi đang xem cả khu vì "tâm quận" không có nghĩa với người dùng. */
  distance: number | null;
  /** Số người đăng khác nhau nhắc tới quán trong 30 ngày. */
  sources: number;
  tags: string[];
  matched: string[];
  /** Điều trong phiếu mà dữ liệu chưa thấy ở quán này. */
  missed: string[];
  /** Điều khớp chỉ nhờ đoán từ tên quán hoặc dữ liệu bản đồ. */
  guessed: string[];
  mentions: Mention[];
  updatedAt: string;
  rank: number;
};

export function tagLabel(catalog: TagCatalog | undefined, key: string): string {
  for (const groups of Object.values(catalog ?? {})) {
    for (const group of groups ?? []) {
      const tag = group.tags.find((t) => t.key === key);
      if (tag) return tag.label;
    }
  }
  return key;
}

function toRow(place: Place, area: Area, catalog: TagCatalog | undefined): Row {
  return {
    id: place.id,
    name: place.name,
    kind: place.category,
    lat: place.lat,
    lng: place.lng,
    address: place.address,
    isOpen: place.is_open,
    hours: place.opening_hours,
    distance: area.type === "point" ? place.distance_m : null,
    sources: place.recent_sources,
    tags: place.tags.map((key) => tagLabel(catalog, key)),
    matched: [],
    missed: [],
    guessed: [],
    mentions: place.mentions,
    updatedAt: place.data_updated_at,
    rank: 0,
  };
}

const ranked = (rows: Row[]) => rows.map((row, index) => ({ ...row, rank: index + 1 }));

/** Xem tự do: chưa có điểm đánh giá nên quán được nhắc nhiều đứng trước, rồi tới gần tâm. */
export function browseRows(places: Place[], area: Area, catalog?: TagCatalog): Row[] {
  const sorted = [...places].sort(
    (a, b) => b.recent_sources - a.recent_sources || (a.distance_m ?? 0) - (b.distance_m ?? 0),
  );
  return ranked(sorted.map((p) => toRow(p, area, catalog)));
}

/** Gợi ý của trợ lý hoặc phiếu: giữ nguyên thứ tự máy chủ đã xếp, nhiều chặng thì nối tiếp. */
export function matchRows(matches: Match[], area: Area, catalog?: TagCatalog): Row[] {
  const seen = new Map<string, Row>();
  for (const match of matches) {
    if (seen.has(match.place.id)) continue;
    seen.set(match.place.id, {
      ...toRow(match.place, area, catalog),
      matched: match.matched,
      missed: match.missing,
      guessed: match.guessed,
    });
  }
  return ranked([...seen.values()]);
}

/** Bỏ dấu để so chữ người dùng gõ. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
}

const KIND_WORDS: Record<Kind, string[]> = {
  restaurant: ["quan an", "nha hang"],
  cafe: ["cafe", "ca phe", "coffee", "quan cafe", "quan ca phe"],
  fuel: ["tram xang", "do xang", "cay xang", "xang"],
  pharmacy: ["hieu thuoc", "nha thuoc", "thuoc"],
  convenience: ["tien loi", "cua hang tien loi"],
};

/** Ô tìm kiếm gõ tên loại ("coffee") thì lọc theo loại thay vì tìm trong tên quán. */
export function queryKind(query: string): Kind | null {
  const wanted = fold(query.trim());
  const found = (Object.keys(KIND_WORDS) as Kind[]).find((k) => KIND_WORDS[k].includes(wanted));
  return found ?? null;
}

export type TicketLine = { key: string; label: string; remove: Criteria };

/** Mỗi điều trong tiêu chí thành một dòng phiếu, kèm tiêu chí sau khi gỡ dòng đó. */
export function criteriaLines(criteria: Criteria, catalog?: TagCatalog): TicketLine[] {
  const lines: TicketLine[] = [];
  for (const level of ["required", "preferred", "excluded"] as const) {
    for (const key of criteria[level]) {
      const prefix = level === "excluded" ? "Không " : level === "required" ? "Phải có " : "";
      lines.push({
        key: `${level}-${key}`,
        label: prefix + tagLabel(catalog, key),
        remove: { ...criteria, [level]: criteria[level].filter((k) => k !== key) },
      });
    }
  }
  if (criteria.arrive_at || criteria.leave_at) {
    const label = criteria.leave_at
      ? `Đi ${criteria.arrive_at ?? "bây giờ"} đến ${criteria.leave_at}`
      : `Đến lúc ${criteria.arrive_at}`;
    lines.push({
      key: "time",
      label,
      remove: { ...criteria, arrive_at: null, leave_at: null, arrive_date: null },
    });
  }
  if (criteria.open_now) {
    lines.push({ key: "open", label: "Chắc chắn đang mở", remove: { ...criteria, open_now: false } });
  }
  if (criteria.name_query) {
    lines.push({ key: "name", label: `Tên có "${criteria.name_query}"`, remove: { ...criteria, name_query: null } });
  }
  return lines;
}
