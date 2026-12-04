import assert from "node:assert/strict";
import { test } from "node:test";
import { openingNote } from "./reliability.ts";

test("chưa ai kiểm thì không nói chắc, không có phần trăm", () => {
  const note = openingNote({ is_open: true, opening_hours: "24/7" });
  assert.equal(note.hours, "Cả ngày, mọi ngày (24/7)");
  assert.match(note.verdict, /chưa chắc/);
  assert.equal(note.checked, "Chưa có người kiểm");
  assert.doesNotMatch(Object.values(note).join(" "), /%/);
});

test("đã kiểm thì ghi ngày và cách kiểm; thiếu giờ thì nói chưa biết", () => {
  assert.match(openingNote({ is_open: true, opening_hours: "24/7", verified_at: "2026-12-01T03:00:00Z", verify_source: "sign" }).checked, /xem biển/);
  assert.equal(openingNote({ is_open: null, opening_hours: null }).verdict, "Chưa biết có đang mở không");
});
