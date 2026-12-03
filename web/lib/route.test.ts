import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDuration, progress, type Route } from "./route.ts";

// Đường thẳng đi về phía bắc, mỗi đoạn chừng 111 m.
const route: Route = {
  distance_m: 333,
  duration_s: 90,
  points: [[105.8, 21.0], [105.8, 21.001], [105.8, 21.002], [105.8, 21.003]],
  steps: [
    { text: "Đi về phía bắc", distance_m: 222, at: [105.8, 21.0] },
    { text: "Rẽ phải", distance_m: 111, at: [105.8, 21.002] },
    { text: "Đến nơi", distance_m: 0, at: [105.8, 21.003] },
  ],
};

test("đi tới đâu thì chỉ dẫn kế tiếp và quãng còn lại theo tới đó", () => {
  const start = progress(route, { lat: 21.0, lng: 105.8 });
  assert.equal(start.next, 1);
  assert.ok(Math.abs(start.remaining_m - 334) < 5);
  const later = progress(route, { lat: 21.002, lng: 105.8 });
  assert.equal(later.next, 2);
  assert.ok(later.remaining_m < 120);
});

test("lệch khỏi tuyến thì khoảng lệch lớn", () => {
  assert.ok(progress(route, { lat: 21.001, lng: 105.802 }).off > 150);
});

test("thời gian ghi gọn", () => {
  assert.equal(formatDuration(20), "1 phút");
  assert.equal(formatDuration(3720), "1 giờ 2 phút");
});
