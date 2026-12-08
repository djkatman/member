import assert from "node:assert/strict";
import { test } from "node:test";
import { districtPrefectures, isElder, overlaps, rosterPrefectures } from "./jiban.ts";

test("国政の選挙区の表記から都道府県を取り出す", () => {
  assert.deepEqual(districtPrefectures("（旧群馬3区→）群馬県第4区"), ["群馬"]);
  assert.deepEqual(districtPrefectures("鳥取県・島根県選挙区"), ["鳥取", "島根"]);
  assert.deepEqual(districtPrefectures("和歌山県全県区→東京都第1区"), ["和歌山", "東京"]);
  assert.deepEqual(districtPrefectures("遠賀郡選挙区 / 福岡市選挙区 / 比例北関東ブロック"), []);
});

test("名簿の選挙区の都道府県。比例は対象外", () => {
  assert.deepEqual(rosterPrefectures("群馬4"), ["群馬"]);
  assert.deepEqual(rosterPrefectures("鳥取・島根"), ["鳥取", "島根"]);
  assert.deepEqual(rosterPrefectures("（比）北海道"), []);
});

test("先代の国会議員で、都道府県が重なる場合だけ", () => {
  for (const kind of ["父", "祖父", "義父", "伯父", "母方の祖父"]) assert.ok(isElder(kind), kind);
  for (const kind of ["兄", "弟", "妻", "夫", "長男", "甥", "親戚", "従兄"]) assert.ok(!isElder(kind), kind);
  const r = { name: "X", kind: "父", diet: true, backed: false, prefectures: ["群馬"] };
  assert.equal(overlaps(["群馬"], [r]).length, 1);
  assert.equal(overlaps(["栃木"], [r]).length, 0);
  assert.equal(overlaps(["群馬"], [{ ...r, kind: "弟" }]).length, 0);
  assert.equal(overlaps(["群馬"], [{ ...r, diet: false }]).length, 0);
});
