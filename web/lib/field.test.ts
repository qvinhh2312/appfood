import assert from "node:assert/strict";
import test from "node:test";
import { hoursValue } from "./field.ts";

test("giờ mở cửa gửi lên theo cách nhập", () => {
  assert.equal(hoursValue({ mode: "keep" }), undefined);
  assert.equal(hoursValue({ mode: "unknown" }), "");
  assert.equal(hoursValue({ mode: "always" }), "24/7");
  assert.equal(hoursValue({ mode: "daily", open: "18:00", close: "02:00", off: "" }), "18:00-02:00");
  assert.equal(hoursValue({ mode: "daily", open: "07:00", close: "22:30", off: "Tu" }), "07:00-22:30; Tu off");
});

test("nhập chưa xong thì không gửi", () => {
  assert.equal(hoursValue({ mode: "daily", open: "07:00", close: "", off: "" }), null);
  assert.equal(hoursValue({ mode: "daily", open: "07:00", close: "07:00", off: "" }), null);
  assert.equal(hoursValue({ mode: "text", raw: "  " }), null);
});
