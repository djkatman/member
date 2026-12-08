import assert from "node:assert/strict";
import { test } from "node:test";
import { birth, number, posts, upper } from "../../scripts/profile-parse.ts";

test("漢数字と和暦を読む", () => {
  assert.equal(number("十六"), 16);
  assert.equal(number("五十四"), 54);
  assert.equal(number("二十"), 20);
  assert.deepEqual(birth("昭和十五年九月福岡県飯塚市に生まれる、"), { date: "1940-09", place: "福岡県飯塚市" });
  assert.deepEqual(birth("１９６３年１２月７日福岡県筑紫郡筑紫野町（現・筑紫野市）生まれ。"), { date: "1963-12-07", place: "福岡県筑紫郡筑紫野町" });
});

test("年だけの記載と出身の記載を読む", () => {
  assert.deepEqual(birth("昭和四十四年生まれ。東京都出身"), { date: "1969", place: null });
  assert.deepEqual(birth("一九五二年京都府生まれ。"), { date: "1952", place: "京都府" });
  assert.deepEqual(birth("昭和五十三年五月二日、広島市安佐南区出身、"), { date: "1978-05-02", place: null });
  assert.deepEqual(birth("１９６７年７月１１日生、"), { date: "1967-07-11", place: null });
});

test("政府の役職を取り出し、秘書官などは含めない", () => {
  assert.deepEqual(posts("農林水産大臣秘書官を経て、総務大臣、外務大臣を務める。経済産業大臣政務官"), ["総務大臣", "外務大臣", "経済産業大臣政務官"]);
});

test("参議院の当選回数と委員会", () => {
  const p = upper(`<dt>選挙種類／当選年／当選回数／任期満了</dt><dd>通常選挙／比例代表選出／平成16年、22年／当選 2 回／令和13年7月28日</dd>
    <dt>参議院における役職等一覧</dt><dd>令和8年12月7日現在<br>\n国土交通委員会（理）<br>\n政治倫理審査会<br></dd>`);
  assert.equal(p.terms, 2);
  assert.equal(p.electionYears, "平成16年、22年");
  assert.deepEqual(p.committees, [{ name: "国土交通委員会", role: "理" }, { name: "政治倫理審査会", role: "" }]);
});
