/** Logic của màn khám phá: vùng tìm, dòng kết quả từ API và những gì ghi lên phiếu. */
import type { VerifySource } from "./field.ts";
import type { TextSearchResult, Place, TagCatalog } from "./api.ts";
import type { Match, ScorePart, Quality } from "./chatApi.ts";
import type { Criteria } from "./criteria.ts";
import { formatDistance } from "./geo.ts";
import { backed, backedFirst } from "./services.ts";
import { distanceBetween, type LatLng } from "./distance.ts";
import type { Mention } from "./mentions.ts";
import { whyAbove } from "./reasons.ts";

export type Kind = "restaurant" | "cafe" | "fuel" | "pharmacy" | "convenience" | "photobooth" | "hospital";

export type Area =
  | { type: "district"; name: string }
  /** pinned: tên chỗ ("Hồ Gươm") mà người dùng đã tự ghim quanh đó. */
  /** from "place" (đang xem một quán) và "centre" (giữa vùng, không ai chọn điểm đó) thì không cắm ghim. */
  | { type: "point"; from: "me" | "pin" | "name" | "place" | "centre"; label: string; at: LatLng; radius: number; pinned?: string };

// Tâm và bán kính là khung gần đúng, không phải ranh giới. Cầu Giấy là khu làm dày trước.
export const DISTRICTS: Record<string, LatLng & { radius: number }> = {
  "Cầu Giấy": { lat: 21.034, lng: 105.79, radius: 2500 },
  "Phố cổ": { lat: 21.0345, lng: 105.851, radius: 900 },
  "Đống Đa": { lat: 21.016, lng: 105.825, radius: 2200 },
  "Hoàn Kiếm": { lat: 21.029, lng: 105.852, radius: 1700 },
  "Ba Đình": { lat: 21.037, lng: 105.827, radius: 2000 },
  "Hai Bà Trưng": { lat: 21.008, lng: 105.855, radius: 2200 },
  "Tây Hồ": { lat: 21.065, lng: 105.822, radius: 2500 },
  "Thanh Xuân": { lat: 20.996, lng: 105.81, radius: 2000 },
  "Long Biên": { lat: 21.045, lng: 105.89, radius: 3000 },
  "Gia Lâm": { lat: 21.02, lng: 105.938, radius: 2800 },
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
  /** Tên điểm đi người dùng đã chọn để đo khoảng cách; null là đo từ điểm đang tìm. */
  from: string | null;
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
  /** Lần gần nhất người quản trị kiểm quán, và biết bằng cách nào. */
  verifiedAt?: string | null;
  verifySource?: VerifySource | null;
  /** Nơi lấy bản ghi: "osm", "overture" hoặc người nhập. */
  source: string;
  origin?: string | null;
  sourceDate?: string | null;
  sourceCount?: number | null;
  rank: number;
  /** Một câu: vì sao quán đứng ở vị trí này. */
  why: string;
  /** Lý do theo gu đã ghi nhớ. */
  because: string[];
  /** Chuyện lượt đánh giá, người tick giống bạn, hoặc số đếm của bảng xếp hạng. */
  notes: string[];
  /** Vì sao quán được vinh danh (chấm phát sáng); trống nếu không. */
  honour?: string;
  /** Điểm quan tâm trên bảng xếp hạng. */
  points?: number;
  ward?: string | null;
  /** Người bạn theo dõi đã đánh giá quán này. */
  friend?: { id: string; name: string };
  /** Quán khác quanh đó, vẽ trên bản đồ nhưng không nằm trong gợi ý. */
  extra?: boolean;
  /** Cách ra điểm của một gợi ý; null khi chỉ xem danh sách. */
  score: { total: number; parts: ScorePart[]; quality?: Quality | null } | null;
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

export function toRow(place: Place, area: Area, catalog: TagCatalog | undefined): Row {
  return {
    id: place.id,
    name: place.name,
    kind: place.category,
    lat: place.lat,
    lng: place.lng,
    address: place.address,
    ward: place.ward,
    isOpen: place.is_open,
    hours: place.opening_hours,
    distance: area.type === "point" ? place.distance_m : null,
    from: null,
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
    verifiedAt: place.verified_at,
    verifySource: place.verify_source,
    source: place.source,
    origin: place.origin,
    sourceDate: place.source_date,
    sourceCount: place.source_count,
    rank: 0,
    why: "",
    because: [],
    notes: [],
    score: null,
  };
}

const ranked = (rows: Row[]) => rows.map((row, index) => ({ ...row, rank: index + 1 }));

// Ít lượt thì điểm bị kéo về mức trung bình, để một đánh giá 5 sao không vượt hàng chục đánh giá.
const PRIOR = { rating: 3.5, weight: 5 };
const score = (p: Place) =>
  ((p.rating ?? 0) * p.review_count + PRIOR.rating * PRIOR.weight) / (p.review_count + PRIOR.weight);

/** Nơi tìm vì cần, không phải vì ngon: đang mở và gần là đủ. */
export const isService = (kind: Kind) => kind === "fuel" || kind === "pharmacy" || kind === "convenience" || kind === "hospital";

const openness = (p: Place) => (p.is_open === true ? 0 : p.is_open === null ? 1 : 2);

/** Vì sao một nơi cần gấp đứng ở đó: giờ mở, rồi mấy nguồn cùng ghi, rồi độ gần. */
function serviceWhy(p: Place): string {
  if (p.is_open === false) return "Đang đóng cửa";
  const open = p.is_open === true ? "Đang mở" : "Chưa rõ giờ mở cửa";
  if (p.category === "hospital") return `${open}, xếp theo độ gần`;
  const by = p.verified_at ? "đã có người kiểm" : p.review_count ? "đã có người đánh giá" : backed(p) ? `${p.source_count} nguồn cùng ghi` : "mới một nguồn ghi";
  return `${open}, ${by}`;
}

function serviceRows(places: Place[], area: Area, catalog?: TagCatalog): Row[] {
  const near = [...places].sort((a, b) => (a.distance_m ?? 0) - (b.distance_m ?? 0));
  const sorted = backedFirst(near).sort((a, b) => openness(a) - openness(b));
  return ranked(sorted.map((p) => ({ ...toRow(p, area, catalog), why: serviceWhy(p) })));
}

/** Xem tự do: điểm đánh giá, rồi quán được nhắc nhiều, rồi tới gần tâm. */
export function browseRows(places: Place[], area: Area, catalog?: TagCatalog): Row[] {
  if (places.length && places.every((p) => isService(p.category))) return serviceRows(places, area, catalog);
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
            : `Chưa có đánh giá, xếp theo độ gần: cách ${centreName(area)} ${formatDistance(p.distance_m)}`,
    })),
  );
}

/** Kết quả ô tìm: giữ đúng thứ tự máy chủ đã xếp. */
export function searchRows(result: Pick<TextSearchResult, "places" | "why" | "center">, area: Area, catalog?: TagCatalog): Row[] {
  const from = result.center?.label ?? centreName(area);
  return ranked(
    result.places.map((p) => {
      const row = toRow(p, area, catalog);
      const far = p.distance_m === null ? "" : `cách ${from} ${formatDistance(p.distance_m)}`;
      const why = [result.why[p.id], far].filter(Boolean).join(", ");
      return {
        ...row,
        // Hỏi "gần X" thì khoảng cách tính từ X, kể cả khi đang xem cả quận.
        distance: result.center ? p.distance_m : row.distance,
        why: why.charAt(0).toUpperCase() + why.slice(1),
      };
    }),
  );
}

/** Chỗ người dùng nói là đi từ đó: vị trí của họ hoặc một địa chỉ họ gõ. */
export type Start = { label: string; at: LatLng };

/** Người dùng đã nói đi từ đâu thì khoảng cách tính từ đó; chưa nói thì giữ khoảng cách tới điểm đang tìm. */
export function measuredFrom(rows: Row[], start: Start | null): Row[] {
  if (!start) return rows;
  return rows.map((row) => ({ ...row, distance: distanceBetween(start.at, row), from: start.label }));
}

/** Gọi điểm đang tìm bằng tên người dùng hiểu được. */
export function centreName(area: Area): string {
  if (area.type === "district") return `giữa ${area.name}`;
  return area.from === "me" ? "chỗ bạn" : area.from === "pin" ? "ghim" : area.label;
}

export const NO_REVIEWS = "Chưa có lượt đánh giá";

/** Lý do theo đánh giá: bao nhiêu lượt, và người tick giống bạn chấm cao bao nhiêu phần. */
export function reviewNotes({ place, peers }: Pick<Match, "place" | "peers">): string[] {
  // Số lượt và số sao đã nằm ngay cạnh tên quán; chỉ phải nói khi chưa có lượt nào.
  if (!place.review_count) return [NO_REVIEWS];
  const notes: string[] = [];
  if (!peers) return notes;
  const what = peers.tags.length ? ` (${peers.tags.join(", ")})` : "";
  if (!peers.count) notes.push("Chưa có ai tick giống bạn đánh giá quán này");
  else if (peers.percent === null) notes.push(`Mới ${peers.count} người tick giống bạn${what} đánh giá, chưa đủ để tính %`);
  else notes.push(`${peers.percent}% người tick giống bạn${what} chấm từ 4 sao (${peers.good}/${peers.count})`);
  return notes;
}

const CITY_TAIL = /[,\s]*(?:thành phố |tp\.? ?)?(?:hà nội|ha ?noi)(?:\s*\d{5,6})?(?:\s*,\s*(?:việt nam|vietnam))?\s*$/i;

/** Một đoạn địa chỉ chỉ là đơn vị hành chính: phường, xã cũ, quận, huyện. */
const OLD_UNIT = /^(?:(?:phường|p\.|xã|thị trấn|quận|q\.|huyện|h\.) ?\S.*|(?:cau giay|đống đa|ba đình|hoàn kiếm|hai bà trưng|thanh xuân|tây hồ|long biên|gia lâm|cầu giấy))$/i;

/** Địa chỉ tới phường và thành phố (cấp quận đã bỏ từ 07/2025). Thiếu số nhà thì nói thiếu. */
export function fullAddress(address: string | null, ward?: string | null): string {
  const raw = address?.replace(/[,;]?\s*phone\s*:.*$/i, "").replace(CITY_TAIL, "").trim();
  const name = ward?.replace(/^(?:phường|xã) /i, "").toLowerCase();
  const names = (part: string) => !!name && new RegExp(`^(?:phường|p\\.|xã) ?${name}$`, "i").test(part);
  // Biết phường mới rồi thì bỏ phường cũ và cấp quận ghi trong địa chỉ, kẻo một dòng hai đơn vị.
  const parts = raw?.split(",").map((p) => p.trim()).filter(Boolean) ?? [];
  const kept = ward ? parts.filter((p, i) => i === 0 || names(p) || !OLD_UNIT.test(p)) : parts;
  const street = kept.join(", ");
  const said = kept.some(names);
  return [street || "Chưa có số nhà, tên đường", said ? null : ward, "Hà Nội"].filter(Boolean).join(", ");
}

/** Dòng chữ nghiêng cạnh ghim: điều đáng nói nhất mà dữ liệu thật có. */
export function pinReason(row: Row): string {
  if (row.friend) return `${row.friend.name} đã chấm`;
  if (row.honour) return "được nhiều người chấm cao";
  if (row.rating !== null) return `${row.rating.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} sao · ${row.reviews} lượt`;
  if (row.matched.length) return `hợp: ${row.matched[0]}${row.guessed.includes(row.matched[0]) ? " (đoán)" : ""}`;
  if (row.sources) return `${row.sources} nguồn nhắc tới`;
  return "chưa có sao";
}

/** Quán người mình theo dõi đã đánh giá: giữ thứ tự mới nhất trước. */
export function friendRows(
  found: { place: Place; who: { id: string; name: string } }[],
  area: Area,
  catalog?: TagCatalog,
): Row[] {
  return ranked(found.map((f) => ({ ...toRow(f.place, area, catalog), distance: null, why: "", friend: f.who })));
}

export type TopEntry = { place: Place; score: number; views: number; directions: number; good_reviews: number };

/** Bảng xếp hạng: giữ thứ tự máy chủ, nói rõ điểm đến từ đâu. */
export function topRows(entries: TopEntry[], area: Area, catalog?: TagCatalog): Row[] {
  return ranked(
    entries.map((e) => {
      const counted = [
        [e.views, "lượt xem"],
        [e.directions, "lượt hỏi đường"],
        [e.good_reviews, "đánh giá từ 4 sao"],
      ] as const;
      return {
        ...toRow(e.place, area, catalog),
        distance: null,
        why: counted.filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(", "),
        points: e.score,
      };
    }),
  );
}

export type BestEntry = { place: Place; good: number; reviews: number; average: number };

/** Quán muốn đi, đã đi hoặc có ghi chú: mỗi quán một dòng, không xếp hạng, không giải thích thêm. */
export function keptRows(places: Place[], area: Area, catalog?: TagCatalog): Row[] {
  const once = [...new Map(places.map((p) => [p.id, p])).values()];
  return ranked(once.map((p) => ({ ...toRow(p, area, catalog), why: "" })));
}

/** Quán đang được nhiều người chấm cao: nói rõ vì sao được vinh danh. */
export function bestRows(entries: BestEntry[], area: Area, catalog?: TagCatalog): Row[] {
  return entries.map((e, i) => ({
    ...toRow(e.place, area, catalog),
    distance: null,
    rank: 2000 + i,
    extra: true,
    why: "",
    honour: honourLine(e),
  }));
}

function honourLine({ good, reviews, average }: BestEntry): string {
  const stars = average.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  return `Được vinh danh: ${good}/${reviews} người chấm từ 4 sao, trung bình ${stars} trong 30 ngày`;
}

/** Quán được vinh danh đang nằm trong danh sách thì danh sách cũng nói điều đó. */
export function withHonours(rows: Row[], honoured: Row[]): Row[] {
  if (!honoured.length) return rows;
  const lines = new Map(honoured.map((r) => [r.id, r.honour]));
  return rows.map((row) => (lines.has(row.id) ? { ...row, honour: lines.get(row.id) } : row));
}

/** Quán khác quanh gợi ý: xếp sau mọi gợi ý, chỉ để người dùng tham khảo. */
export function otherRows(places: Place[], picked: Row[], area: Area, catalog?: TagCatalog): Row[] {
  const taken = new Set(picked.map((r) => r.id));
  return browseRows(places.filter((p) => !taken.has(p.id)), area, catalog).map((row, i) => ({ ...row, rank: 1000 + i, extra: true, why: "" }));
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
      notes: reviewNotes(match),
      score: { total: Math.round(match.score * 100), parts: match.breakdown, quality: match.quality },
    });
  }
  const rows = ranked([...seen.values()]);
  const byId = new Map(matches.map((m) => [m.place.id, m]));
  return rows.map((row, i) => {
    const next = rows[i + 1] && byId.get(rows[i + 1].id);
    const mine = byId.get(row.id)!;
    // Kế hoạch nhiều chặng: chỉ so hai quán cùng loại.
    return { ...row, why: whyAbove(mine, next && next.place.category === mine.place.category ? next : undefined, i + 2, centreName(area)) };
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
  photobooth: ["photobooth", "photo booth", "booth", "chup anh"],
  hospital: ["benh vien"],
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
