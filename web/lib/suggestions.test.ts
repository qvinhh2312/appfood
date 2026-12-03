import assert from "node:assert/strict";
import { test } from "node:test";
import { composeAnswers, toggle } from "./questions.ts";
import { addResult, arrivalText, matchText, toSuggestions } from "./suggestions.ts";

const match = (id: string, matched: string[] = [], missing: string[] = []) =>
  ({ place: { id }, matched, missing }) as never;
const result = (...matches: never[]) => ({ matches }) as never;

test("đánh số liên tục qua các chặng và bỏ quán trùng", () => {
  const list = toSuggestions([result(match("a"), match("b")), result(match("b"), match("c"))]);
  assert.deepEqual(
    list.map((s) => [s.rank, s.stage, s.match.place.id]),
    [
      [1, 0, "a"],
      [2, 0, "b"],
      [3, 1, "c"],
    ],
  );
});

test("chữ mô tả độ khớp và giờ đến", () => {
  assert.equal(matchText(match("a", ["Lẩu"], ["Cay"])), "Khớp 1/2");
  assert.equal(matchText(match("a")), "");
  assert.equal(arrivalText("15:00", "2026-12-04"), "lúc 15:00 ngày 04/12");
  assert.equal(arrivalText(null, null), "");
});

test("chọn đáp án và ghép tin trả lời", () => {
  assert.deepEqual(toggle(["1"], "2"), ["1", "2"]);
  assert.deepEqual(toggle(["1"], "1"), []);
  assert.deepEqual(toggle(["1", "2"], "Không muốn nói"), ["Không muốn nói"]);
  assert.deepEqual(toggle(["Cái nào cũng được"], "Thái"), ["Thái"]);
  const questions = [
    { question: "Mấy người?", options: ["1", "2"], multi: false },
    { question: "Lẩu gì?", options: ["Thái", "Trung"], multi: true },
  ];
  assert.equal(composeAnswers(questions, [[], ["Thái", "Trung"]]), "Lẩu gì? Thái, Trung");
  assert.equal(composeAnswers(questions, [["2"], []], ["", "  ít cay  "]), "Mấy người? 2\nLẩu gì? ít cay");
});

test("tìm lại cùng chặng thì thay, khác chặng thì thêm", () => {
  const at = (category: string, arrive_at: string, total: number) =>
    ({ criteria: { category, arrive_at }, total }) as never;
  const first = addResult([], at("restaurant", "15:00", 0));
  const retried = addResult(first, at("restaurant", "15:00", 3));
  assert.deepEqual(retried.map((r) => r.total), [3]);
  assert.equal(addResult(retried, at("cafe", "17:00", 2)).length, 2);
});
