/** Nói bằng lời vì sao một gợi ý đứng ở vị trí của nó, từ đúng các thành phần điểm máy chủ tính. */
import type { Match, ScorePart } from "./chatApi.ts";

const BETTER: Record<string, string> = {
  match: "khớp điều bạn cần hơn",
  quality: "được đánh giá tốt hơn theo điều bạn cần",
  trust: "dữ liệu đáng tin hơn",
  popularity: "được nhắc nhiều hơn",
};

function fit(match: Match): string {
  const wanted = match.matched.length + match.missing.length;
  const parts = wanted ? [`Khớp ${match.matched.length}/${wanted} điều bạn cần`] : [];
  if (match.place.review_count) parts.push(`${match.place.rating} sao từ ${match.place.review_count} đánh giá`);
  const text = parts.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const weighted = (parts: ScorePart[], key: string) => {
  const part = parts.find((p) => p.key === key);
  return part ? part.value * part.weight : 0;
};

/** `next` là quán ngay dưới (hạng `rank`); không có thì chỉ nói quán này khớp gì. */
export function whyAbove(match: Match, next: Match | undefined, rank: number, centre = "điểm đang tìm"): string {
  const base = fit(match);
  const said = base ? `${base}. ` : "";
  if (!next) return said.trim();
  const gains = match.breakdown
    .map((p) => ({ key: p.key, gain: p.value * p.weight - weighted(next.breakdown, p.key) }))
    .filter((g) => g.gain > 0.005)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 2)
    // "Gần hơn" phải nói gần cái gì: người dùng có thể đang đo km từ một chỗ khác.
    .map((g) => (g.key === "near" ? `gần ${centre} hơn` : BETTER[g.key]));
  const compare = gains.length ? `Đứng trên quán số ${rank} vì ${gains.join(" và ")}` : `Gần như ngang quán số ${rank}`;
  return `${said}${compare}.`;
}

/** "khớp điều bạn cần 62%, dữ liệu đáng tin 23%, gần chỗ bạn tìm 15%" */
export function weights(parts: ScorePart[]): string {
  return [...parts]
    .sort((a, b) => b.weight - a.weight)
    .map((p) => `${p.label.charAt(0).toLowerCase()}${p.label.slice(1)} ${Math.round(p.weight * 100)}%`)
    .join(", ");
}
