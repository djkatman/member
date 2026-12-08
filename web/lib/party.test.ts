import assert from "node:assert/strict";
import { test } from "node:test";
import { currentParty } from "../../scripts/party.ts";

test("過去の所属と派閥を除いて、現在の政党を取り出す", () => {
  assert.equal(currentParty("（[[民主党 (日本 1998-2016)|民主党]]→）<br />[[自由民主党 (日本)|自由民主党]]（安倍派→無派閥）※"), "自由民主党");
  assert.equal(currentParty("(無所属→)<br>民主党→<br>立憲民主党（近藤G）"), "立憲民主党");
  assert.equal(currentParty("日本維新の会／大阪維新の会"), "日本維新の会／大阪維新の会");
  assert.equal(currentParty("（無所属→）"), null);
});
