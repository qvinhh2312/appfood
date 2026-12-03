import assert from "node:assert/strict";
import test from "node:test";
import { countSources, purposeCounts, type Mention } from "./mentions.ts";

const mention = (author: string, url: string, purposes: string[]): Mention => ({
  platform: "tiktok",
  url,
  author,
  purposes,
  posted_at: "2026-12-01T00:00:00Z",
});

test("một kênh đăng nhiều bài chỉ tính một nguồn", () => {
  const list = [
    mention("@A", "1", ["ngoi_hoc"]),
    mention("@a", "2", ["ngoi_hoc", "di_date"]),
    mention("@b", "3", ["ngoi_hoc"]),
  ];
  assert.equal(countSources(list), 2);
  assert.deepEqual(purposeCounts(list), [
    { key: "ngoi_hoc", sources: 2 },
    { key: "di_date", sources: 1 },
  ]);
});
