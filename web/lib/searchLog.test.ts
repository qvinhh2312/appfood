import assert from "node:assert/strict";
import test from "node:test";
import { attributed, halfTyped } from "./searchLog.ts";

test("quán thuộc lượt tìm đầu tiên đưa nó ra, lượt không ghi được thì bỏ", () => {
  const found = attributed([
    { id: "a", places: ["1", "2"] },
    { id: null, places: ["3"] },
    { id: "b", places: ["2", "4"] },
  ]);
  assert.deepEqual([...found], [["1", "a"], ["2", "a"], ["4", "b"]]);
});

test("gõ dở là gõ tiếp hoặc xoá bớt, không phải câu khác", () => {
  assert.ok(halfTyped("cafe", "cafe yên"));
  assert.ok(halfTyped("cafe yên", "cafe"));
  assert.ok(!halfTyped("cafe", "cafe"));
  assert.ok(!halfTyped("cafe", "phở"));
});
