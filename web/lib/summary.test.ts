import assert from "node:assert/strict";
import { test } from "node:test";
import { count, inPrefecture, percent, prefectureByCode, prefectureCode, prefectureName } from "./summary.ts";

test("世襲と同地盤を数え、出典未確認の世襲を分ける", () => {
  const rows = [
    { hereditary: { backed: true }, ground: "父" },
    { hereditary: { backed: false }, ground: "" },
    { hereditary: null, ground: "伯父" },
  ];
  assert.deepEqual(count("党", rows), { label: "党", total: 3, hereditary: 2, unbacked: 1, ground: 2 });
});

test("10人未満の区分は割合を出さない", () => {
  assert.equal(percent(1, 9), "—");
  assert.equal(percent(1, 10), "10.0%");
});

test("合区は両方の県に入り、比例はどこにも入らない", () => {
  const rows = [{ district: "鳥取・島根" }, { district: "鳥取1" }, { district: "比例" }, { district: "（比）中国" }, { district: "東京" }, { district: "京都2" }];
  assert.deepEqual(inPrefecture(rows, "鳥取").map((r) => r.district), ["鳥取・島根", "鳥取1"]);
  assert.deepEqual(inPrefecture(rows, "京都").map((r) => r.district), ["京都2"]);
});

test("都道府県コードと名前", () => {
  assert.equal(prefectureCode("東京"), "13");
  assert.equal(prefectureByCode("47"), "沖縄");
  assert.deepEqual(["北海道", "東京", "京都", "大阪", "沖縄"].map(prefectureName), ["北海道", "東京都", "京都府", "大阪府", "沖縄県"]);
});
