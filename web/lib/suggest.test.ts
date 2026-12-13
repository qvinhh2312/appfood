import assert from "node:assert/strict";
import { test } from "node:test";
import { hoursFrom, parseCoords } from "./suggestParse.ts";

test("đọc toạ độ gõ tay hoặc dán", () => {
  assert.deepEqual(parseCoords("21.0367, 105.7826"), { lat: 21.0367, lng: 105.7826 });
  assert.deepEqual(parseCoords("21.0367 105.7826"), { lat: 21.0367, lng: 105.7826 });
  assert.deepEqual(parseCoords("21,0367; 105,7826".replace(";", " ")), { lat: 21.0367, lng: 105.7826 });
  assert.deepEqual(parseCoords("105.7826, 21.0367"), { lat: 21.0367, lng: 105.7826 });
  assert.equal(parseCoords("21.0367"), null);
  assert.equal(parseCoords("hai số 1 2 3"), null);
  assert.equal(parseCoords("200, 300"), null);
});

test("giờ đã lưu về lại dạng form", () => {
  assert.equal(hoursFrom("24/7").hours, "all");
  assert.deepEqual(hoursFrom("08:30-23:00"), { hours: "range", open: "08:30", close: "23:00" });
  assert.equal(hoursFrom(null).hours, "unknown");
});
