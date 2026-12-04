import assert from "node:assert/strict";
import { test } from "node:test";
import type { Match } from "./chatApi.ts";
import { weights, whyAbove } from "./reasons.ts";

const match = (fit: number, near: number, matched: string[]) =>
  ({
    place: { distance_m: 320, review_count: 0, rating: null },
    matched,
    missing: ["Sôi động"],
    breakdown: [
      { key: "match", label: "Khớp điều bạn cần", value: fit, weight: 0.8 },
      { key: "near", label: "Gần chỗ bạn tìm", value: near, weight: 0.2 },
    ],
  }) as unknown as Match;

test("nói quán đứng trên nhờ thành phần nào", () => {
  const why = whyAbove(match(1, 0.5, ["Rooftop"]), match(0.5, 0.5, []), 2);
  assert.equal(why, "Khớp 1/2 điều bạn cần. Đứng trên quán số 2 vì khớp điều bạn cần hơn.");
});

test("ngang điểm thì nói là gần như ngang, quán cuối không so", () => {
  assert.match(whyAbove(match(1, 0.5, []), match(1, 0.5, []), 3), /Gần như ngang quán số 3/);
  assert.doesNotMatch(whyAbove(match(1, 0.5, []), undefined, 6), /số 6/);
});

test("gần hơn thì nói gần cái gì, không lặp lại khoảng cách", () => {
  const why = whyAbove(match(1, 1, []), match(1, 0.2, []), 2, "ghim");
  assert.equal(why, "Khớp 0/1 điều bạn cần. Đứng trên quán số 2 vì gần ghim hơn.");
});

test("trọng số ghi từ nặng tới nhẹ", () => {
  assert.equal(weights(match(1, 1, []).breakdown), "khớp điều bạn cần 80%, gần chỗ bạn tìm 20%");
});
