import assert from "node:assert/strict";
import { test } from "node:test";
import { readIntent, wantsNewPlace } from "./intent.ts";
import { backedFirst, splitByOpening, takesEmergencies } from "./services.ts";

const service = (kind: string, urgent = false) => ({ type: "service", kind, urgent });

test("nhận ra việc cần gấp trên đường", () => {
  assert.deepEqual(readIntent("xe tôi hết xăng"), service("fuel"));
  assert.deepEqual(readIntent("xe minh het xang roi"), service("fuel"));
  assert.deepEqual(readIntent("tôi đang ốm, cần mua t huốc ở đâu"), service("health"));
  assert.deepEqual(readIntent("Hiệu thuốc nào gần đây?"), service("pharmacy"));
  assert.deepEqual(readIntent("bạn mình khó thở quá"), service("hospital", true));
  assert.deepEqual(readIntent("tạp hóa gần nhất"), service("convenience"));
  assert.deepEqual(readIntent("chỉ đường tới cây xăng gần nhất"), service("fuel"));
});

test("chuyện ăn uống thì để trợ lý lo", () => {
  assert.equal(readIntent("cafe không khói thuốc"), null);
  assert.equal(readIntent("đau đầu quá, tìm quán cafe yên tĩnh"), null);
  assert.equal(readIntent("quán gốm sứ đẹp"), null);
  assert.equal(readIntent("tối nay đi ăn lẩu"), null);
});

test("xin chỉ đường tới một quán thì giữ đúng tên", () => {
  assert.deepEqual(readIntent("Chỉ đường tới Phở Thìn nhé"), { type: "branches", name: "Phở Thìn" });
  assert.deepEqual(readIntent("cho mình đường đến quán Cộng"), { type: "branches", name: "Cộng" });
  assert.deepEqual(readIntent("chi duong toi highlands coffee"), { type: "branches", name: "highlands coffee" });
});

test("tách nơi đang mở, chưa rõ giờ và đã đóng", () => {
  const places = [{ is_open: true, n: 1 }, { is_open: null, n: 2 }, { is_open: false, n: 3 }];
  const { open, unknown, closed } = splitByOpening(places);
  assert.deepEqual([open.map((p) => p.n), unknown.map((p) => p.n), closed], [[1], [2], 1]);
});

test("cấp cứu không dẫn tới bệnh viện chuyên khoa", () => {
  assert.ok(takesEmergencies("Bệnh viện Đa khoa Xanh Pôn"));
  assert.ok(takesEmergencies("Bệnh viện E"));
  for (const name of ["Bệnh viện Mắt Trung ương", "Bệnh viện Da Liễu Hà Nội", "Bệnh viện Phụ sản Hà Nội"]) {
    assert.ok(!takesEmergencies(name), name);
  }
});

test("kể tâm trạng chung chung thì để trợ lý hỏi thêm, không tự mở thẻ", () => {
  for (const said of ["tôi buồn ngủ", "tôi buồn ỉa", "mình đang mệt quá", "chán quá", "buồn ghê"]) assert.equal(readIntent(said), null, said);
});

test("nơi có từ hai nguồn đứng trước; bệnh viện vẫn theo độ gần", () => {
  const near = { name: "gần, một nguồn", category: "pharmacy", source_count: 1 };
  const far = { name: "xa, hai nguồn", category: "pharmacy", source_count: 2 };
  const reviewed = { name: "xa hơn, có đánh giá", category: "pharmacy", review_count: 1 };
  assert.deepEqual(backedFirst([near, far, reviewed]).map((p) => p.name), [far.name, reviewed.name, near.name]);
  const hospitals = [near, far].map((p) => ({ ...p, category: "hospital" }));
  assert.deepEqual(backedFirst(hospitals).map((p) => p.name), [near.name, far.name]);
});

test("muốn đánh giá hoặc thêm quán mà bản đồ chưa có thì mở form thêm quán", () => {
  for (const said of [
    "tôi muốn đánh giá quán mới",
    "Mình muốn thêm quán",
    "thêm một quán vào bản đồ",
    "quán này chưa có trên bản đồ",
    "review quán mới giúp mình",
    "toi muon danh gia quan moi",
    "them quan",
  ])
    assert.equal(wantsNewPlace(said), true, said);
});

test("tìm quán, hỏi quán mới mở thì không phải thêm quán", () => {
  for (const said of ["tìm quán cafe yên tĩnh", "quán mới mở gần đây", "đánh giá quán ở Cầu Giấy thế nào", "hôm nay ăn gì", ""])
    assert.equal(wantsNewPlace(said), false, said);
});
