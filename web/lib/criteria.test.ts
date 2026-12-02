import assert from "node:assert/strict";
import { test } from "node:test";
import { cycle, emptyCriteria, levelOf } from "./criteria.ts";
import { parseSse } from "./sse.ts";

test("tiêu chí đi qua 3 mức", () => {
  let c = emptyCriteria("cafe");
  const seen = [];
  for (let i = 0; i < 3; i++) {
    c = cycle(c, "yen_tinh");
    seen.push(levelOf(c, "yen_tinh"));
  }
  assert.deepEqual(seen, ["preferred", "required", "none"]);
});

test("chạm vào tag đang loại trừ thì bỏ loại trừ", () => {
  const c = cycle({ ...emptyCriteria("restaurant"), excluded: ["hai_san"] }, "hai_san");
  assert.equal(levelOf(c, "hai_san"), "none");
});

test("sự kiện bị cắt giữa chừng được giữ lại", () => {
  const first = parseSse('data: {"a":1}\n\ndata: {"a"');
  assert.deepEqual(first.events, [{ a: 1 }]);
  const second = parseSse(first.rest + ':2}\n\n');
  assert.deepEqual(second.events, [{ a: 2 }]);
});
