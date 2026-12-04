/** Biểu tượng 3D (Fluent Emoji, giấy phép MIT) chọn theo loại và tên quán. Chỉ để trang trí:
    không phải khẳng định quán bán món đó, tên và loại bằng chữ mới là thông tin. */
import { fold, type Kind } from "./explore.ts";

const DISHES: Record<"restaurant" | "cafe", [string, RegExp][]> = {
  restaurant: [
    ["hotpot", /\b(lau|hotpot)\b/],
    ["grill", /\b(nuong|bbq|grill)\b/],
    ["sushi", /\b(sushi|sashimi|nhat ban)\b/],
    ["pizza", /\bpizza\b/],
    ["burger", /\bburger\b/],
    ["bread", /\bbanh (mi|my)\b/],
    ["bowl", /\b(pho|bun|mien|mi|my|chao|ramen)\b/],
    ["rice", /\bcom\b/],
    ["chicken", /\b(ga|chicken)\b/],
    ["seafood", /\b(hai san|oc|cua|tom|seafood)\b/],
    ["veggie", /\b(chay|vegan|vegetarian)\b/],
    ["beer", /\b(bia|beer|nhau)\b/],
    ["sweet", /\b(che|kem|ngot)\b/],
  ],
  cafe: [
    ["boba", /\b(tra sua|milk ?tea|boba)\b/],
    ["bakery", /\b(bakery|banh ngot|tiem banh|cake)\b/],
    ["beer", /\b(pub|bar|beer)\b/],
    ["sweet", /\b(kem|gelato|che)\b/],
  ],
};

export function iconKey(kind: Kind, name: string): string {
  const text = fold(name);
  const dishes = kind === "restaurant" || kind === "cafe" ? DISHES[kind] : [];
  return dishes.find(([, words]) => words.test(text))?.[0] ?? kind;
}

export const icon3d = (key: string) => `/icons3d/${key}.webp`;
