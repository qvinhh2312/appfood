import assert from "node:assert/strict";
import { test } from "node:test";
import { wishes } from "./wishes.ts";

const group = (...tags: [string, string][]) => [{ label: "", any_of: false, tags: tags.map(([key, label]) => ({ key, label })) }];
const catalog = {
  cafe: group(["rooftop", "Rooftop"], ["yen_tinh", "Yên tĩnh"], ["nhom_1", "1"]),
  restaurant: group(["lau", "Lẩu"], ["yen_tinh", "Yên tĩnh"]),
};

test("đọc loại quán và tiêu chí từ câu gõ tay", () => {
  assert.deepEqual(wishes("cafe rooftop yên tĩnh ở hồ Gươm, đi 1 mình", catalog), { category: "cafe", preferred: ["rooftop", "yen_tinh"] });
  assert.deepEqual(wishes("tối nay đi ăn lau", catalog), { category: "restaurant", preferred: ["lau"] });
  assert.deepEqual(wishes("chỗ nào yen tinh", catalog).preferred, ["yen_tinh"]);
  assert.deepEqual(wishes("quanh đây có gì hay", catalog), { category: null, preferred: [] });
});
