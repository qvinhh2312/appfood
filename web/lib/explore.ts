/** Logic của màn khám phá: vùng tìm, dòng kết quả từ API và những gì ghi lên phiếu. */
import type { Place, TagCatalog } from "./api.ts";
import type { Match, ScorePart } from "./chatApi.ts";
import type { Criteria } from "./criteria.ts";
import { formatDistance } from "./geo.ts";
import { distanceBetween, type LatLng } from "./distance.ts";
import type { Mention } from "./mentions.ts";
import { whyAbove } from "./reasons.ts";

export type Kind = "restaurant" | "cafe" | "fuel" | "pharmacy" | "convenience";

export type Area =
  | { type: "district"; name: string }
  /** pinned: tên chỗ ("Hồ Gươm") mà người dùng đã tự ghim quanh đó. */
  | { type: "point"; from: "me" | "pin" | "name"; label: string; at: LatLng; radius: number; pinned?: string };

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
  /** Cách bạn hoặc cách tâm vùng; null khi đang xem cả khu mà chưa biết vị trí của bạn. */
  distance: number | null;
  fromMe: boolean;
  rating: number | null;
  reviews: number;
  cover: string | null;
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
  /** Một câu: vì sao quán đứng ở vị trí này. */
  why: string;
  /** Lý do theo gu đã ghi nhớ. */
  because: string[];
  /** Cách ra điểm của một gợi ý; null khi chỉ xem danh sách. */
  score: { total: number; parts: ScorePart[] } | null;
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
    fromMe: false,
    rating: place.rating,
    reviews: place.review_count,
    cover: place.cover,
    sources: place.recent_sources,
    tags: [...new Set([...place.tags, ...Object.keys(place.review_tags)])].map((key) => tagLabel(catalog, key)),
    matched: [],
    missed: [],
    guessed: [],
    mentions: place.mentions,
    updatedAt: place.data_updated_at,
    rank: 0,
    why: "",
    because: [],
    score: null,
  };
}

const ranked = (rows: Row[]) => rows.map((row, index) => ({ ...row, rank: index + 1 }));

// Ít lượt thì điểm bị kéo về mức trung bình, để một đánh giá 5 sao không vượt hàng chục đánh giá.
const PRIOR = { rating: 3.5, weight: 5 };
const score = (p: Place) =>
  ((p.rating ?? 0) * p.review_count + PRIOR.rating * PRIOR.weight) / (p.review_count + PRIOR.weight);

/** Xem tự do: điểm đánh giá, rồi quán được nhắc nhiều, rồi tới gần tâm. */
export function browseRows(places: Place[], area: Area, catalog?: TagCatalog): Row[] {
  const sorted = [...places].sort(
    (a, b) => score(b) - score(a) || b.recent_sources - a.recent_sources || (a.distance_m ?? 0) - (b.distance_m ?? 0),
  );
  return ranked(
    sorted.map((p) => ({
      ...toRow(p, area, catalog),
      why: p.review_count
        ? "Xếp theo điểm đánh giá trong app"
        : p.recent_sources
          ? `Xếp theo ${p.recent_sources} nguồn nhắc tới trong 30 ngày`
          : p.distance_m === null
            ? "Chưa có đánh giá hay lượt nhắc"
            : `Chưa có đánh giá, xếp theo độ gần: cách tâm ${formatDistance(p.distance_m)}`,
    })),
  );
}

/** Biết vị trí thật thì khoảng cách tính từ chỗ bạn đứng, không phải từ tâm vùng. */
export function fromMe(rows: Row[], me: LatLng | null): Row[] {
  if (!me) return rows;
  return rows.map((row) => ({ ...row, distance: distanceBetween(me, row), fromMe: true }));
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
      because: match.because ?? [],
      score: { total: Math.round(match.score * 100), parts: match.breakdown },
    });
  }
  const rows = ranked([...seen.values()]);
  const byId = new Map(matches.map((m) => [m.place.id, m]));
  return rows.map((row, i) => {
    const next = rows[i + 1] && byId.get(rows[i + 1].id);
    const mine = byId.get(row.id)!;
    // Kế hoạch nhiều chặng: chỉ so hai quán cùng loại.
    return { ...row, why: whyAbove(mine, next && next.place.category === mine.place.category ? next : undefined, i + 2) };
  });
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
