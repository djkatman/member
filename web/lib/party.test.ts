import assert from "node:assert/strict";
import { test } from "node:test";
import { currentParty } from "../../scripts/party.ts";

const party = (v: string) => currentParty(v)?.party ?? null;

test("過去の所属と派閥を除いて、現在の政党を取り出す", () => {
  assert.equal(party("（[[民主党 (日本 1998-2016)|民主党]]→）<br />[[自由民主党 (日本)|自由民主党]]（安倍派→無派閥）※"), "自由民主党");
  assert.equal(party("(無所属→)<br>民主党→<br>立憲民主党（近藤G）"), "立憲民主党");
  assert.equal(party("（無所属→）"), null);
});

test("画像の指定と、閉じ忘れた括弧を残さない", () => {
  assert.equal(party("[[ファイル:Flag.svg|border|25px]] [[自由民主党 (日本)|自由民主党]]（茂木派→無派閥）"), "自由民主党");
  assert.deepEqual(currentParty("（自由民主党<small>（細田派→</small>）<br>（無所属→）<br>[[参政党]]"), { party: "参政党", organizations: [] });
});

test("併記された政治団体は政党と分ける", () => {
  assert.deepEqual(currentParty("日本維新の会／大阪維新の会"), { party: "日本維新の会", organizations: ["大阪維新の会"] });
  assert.deepEqual(currentParty("自由民主党（無派閥）／表現の自由を守る会"), { party: "自由民主党", organizations: ["表現の自由を守る会"] });
  assert.deepEqual(currentParty("（無所属→）<br />減税日本"), { party: "その他の政治団体", organizations: ["減税日本"] });
});

test("括弧の中で改行された過去の所属を残さない", () => {
  assert.deepEqual(currentParty("（立憲民主党<br />(西村G・江田G)→）<br />（中道改革連合→）<br>民主改革の会"), { party: "民主改革の会", organizations: [] });
});
