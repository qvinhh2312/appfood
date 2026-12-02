import assert from "node:assert/strict";
import { test } from "node:test";
import { circleRing, distanceM, parseLatLng } from "./geo.ts";
import { addArea, MAX_AREAS, normalize, type SavedArea } from "./history.ts";

const DAY = 86_400_000;
const NOW = 1000 * DAY;
const saved = (id: string, at: number, pinned = false): SavedArea => ({
  id, at, pinned, lat: 21, lng: 105.8, radius: 2000, label: id,
});

test("vùng ghim lên đầu, vùng cũ hết hạn trừ khi được ghim", () => {
  const result = normalize(
    [saved("moi", NOW), saved("cu", NOW - 181 * DAY), saved("ghim", NOW - 300 * DAY, true)],
    NOW,
  );
  assert.deepEqual(result.map((a) => a.id), ["ghim", "moi"]);
});

test("tìm lại cùng vùng thì không tạo dòng mới và giữ trạng thái ghim", () => {
  const result = addArea([saved("a", NOW - DAY, true)], saved("x", 0), "nhãn mới", NOW);
  assert.equal(result.length, 1);
  assert.deepEqual([result[0].id, result[0].pinned, result[0].label], ["a", true, "nhãn mới"]);
});

test("giữ tối đa 50 vùng", () => {
  let areas: SavedArea[] = [];
  for (let i = 0; i < 60; i++) {
    areas = addArea(areas, { lat: 21 + i / 100, lng: 105.8, radius: 2000 }, `${i}`, NOW + i);
  }
  assert.equal(areas.length, MAX_AREAS);
  assert.equal(areas[0].label, "59");
});

test("đường tròn đúng bán kính", () => {
  const center = { lat: 21.03, lng: 105.8 };
  for (const [lng, lat] of circleRing(center, 2000)) {
    assert.ok(Math.abs(distanceM(center, { lat, lng }) - 2000) < 10);
  }
});

test("đọc toạ độ nhập tay", () => {
  assert.deepEqual(parseLatLng(" 21.0368, 105.7826 "), { lat: 21.0368, lng: 105.7826 });
  assert.equal(parseLatLng("105.7826, 21.0368"), null);
  assert.equal(parseLatLng("21.0368"), null);
});
