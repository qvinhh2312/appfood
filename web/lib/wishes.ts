/** Đọc câu người dùng tự gõ ra loại quán và tiêu chí, để họ tự tìm mà không cần trợ lý. */
import type { TagCatalog } from "./api.ts";
import { fold } from "./explore.ts";

export type Wishes = { category: "restaurant" | "cafe" | null; preferred: string[] };

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (text: string, phrase: string) => new RegExp(`(^|[^a-z0-9])${escape(phrase)}($|[^a-z0-9])`).test(text);
const CAFE = ["cafe", "ca phe", "coffee"];
// Chữ "ăn" bỏ dấu trùng quá nhiều từ khác, nên so có dấu.
const MEAL = /(^|\s)(ăn|nhà hàng|nhậu)($|[\s,.!?])/;

export function wishes(text: string, catalog: TagCatalog | undefined): Wishes {
  const plain = fold(text);
  const found = (["cafe", "restaurant"] as const).map((kind) => ({
    kind,
    keys: (catalog?.[kind] ?? [])
      .flatMap((group) => group.tags)
      // Nhãn quá ngắn ("1", "2") sẽ khớp nhầm số trong câu.
      .filter((tag) => tag.label.length > 2 && word(plain, fold(tag.label)))
      .map((tag) => tag.key),
  }));
  const category: Wishes["category"] = CAFE.some((w) => word(plain, w))
    ? "cafe"
    : MEAL.test(text.toLowerCase().normalize("NFC"))
      ? "restaurant"
      : ([...found].sort((a, b) => b.keys.length - a.keys.length).find((f) => f.keys.length)?.kind ?? null);
  const preferred = found.find((f) => f.kind === category)?.keys ?? [];
  // "Nhậu" không nằm trong nhãn "Đi nhậu, có bia" theo cụm, nên nhận riêng.
  const drinking = category === "restaurant" && /(^|\s)(nhậu|lai rai)($|[\s,.!?])/.test(text.toLowerCase().normalize("NFC"));
  const known = (catalog?.restaurant ?? []).some((group) => group.tags.some((tag) => tag.key === "nhau"));
  return { category, preferred: drinking && known && !preferred.includes("nhau") ? ["nhau", ...preferred] : preferred };
}
