import assert from "node:assert/strict";
import { test } from "node:test";
import { birthPrefecture, districtPrefectures, familyView, partyView, type Person } from "./graph.ts";

const person = (qid: string, extra: Partial<Person> = {}): Person =>
  ({ qid, name: qid, district: "比例", birthplace: null, party: null, relatives: [], ...extra });

test("選挙区と出生地から都道府県を取り出す", () => {
  assert.deepEqual(districtPrefectures("福岡8"), ["福岡"]);
  assert.deepEqual(districtPrefectures("鳥取・島根"), ["鳥取", "島根"]);
  assert.deepEqual(districtPrefectures("（比）九州"), []);
  assert.equal(birthPrefecture("京都府京都市"), "京都");
  assert.equal(birthPrefecture("東京都"), "東京");
  assert.equal(birthPrefecture("北海道足寄郡"), "北海道");
});

test("同じIDの親族を持つ議員だけをつなぎ、同名だけではつながない", () => {
  const relative = (qid: string | null) => ({ name: "祖父さん", kind: "祖父", qid, backed: false });
  const a = person("A", { relatives: [relative("R")] });
  const view = familyView(a, [a, person("B", { relatives: [relative("R")] }), person("C", { relatives: [relative(null)] })]);
  assert.deepEqual(view.nodes.map((n) => n.id).sort(), ["A", "B", "R"]);
  assert.equal(view.edges.length, 2);
});

test("大きな政党は同じ地域の人に絞る", () => {
  const many = Array.from({ length: 80 }, (_, i) => person(`P${i}`, { party: "党", district: i < 3 ? "福岡1" : "東京1" }));
  const view = partyView(many[0], many);
  assert.equal(view.nodes.filter((n) => n.type === "member").length, 2);
});

test("同じ名前の議員は院を添えて区別する", () => {
  const same = [person("A", { name: "鬼木", house: "衆議院", party: "党" }), person("B", { name: "鬼木", house: "参議院", party: "党" })];
  assert.deepEqual(partyView(same[0], same).nodes.filter((n) => n.type !== "hub").map((n) => n.label), ["鬼木(衆)", "鬼木(参)"]);
});
