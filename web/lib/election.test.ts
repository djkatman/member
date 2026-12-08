import assert from "node:assert/strict";
import { test } from "node:test";
import { ballotNames, nameKey, sameDistrict } from "../../scripts/lib.ts";
import { type Char, fromPdf, SHUGIIN } from "../../scripts/election-parse.ts";

test("投票用の表記(かな交じり)と照合できる", () => {
  const names = ballotNames("鬼木 誠", "おにき まこと");
  assert.ok(names.includes(nameKey("鬼木まこと")));
  assert.ok(!names.includes(nameKey("鬼木まさる")));
});

test("名簿の選挙区と矛盾する区は対象にしない", () => {
  assert.ok(sameDistrict("衆議院", "北海道1", "小選挙区", "北海道第1区"));
  assert.ok(sameDistrict("衆議院", "東京8", "小選挙区", "東京都第8区"));
  assert.ok(sameDistrict("衆議院", "京都2", "小選挙区", "京都府第2区"));
  assert.ok(!sameDistrict("衆議院", "岡山1", "小選挙区", "岡山県第2区"));
  assert.ok(sameDistrict("参議院", "鳥取・島根", "選挙区", "鳥取県・島根県"));
  assert.ok(sameDistrict("参議院", "京都", "選挙区", "京都府"));
  assert.ok(!sameDistrict("参議院", "比例", "選挙区", "京都府"));
});

test("2段組みの表から、区、氏名、当落、得票を取り出す", () => {
  const put = (text: string, x: number, y: number): Char[] => [...text].map((c, i) => [c, x + i * 5, y, 7]);
  const page = [
    ...put("北海道第1区", 36, 667),
    ...put("当", 39, 630), ...put("山田太郎", 54, 630), ...put("(山田一)", 54, 617), ...put("1,234", 412, 630),
    ...put("0", 512, 667), ...put("北海道第2区", 520, 667), ...put("落", 522, 630), ...put("佐藤花子", 537, 630), ...put("567", 895, 630),
  ];
  const [a, b] = fromPdf([page], SHUGIIN);
  assert.deepEqual([a.district, a.name, a.legal, a.won, a.votes], ["北海道第1区", "山田太郎", "山田一", true, 1234]);
  assert.deepEqual([b.district, b.name, b.won, b.votes], ["北海道第2区", "佐藤花子", false, 567]);
});
