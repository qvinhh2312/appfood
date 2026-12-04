/** Người tìm chạm gì trong kết quả, để đo ô tìm có giúp được không (không cần biết họ là ai). */
import { API } from "./api.ts";

export type Touch = "open" | "directions" | "save" | "been" | "share" | "dismiss";
export type Shown = { id?: string | null; places: string[] };

/** Quán nào do lượt tìm nào đưa ra; quán nằm trong nhiều lượt thì tính cho lượt đầu. */
export function attributed(searches: Shown[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const { id, places } of searches) {
    if (!id) continue;
    for (const place of places) if (!found.has(place)) found.set(place, id);
  }
  return found;
}

/** Gõ tiếp hoặc xoá bớt câu trước thì lượt trước chỉ là gõ dở. */
export const halfTyped = (before: string, now: string) => before !== now && (now.startsWith(before) || before.startsWith(now));

let onScreen = new Map<string, string>();
export function showing(searches: Shown[]) {
  onScreen = attributed(searches);
}

/** Chỉ gửi khi quán đang nằm trong một kết quả tìm; không gửi được cũng không chặn ai. */
export function logTouch(placeId: string, kind: Touch) {
  const search = onScreen.get(placeId);
  if (!search) return;
  void fetch(`${API}/search/${search}/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ place_id: placeId, kind }),
    keepalive: true,
  }).catch(() => {});
}
