/** Xếp ghim trên màn hình sao cho không đè nhau: quán thấp hơn gộp vào biển cao hơn ("+N"). */

export type Candidate = { id: string; x: number; y: number; rank: number };
export type Tier = "sign" | "badge";
export type Pin = { id: string; tier: Tier; hidden: string[] };

export const SIZE: Record<Tier, { width: number; height: number }> = {
  sign: { width: 156, height: 52 },
  badge: { width: 66, height: 44 },
};
const SIGN_RANKS = 3;
const GAP = 4;

type Box = { left: number; right: number; top: number; bottom: number };

function box({ x, y }: Candidate, tier: Tier): Box {
  const { width, height } = SIZE[tier];
  return { left: x - width / 2, right: x + width / 2, top: y - height, bottom: y };
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.right + GAP &&
  b.left < a.right + GAP &&
  a.top < b.bottom + GAP &&
  b.top < a.bottom + GAP;

export function layoutPins(
  candidates: Candidate[],
  selectedId: string | null = null,
  /** Chấm vị trí của bạn: biển to không được che nó. */
  me: { x: number; y: number } | null = null,
): Pin[] {
  const dot: Box | null = me && { left: me.x - 14, right: me.x + 14, top: me.y - 14, bottom: me.y + 14 };
  const order = [...candidates].sort(
    (a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) || a.rank - b.rank,
  );
  const placed: { pin: Pin; box: Box }[] = [];
  for (const candidate of order) {
    const wanted: Tier[] =
      candidate.id === selectedId || candidate.rank <= SIGN_RANKS ? ["sign", "badge"] : ["badge"];
    const tier = wanted.find(
      (t) =>
        !placed.some((p) => overlaps(p.box, box(candidate, t))) &&
        !(t === "sign" && candidate.id !== selectedId && dot && overlaps(dot, box(candidate, t))),
    );
    if (tier) {
      placed.push({ pin: { id: candidate.id, tier, hidden: [] }, box: box(candidate, tier) });
    } else {
      const host = placed.find((p) => overlaps(p.box, box(candidate, "badge")))!;
      host.pin.hidden.push(candidate.id);
    }
  }
  return placed.map((p) => p.pin);
}
