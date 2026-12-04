/** Xếp ghim trên màn hình sao cho chữ không đè nhau: huy hiệu có chữ bên phải hoặc trái, chật thì
    chỉ còn huy hiệu, rồi chấm; chấm cũng đè thì gộp vào ghim hạng cao hơn ("+N"). */

/** big: true là gợi ý (được ghi chữ), false là quán tham khảo (chỉ chấm), bỏ trống thì theo hạng. */
export type Candidate = { id: string; x: number; y: number; rank: number; big?: boolean };
export type Tier = "right" | "left" | "icon" | "dot";
export type Pin = { id: string; tier: Tier; hidden: string[] };

/** Đường kính huy hiệu, chấm và bề ngang phần chữ (px). */
export const MEDAL = 32;
export const DOT = 12;
export const LABEL = 116;
/** Chữ cạnh huy hiệu: tên tối đa hai dòng và một dòng nghiêng, cao hơn huy hiệu. */
export const LABEL_HEIGHT = 44;
const LABELLED = 8;
const MEDALS = 12;
const GAP = 2;
/** Chấm cách nhau thưa hơn, để vùng đông không thành một mảng đặc. */
const LOOSE = 12;

type Box = { left: number; right: number; top: number; bottom: number };

function box({ x, y }: Candidate, tier: Tier): Box {
  const size = tier === "dot" ? DOT : MEDAL;
  const half = size / 2;
  const tall = (tier === "left" || tier === "right" ? LABEL_HEIGHT : size) / 2;
  return {
    left: x - half - (tier === "left" ? LABEL : 0),
    right: x + half + (tier === "right" ? LABEL : 0),
    top: y - tall,
    bottom: y + tall,
  };
}

const overlaps = (a: Box, b: Box, gap = GAP) =>
  a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

export function layoutPins(
  candidates: Candidate[],
  selectedId: string | null = null,
  /** Biểu tượng người ở vị trí của bạn: ghim to không được che nó. */
  me: { x: number; y: number } | null = null,
  /** Biển ghim (mũi cắm ở điểm này): ghim to cũng chừa ra. */
  flag: { x: number; y: number } | null = null,
  /** Mép phải và mép trái của phần bản đồ nhìn thấy: chữ không được tràn ra ngoài. */
  width = Infinity,
  start = 0,
): Pin[] {
  const kept: Box[] = [];
  if (me) kept.push({ left: me.x - 14, right: me.x + 14, top: me.y - 14, bottom: me.y + 14 });
  if (flag) kept.push({ left: flag.x - 18, right: flag.x + 18, top: flag.y - 36, bottom: flag.y });
  const order = [...candidates].sort(
    (a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) || a.rank - b.rank,
  );
  const placed: { pin: Pin; box: Box }[] = [];
  const put = (candidate: Candidate, tier: Tier) =>
    placed.push({ pin: { id: candidate.id, tier, hidden: [] }, box: box(candidate, tier) });
  const fits = (candidate: Candidate, tier: Tier) => {
    const mine = box(candidate, tier);
    if (placed.some((p) => overlaps(p.box, mine, tier === "dot" && p.pin.tier === "dot" ? LOOSE : GAP))) return false;
    if (candidate.id === selectedId) return true;
    if ((tier === "right" && mine.right > width - 4) || (tier === "left" && mine.left < start + 4)) return false;
    return tier === "dot" || !kept.some((k) => overlaps(k, mine));
  };
  // Lượt đầu xếp ghim to trên cả khung, để chấm đặt trước không chiếm chỗ của chữ.
  const left: Candidate[] = [];
  let labelled = 0;
  for (const candidate of order) {
    const selected = candidate.id === selectedId;
    const wanted: Tier[] = [];
    if (selected || (candidate.big !== false && labelled < LABELLED)) wanted.push("right", "left");
    if (selected || (candidate.big !== false && placed.length < MEDALS)) wanted.push("icon");
    const tier = wanted.find((t) => fits(candidate, t));
    if (!tier) left.push(candidate);
    else {
      put(candidate, tier);
      if (tier !== "icon") labelled += 1;
    }
  }
  for (const candidate of left) {
    if (fits(candidate, "dot")) put(candidate, "dot");
    else {
      const mine = box(candidate, "dot");
      // Gộp vào ghim đang đè lên; không đè ai (chỉ vướng chỗ chừa) thì vẫn vẽ chấm.
      const host = placed.find((p) => overlaps(p.box, mine, LOOSE));
      if (host) host.pin.hidden.push(candidate.id);
      else put(candidate, "dot");
    }
  }
  return placed.map((p) => p.pin);
}
