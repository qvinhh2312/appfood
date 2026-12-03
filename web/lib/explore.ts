/** Logic của màn khám phá: loại địa điểm, mức nổi bật, lọc theo vùng và phiếu của người dùng. */
import { distanceBetween, type LatLng } from "./distance.ts";

export type Kind = "restaurant" | "cafe" | "fuel" | "pharmacy" | "convenience";

export type Spot = {
  id: string;
  name: string;
  kind: Kind;
  lat: number;
  lng: number;
  district: string;
  address: string;
  /** null khi chưa có đánh giá: không vẽ sao. */
  rating: number | null;
  reviews: number;
  isOpen: boolean | null;
  hours: string | null;
  price: string | null;
  tags: string[];
};

export type Area =
  | { type: "district"; name: string }
  | { type: "point"; label: string; at: LatLng; radius: number };

export type Filters = { area: Area; kinds: Kind[]; wishes: string[]; query: string };

export type Row = Spot & {
  rank: number;
  /** null khi chưa biết người dùng ở đâu và chưa ghim điểm nào. */
  distance: number | null;
  matched: string[];
  /** Điều trong phiếu mà quán này chưa thấy có. */
  missed: string[];
  prominence: number;
};

// Điểm ít lượt bị kéo về trung bình, để 2 lượt 5 sao không đứng trên 400 lượt 4,6 sao.
const PRIOR_RATING = 4.0;
const PRIOR_COUNT = 50;

export function prominence(rating: number | null, reviews: number): number {
  if (rating === null || reviews === 0) return 0;
  const adjusted = (rating * reviews + PRIOR_RATING * PRIOR_COUNT) / (reviews + PRIOR_COUNT);
  return adjusted + 0.15 * Math.log10(reviews + 1);
}

/** Bỏ dấu để "pho" tìm ra "Phở". */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase();
}

// Đã chọn món thì quán không bán món đó không phải gợi ý.
export const DISHES = ["Lẩu", "Phở", "Bún chả", "Cơm tấm", "Ốc"];

// Người ta gõ tên loại nhiều kiểu, không chỉ tên quán.
const KIND_WORDS: Record<Kind, string> = {
  restaurant: "quán ăn, nhà hàng",
  cafe: "cafe, cà phê, coffee, quán cafe",
  fuel: "trạm xăng, đổ xăng, cây xăng",
  pharmacy: "hiệu thuốc, nhà thuốc",
  convenience: "tiện lợi, cửa hàng",
};
// Xa hơn mức này thì người dùng đang ở ngoài vùng có dữ liệu, ghi khoảng cách chỉ gây rối.
const FAR_METERS = 50_000;

function found(spot: Spot, query: string): boolean {
  const words = fold([spot.name, KIND_WORDS[spot.kind], ...spot.tags].join(" | "));
  // Bỏ chữ "Phố", "Đường" trong địa chỉ, nếu không gõ "pho" sẽ ra cả hiệu thuốc.
  const street = fold(spot.address).replace(/\b(pho|duong) /g, "");
  return words.includes(query) || street.includes(query.replace(/^(pho|duong) (?=\S)/, ""));
}

export function explore(spots: Spot[], filters: Filters, me: LatLng | null): Row[] {
  const { area, kinds, wishes } = filters;
  const center = area.type === "point" ? area.at : me;
  const query = fold(filters.query.trim());
  const dishes = wishes.filter((w) => DISHES.includes(w));

  return spots
    .filter((spot) =>
      area.type === "district" ? spot.district === area.name : distanceBetween(area.at, spot) <= area.radius,
    )
    .map((spot) => {
      const distance = center ? distanceBetween(center, spot) : null;
      return {
        ...spot,
        rank: 0,
        distance: distance !== null && distance < FAR_METERS ? distance : null,
        matched: wishes.filter((w) => spot.tags.includes(w)),
        missed: wishes.filter((w) => !spot.tags.includes(w)),
        prominence: prominence(spot.rating, spot.reviews),
      };
    })
    .filter((row) => !kinds.length || kinds.includes(row.kind))
    .filter((row) => !dishes.length || dishes.some((d) => row.tags.includes(d)))
    .filter((row) => !query || found(row, query))
    .sort(
      (a, b) =>
        b.matched.length - a.matched.length ||
        b.prominence - a.prominence ||
        (a.distance ?? 0) - (b.distance ?? 0),
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function ratingText(spot: Pick<Spot, "rating" | "reviews">): string {
  if (spot.rating === null) return "Chưa có đánh giá";
  return `${spot.rating.toFixed(1).replace(".", ",")} sao, ${spot.reviews} lượt`;
}
