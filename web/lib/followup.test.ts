import assert from "node:assert/strict";
import { test } from "node:test";
import { followUp, type LastCard } from "./followup.ts";

const fuel: LastCard = {
  kind: "fuel",
  radius: 10000,
  focus: null,
  places: [
    { id: "bode", name: "Cây Xăng Bồ Đề", isOpen: true },
    { id: "tanmai", name: "Petrolimex", isOpen: true },
    { id: "caltex", name: "Trạm Xăng Dầu Caltex", isOpen: null },
    { id: "trang", name: "Trạm Xăng Huyền Trang", isOpen: null },
  ],
};

test("gọi tên một nơi vừa liệt kê thì nói về nơi đó, không tìm lại", () => {
  assert.deepEqual(followUp("cây xăng bồ đề", fuel, true), { type: "info", ids: ["bode"] });
  assert.deepEqual(followUp("bồ đề còn mở không", fuel, false), { type: "info", ids: ["bode"] });
  assert.deepEqual(followUp("cay xang huyen trang", fuel, true), { type: "info", ids: ["trang"] });
});

test('hỏi "nó" là nơi đang mở đứng đầu, hoặc nơi vừa nói tới', () => {
  assert.deepEqual(followUp("có chắc nó mở không", fuel, true), { type: "info", ids: ["bode"] });
  assert.deepEqual(followUp("chắc chắn mở cửa không?", { ...fuel, focus: "caltex" }, true), { type: "info", ids: ["caltex"] });
  assert.deepEqual(followUp("chỉ đường tới đó", fuel, true), { type: "info", ids: ["bode"] });
});

test("đòi xa hơn hay nói số km thì đổi bán kính", () => {
  assert.deepEqual(followUp("tìm xa hơn đi", { ...fuel, radius: 2000 }, true), { type: "radius", radius: 3000 });
  assert.deepEqual(followUp("trong 5km thôi", fuel, true), { type: "radius", radius: 5000 });
});

test("chuyện khác thì không bắt", () => {
  assert.equal(followUp("quán cafe nào còn mở", fuel, true), null);
  assert.equal(followUp("hiệu thuốc gần đây", fuel, true), null);
  assert.equal(followUp("cây xăng Nguyễn Văn Cừ có mở không", fuel, true), null);
  assert.equal(followUp("cây xăng", fuel, true), null);
  assert.equal(followUp("có chắc nó mở không", fuel, false), null);
});

test("đang hỏi nặng hay nhẹ thì gõ chữ cũng hiểu", () => {
  const health: LastCard = { kind: "health", radius: 2000, focus: null, places: [] };
  assert.deepEqual(followUp("nặng lắm", health, true), { type: "severity", kind: "hospital" });
  assert.deepEqual(followUp("nhẹ thôi", health, true), { type: "severity", kind: "pharmacy" });
});
