import assert from "node:assert/strict";
import { test } from "node:test";
import { existenceNote, openingNote, sourceNote } from "./reliability.ts";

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

test("nguồn nói đúng gốc và ngày của nguồn, không lấy ngày app nhập làm ngày xác nhận", () => {
  const chain = sourceNote({ source: "overture", origin: "AllThePlaces", source_date: "2026-11-07", data_updated_at: "2026-12-05T03:00:00Z" });
  assert.match(chain, /web của chuỗi/);
  assert.match(chain, /nguồn ghi ngày 7\/11\/2026/);
  assert.doesNotMatch(chain, /Facebook|5\/12/);
  assert.match(sourceNote({ source: "osm", data_updated_at: "2026-12-05T03:00:00Z" }), /app lấy về ngày 5\/12\/2026/);
});

test("chưa ai kiểm, chưa ai đánh giá thì nói chưa biết còn ở đó không", () => {
  assert.match(existenceNote({ reviews: 0, origin: "AllThePlaces" })!, /chuỗi có thể chưa gỡ/);
  assert.equal(existenceNote({ reviews: 2 }), null);
  assert.equal(existenceNote({ reviews: 0, verified_at: "2026-12-01T00:00:00Z" }), null);
});

test("nơi nạp từ danh sách của chuỗi nói đúng gốc, và vị trí suy ra thì nói là suy ra", () => {
  const at = { source: "chain", data_updated_at: "2026-12-06T03:00:00Z" };
  assert.match(sourceNote({ ...at, origin: "web Long Châu" }), /^danh sách nhà thuốc trên web của Long Châu/);
  assert.match(sourceNote({ ...at, origin: "web GS25, vị trí suy từ số nhà" }), /suy từ số nhà nên có thể lệch/);
  assert.match(existenceNote({ reviews: 0, source: "chain", sourceCount: 1 })!, /chuỗi có thể chưa gỡ/);
  assert.doesNotMatch(existenceNote({ reviews: 0, source: "chain", sourceCount: 2 })!, /chuỗi/);
});
