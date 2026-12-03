import assert from "node:assert/strict";
import { test } from "node:test";
import { explore, fold, prominence, type Filters } from "./explore.ts";
import { layoutPins } from "./pins.ts";
import { SAMPLE } from "./samplePlaces.ts";
import { reply } from "./script.ts";

const origin = { lat: 21.0368, lng: 105.7826 };
const base: Filters = {
  area: { type: "district", name: "Cầu Giấy" },
  kinds: [],
  wishes: [],
  query: "",
};
const ids = (filters: Partial<Filters>) =>
  explore(SAMPLE, { ...base, ...filters }, origin).map((r) => r.id);

test("chưa biết vị trí thì không bịa khoảng cách", () => {
  assert.ok(explore(SAMPLE, base, null).every((r) => r.distance === null));
  assert.ok(explore(SAMPLE, base, origin).every((r) => r.distance !== null));
});

test("ít lượt đánh giá không thắng nhiều lượt", () => {
  assert.ok(prominence(4.6, 689) > prominence(4.9, 12));
  assert.equal(prominence(null, 0), 0);
});

test("lọc theo loại, tên không dấu, bán kính và món đã chọn", () => {
  assert.equal(ids({}).length, 10);
  assert.equal(ids({ kinds: ["cafe"] }).length, 3);
  assert.deepEqual(ids({ query: "pho gio" }), ["pho"]);
  assert.deepEqual(ids({ wishes: ["Lẩu"] }), ["lau"]);
  const near = ids({ area: { type: "point", label: "x", at: origin, radius: 200 } });
  assert.deepEqual(near, ["pho"]);
  assert.equal(ids({ wishes: ["Yên tĩnh"] })[0], "gac");
  assert.equal(fold("Đường Ỷ Lan"), "duong y lan");
});

test("tìm theo tên loại, không bị chữ Phố làm nhiễu", () => {
  assert.equal(ids({ query: "cafe" }).length, 3);
  assert.equal(ids({ query: "quan an" }).length, 5);
  assert.deepEqual(ids({ query: "pho" }), ["pho"]);
  assert.deepEqual(ids({ query: "phố xuân thủy" }), ["pho"]);
});

test("nói rõ điều chưa hợp, và không ghi khoảng cách khi ở quá xa", () => {
  const [row] = explore(SAMPLE, { ...base, wishes: ["Lẩu", "Dưới 50k"] }, { lat: 10.77, lng: 106.7 });
  assert.deepEqual([row.matched, row.missed], [["Lẩu"], ["Dưới 50k"]]);
  assert.equal(row.distance, null);
});

test("ghim đè nhau thì gộp vào biển hạng cao hơn", () => {
  const near = [1, 2, 3].map((rank) => ({ id: `p${rank}`, x: 100 + rank, y: 100, rank }));
  assert.deepEqual(layoutPins(near), [{ id: "p1", tier: "sign", hidden: ["p2", "p3"] }]);
  // Quán đang chọn luôn được hiện.
  assert.equal(layoutPins(near, "p3")[0].id, "p3");
  const apart = [1, 2, 3, 4].map((rank) => ({ id: `p${rank}`, x: rank * 300, y: 100, rank }));
  assert.deepEqual(
    layoutPins(apart).map((p) => p.tier),
    ["sign", "sign", "sign", "badge"],
  );
});

test("trợ lý mẫu hỏi sát nhu cầu", () => {
  const hotpot = reply("tối nay đi ăn lẩu");
  assert.deepEqual([hotpot.kinds, hotpot.wishes], [["restaurant"], ["Lẩu"]]);
  assert.ok(!hotpot.questions.some((q) => q.question === "Thèm món gì?"));
  assert.deepEqual(reply("kiếm cafe ngồi học").wishes, ["Ngồi học"]);
  assert.equal(reply("chào").kinds, undefined);
});
