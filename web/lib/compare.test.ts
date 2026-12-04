import assert from "node:assert/strict";
import test from "node:test";
import { nearest, togglePick } from "./compare.ts";

test("chọn tối đa ba quán, chạm lại là bỏ", () => {
  let picked: string[] = [];
  for (const id of ["a", "b", "c", "d"]) picked = togglePick(picked, id);
  assert.deepEqual(picked, ["a", "b", "c"]);
  assert.deepEqual(togglePick(picked, "b"), ["a", "c"]);
});

test("chỉ nói quán gần nhất khi mọi quán đều có khoảng cách và khác nhau", () => {
  assert.equal(nearest([900, 200, 400]), 1);
  assert.equal(nearest([200, null]), null);
  assert.equal(nearest([300, 300]), null);
});
