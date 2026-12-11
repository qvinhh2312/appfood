import { inviteUrl, isPriceGroup, rated, ticksToForm } from "./reviewRules.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Place } from "./api.ts";
import { emptyCriteria } from "./criteria.ts";
import { browseRows, criteriaLines, fold, measuredFrom, otherRows, queryKind, reviewNotes, searchRows, topRows, fullAddress, type Area } from "./explore.ts";
import { layoutPins } from "./pins.ts";
import { iconKey } from "./icons.ts";
import { keptRows, pinReason } from "./explore.ts";
import { askedScope, scopeArea } from "./top.ts";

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
  assert.deepEqual(layoutPins(near), [{ id: "p1", tier: "right", hidden: ["p2", "p3"] }]);
  assert.equal(layoutPins(near, "p3")[0].id, "p3");
  const apart = [1, 2, 3, 4].map((rank) => ({ id: `p${rank}`, x: rank * 300, y: 100, rank }));
  assert.deepEqual(layoutPins(apart).map((p) => p.tier), ["right", "right", "right", "right"]);
  // Hạng sau mà đứng chỗ thoáng vẫn được ghi chữ, dù quán hạng giữa bị chen.
  const crowd = [{ id: "a", x: 100, y: 100, rank: 1 }, { id: "b", x: 104, y: 100, rank: 2 }, { id: "c", x: 600, y: 100, rank: 30 }];
  assert.deepEqual(layoutPins(crowd).map((p) => [p.id, p.tier]), [["a", "right"], ["c", "right"]]);
  // Sát mép phải thì chữ chuyển sang trái; quán tham khảo chỉ là chấm.
  assert.equal(layoutPins([{ id: "a", x: 360, y: 100, rank: 1 }], null, null, null, 375)[0].tier, "left");
  // Khung bên trái che tới 400 px và không còn chỗ bên phải: chỉ còn huy hiệu.
  assert.equal(layoutPins([{ id: "a", x: 450, y: 100, rank: 1 }], null, null, null, 500, 400)[0].tier, "icon");
  assert.equal(layoutPins([{ id: "a", x: 100, y: 100, rank: 1, big: false }])[0].tier, "dot");
});

test("điểm ít lượt không vượt điểm nhiều lượt, điểm thấp đứng sau quán chưa có điểm", () => {
  const rated = (id: string, rating: number, count: number): Place => ({ ...place(id, 100, 0), rating, review_count: count });
  const rows = browseRows([rated("te", 1, 8), place("moi", 100, 0), rated("mot", 5, 1), rated("nhieu", 4.6, 30)], point);
  assert.deepEqual(rows.map((r) => r.id), ["nhieu", "mot", "moi", "te"]);
});

test("chỉ đo từ chỗ người dùng nói là đi từ đó", () => {
  const found = browseRows(places, { type: "district", name: "Cầu Giấy" });
  assert.ok(measuredFrom(found, null).every((r) => r.distance === null && r.from === null));
  const rows = measuredFrom(found, { label: "chỗ bạn", at: { lat: 21.001, lng: 105.8 } });
  assert.ok(rows.every((r) => r.from === "chỗ bạn" && r.distance! > 100 && r.distance! < 120));
});

test("ghim có chữ không che chấm vị trí của bạn", () => {
  const candidates = [{ id: "a", x: 300, y: 100, rank: 1 }];
  assert.equal(layoutPins(candidates)[0].tier, "right");
  assert.equal(layoutPins(candidates, null, { x: 380, y: 100 })[0].tier, "left");
});

test("lý do theo đánh giá chỉ tính phần trăm khi đủ người", () => {
  const rated = { ...place("a", 10, 0), rating: 4.5, review_count: 4 };
  assert.deepEqual(reviewNotes({ place: place("b", 10, 0), peers: null }), ["Chưa có lượt đánh giá"]);
  assert.match(reviewNotes({ place: rated, peers: { count: 1, good: 1, percent: null, tags: ["Rooftop"] } })[0], /chưa đủ để tính %/);
  assert.equal(reviewNotes({ place: rated, peers: { count: 4, good: 3, percent: 75, tags: ["Rooftop"] } })[0], "75% người tick giống bạn (Rooftop) chấm từ 4 sao (3/4)");
});

test("bảng xếp hạng giữ thứ tự máy chủ; quán khác đứng sau gợi ý", () => {
  const rows = topRows([{ place: place("hot", 1, 0), score: 5, views: 3, directions: 1, good_reviews: 0 }], point);
  assert.deepEqual([rows[0].rank, rows[0].why], [1, "3 lượt xem, 1 lượt hỏi đường"]);
  const others = otherRows(places, browseRows([places[0]], point), point);
  assert.ok(others.every((r) => r.extra && r.rank >= 1000 && r.id !== places[0].id));
});

test("phạm vi xếp hạng: cả thành phố, một quận, hoặc vùng điểm đang xem", () => {
  const district = { type: "district", name: "Đống Đa" } as const;
  const point = { type: "point", from: "pin", label: "Quanh ghim", at: { lat: 21, lng: 105.8 }, radius: 800 } as const;
  assert.equal(scopeArea("ha_noi", point), null);
  assert.deepEqual(scopeArea("cau_giay", point), { type: "district", name: "Cầu Giấy" });
  assert.equal(scopeArea("here", point), point);
  assert.equal(scopeArea("here", district), null);
  assert.equal(askedScope("dang_xem", district), "dong_da");
  assert.equal(askedScope("dang_xem", point), "here");
  assert.equal(askedScope("hoan_kiem", point), "hoan_kiem");
});

test("dòng cạnh ghim chỉ nói điều dữ liệu có", () => {
  const [row] = browseRows([place("a", 10, 0)], point);
  assert.equal(pinReason(row), "chưa có sao");
  assert.equal(pinReason({ ...row, rating: 4.5, reviews: 3 }), "4,5 sao · 3 lượt");
  assert.equal(pinReason({ ...row, matched: ["Yên tĩnh"], guessed: ["Yên tĩnh"] }), "hợp: Yên tĩnh (đoán)");
  assert.equal(pinReason({ ...row, friend: { id: "u", name: "Lan" } }), "Lan đã chấm");
});

test("biểu tượng ghim chọn theo tên, không khớp thì theo loại", () => {
  assert.equal(iconKey("restaurant", "Phở Bò Nam Định"), "bowl");
  assert.equal(iconKey("restaurant", "Bánh Mì Dân Tổ"), "bread");
  assert.equal(iconKey("cafe", "Tiệm Trà Sữa Mây"), "boba");
  assert.equal(iconKey("cafe", "Cộng Cà Phê"), "cafe");
  assert.equal(iconKey("fuel", "Cây xăng Bún"), "fuel");
});

test("quán vừa thích vừa có ghi chú chỉ đứng một dòng ở Gu của bạn", () => {
  const rows = keptRows([place("a", 10, 0), place("b", 20, 0), place("a", 10, 0)], point);
  assert.deepEqual(rows.map((r) => r.id), ["a", "b"]);
});

test("tick tiêu chí gửi đi đúng dạng và link nhờ đánh giá mở thẳng form", () => {
  assert.deepEqual(ticksToForm({ wifi: true, quietness: false }), ["wifi:good", "quietness:bad"]);
  assert.equal(inviteUrl("https://a.vn", "x y"), "https://a.vn/?quan=x%20y&viet=1");
  assert.ok(isPriceGroup("Ngân sách / ly") && !isPriceGroup("Làm việc"));
  assert.ok(rated("cafe") && !rated("fuel"));
});

test("kết quả ô tìm giữ thứ tự máy chủ và nói khoảng cách tính từ đâu", () => {
  const found = [place("khop-nhat", 900, 0), place("gan", 50, 3)];
  const rows = searchRows({ places: found, why: { gan: "Khớp: Chay" }, center: { label: "Đường Duy Tân", lat: 21, lng: 105.8 } }, { type: "district", name: "Cầu Giấy" });
  assert.deepEqual(rows.map((r) => [r.id, r.rank, r.distance]), [["khop-nhat", 1, 900], ["gan", 2, 50]]);
  assert.match(rows[0].why, /^Cách Đường Duy Tân /);
  assert.match(rows[1].why, /^Khớp: Chay, cách Đường Duy Tân /);
});


test("địa chỉ ghi tới phường và Hà Nội, không lặp", () => {
  assert.equal(fullAddress("12 Duy Tân", "Phường Cầu Giấy"), "12 Duy Tân, Phường Cầu Giấy, Hà Nội");
  assert.equal(fullAddress("12 Duy Tân, Hà Nội, Việt Nam", "Phường Cầu Giấy"), "12 Duy Tân, Phường Cầu Giấy, Hà Nội");
  assert.equal(fullAddress("5 Hàng Bạc, phường Hoàn Kiếm", "Phường Hoàn Kiếm"), "5 Hàng Bạc, phường Hoàn Kiếm, Hà Nội");
  assert.equal(fullAddress(null, null), "Chưa có số nhà, tên đường, Hà Nội");
});

test("địa chỉ bỏ phường cũ và cấp quận khi đã biết phường mới", () => {
  assert.equal(fullAddress("92 đường Trâu Quỳ, P. Trâu Quỳ, Q. Gia Lâm", "Xã Gia Lâm"), "92 đường Trâu Quỳ, Xã Gia Lâm, Hà Nội");
  assert.equal(fullAddress("160 Nguyễn Khánh Toàn, Cau Giay", "Phường Nghĩa Đô"), "160 Nguyễn Khánh Toàn, Phường Nghĩa Đô, Hà Nội");
  assert.equal(fullAddress("Phố Huyện, ngõ 3", "Xã Gia Lâm"), "Phố Huyện, ngõ 3, Xã Gia Lâm, Hà Nội");
  assert.equal(fullAddress("92 đường Trâu Quỳ, P. Trâu Quỳ, Q. Gia Lâm", null), "92 đường Trâu Quỳ, P. Trâu Quỳ, Q. Gia Lâm, Hà Nội");
});

test("địa chỉ bỏ nhãn Phone trống ở cuối", () => {
  assert.equal(fullAddress("40 Trung Hòa, Hà Nội, Việt Nam, Phone:", "Phường Yên Hòa"), "40 Trung Hòa, Phường Yên Hòa, Hà Nội");
});
