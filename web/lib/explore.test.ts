import assert from "node:assert/strict";
import { test } from "node:test";
import type { Place } from "./api.ts";
import { emptyCriteria } from "./criteria.ts";
import { browseRows, criteriaLines, fold, fromMe, queryKind, type Area } from "./explore.ts";
import { layoutPins } from "./pins.ts";

const place = (id: string, distance: number, sources: number): Place => ({
  id,
  name: id,
  category: "cafe",
  sub_tags: [],
  tags: ["rooftop"],
  lat: 21,
  lng: 105.8,
  address: null,
  distance_m: distance,
  is_open: null,
  opening_hours: null,
  source: "osm",
  data_updated_at: "2026-12-01T00:00:00Z",
  mentions: [],
  recent_sources: sources,
  rating: null,
  review_count: 0,
  cover: null,
  review_tags: {},
});

const places = [place("gan", 50, 0), place("hot", 900, 2), place("xa", 500, 0)];
const point: Area = { type: "point", from: "pin", label: "x", at: { lat: 21, lng: 105.8 }, radius: 1000 };

test("quán được nhắc đứng trước, rồi tới gần tâm", () => {
  const rows = browseRows(places, point);
  assert.deepEqual(rows.map((r) => [r.id, r.rank]), [["hot", 1], ["gan", 2], ["xa", 3]]);
});

test("xem cả khu thì không ghi khoảng cách tới tâm quận", () => {
  assert.ok(browseRows(places, { type: "district", name: "Cầu Giấy" }).every((r) => r.distance === null));
  assert.ok(browseRows(places, point).every((r) => r.distance !== null));
});

test("gõ tên loại thì lọc theo loại", () => {
  assert.equal(queryKind("Coffee"), "cafe");
  assert.equal(queryKind(" quán ăn "), "restaurant");
  assert.equal(queryKind("phở"), null);
  assert.equal(fold("Đường Ỷ Lan"), "duong y lan");
});

test("phiếu gỡ được từng dòng tiêu chí", () => {
  const criteria = { ...emptyCriteria("cafe"), preferred: ["rooftop"], arrive_at: "19:00", leave_at: "22:00" };
  const lines = criteriaLines(criteria);
  assert.deepEqual(lines.map((l) => l.label), ["rooftop", "Đi 19:00 đến 22:00"]);
  assert.deepEqual(lines[0].remove.preferred, []);
  assert.equal(lines[1].remove.leave_at, null);
});

test("ghim đè nhau thì gộp vào biển hạng cao hơn", () => {
  const near = [1, 2, 3].map((rank) => ({ id: `p${rank}`, x: 100 + rank, y: 100, rank }));
  assert.deepEqual(layoutPins(near), [{ id: "p1", tier: "sign", hidden: ["p2", "p3"] }]);
  assert.equal(layoutPins(near, "p3")[0].id, "p3");
  const apart = [1, 2, 3, 4].map((rank) => ({ id: `p${rank}`, x: rank * 300, y: 100, rank }));
  assert.deepEqual(layoutPins(apart).map((p) => p.tier), ["sign", "sign", "sign", "badge"]);
});

test("điểm ít lượt không vượt điểm nhiều lượt, điểm thấp đứng sau quán chưa có điểm", () => {
  const rated = (id: string, rating: number, count: number): Place => ({ ...place(id, 100, 0), rating, review_count: count });
  const rows = browseRows([rated("te", 1, 8), place("moi", 100, 0), rated("mot", 5, 1), rated("nhieu", 4.6, 30)], point);
  assert.deepEqual(rows.map((r) => r.id), ["nhieu", "mot", "moi", "te"]);
});

test("biết vị trí của bạn thì khoảng cách tính từ đó", () => {
  const rows = fromMe(browseRows(places, { type: "district", name: "Cầu Giấy" }), { lat: 21.001, lng: 105.8 });
  assert.ok(rows.every((r) => r.fromMe && r.distance! > 100 && r.distance! < 120));
});

test("biển to không che chấm vị trí của bạn", () => {
  const candidates = [{ id: "a", x: 100, y: 100, rank: 1 }];
  assert.equal(layoutPins(candidates)[0].tier, "sign");
  assert.equal(layoutPins(candidates, null, { x: 160, y: 80 })[0].tier, "badge");
});
