import assert from "node:assert/strict";
import { test } from "node:test";
import { bulletinFor, type Row } from "./koho.ts";
import { bulletins, confirm, parsePage, wardsOf } from "../../scripts/koho-parse.ts";

const parse = (html: string) => parsePage(html, "https://example.jp/x/");
const read = (html: string, trail?: string[]) => bulletins(parse(html), trail).map((b) => [b.election, b.kind, b.wards.join(","), b.url.split("/").pop()]);

test("区の番号と、まとめた区", () => {
  assert.deepEqual(wardsOf("岐阜第1区[PDF/2MB]"), [1]);
  assert.deepEqual(wardsOf("選挙公報(第1区から第3区)"), [1, 2, 3]);
  assert.deepEqual(wardsOf("選挙公報"), []);
});

test("選挙、区、比例を読み分け、審査公報や点字版は除く", () => {
  assert.deepEqual(read(`<title>第51回衆議院議員総選挙</title><h2>選挙公報</h2>
    <a href="/a.pdf">岐阜第1区</a><a href="b.pdf">比例代表(東海)</a><a href="c.pdf">国民審査公報</a><a href="d.pdf">第2区 点字版</a>
    <table><tr><td>第3区</td><td><a href="e.pdf">選挙公報</a></td></tr></table>`),
    [["shu51", "選挙区", "1", "a.pdf"], ["shu51", "比例代表", "", "b.pdf"], ["shu51", "選挙区", "3", "e.pdf"]]);
});

test("短い表記の題名や、辿ったリンクから選挙を判断する", () => {
  assert.equal(read(`<title>R8(2026)衆院選 結果</title><h2>選挙公報の記録</h2><a href="a.pdf">岐阜第1区</a>`)[0][0], "shu51");
  const page = `<title>候補者情報</title><a href="a.pdf">選挙公報(静岡県第1区)</a>`;
  assert.deepEqual(read(page), []);
  assert.equal(read(page, ["候補者情報", "第51回衆議院議員総選挙"])[0][0], "shu51");
});

test("過去の選挙のページは、辿り方に関係なく読まない", () => {
  assert.deepEqual(read(`<title>第49回衆議院議員総選挙</title><a href="a.pdf">選挙公報(第1区)</a>`, ["第51回衆議院議員総選挙"]), []);
});

test("題字の投票日と区で確かめる", () => {
  assert.equal(confirm("令和8年 2月8日執行 岐阜県第1区 選挙公報", "shu51", [1]), true);
  assert.equal(confirm("令和6年10月27日執行 岐阜県第1区", "shu51", [1]), false);
  assert.equal(confirm("令和8年2月8日執行 岐阜県第2区", "shu51", [1]), false);
  assert.equal(confirm("選挙公報", "shu51", [1]), null);
  // 投票日と区が合っても、公報でない書類は通さない。
  assert.equal(confirm("令和8年2月8日執行(宮城県第1区)各候補者選挙事務所一覧", "shu51", [1]), false);
  assert.equal(confirm("令和8年2月8日執行 岐阜県第1区", "shu51", [1]), null);
});

const row = (over: Partial<Row>): Row =>
  ({ election: "shu51", prefecture: "岐阜県", kind: "選挙区", ward: "1", url: "u1", page: "p", confirmed: "1", ...over });

test("議員の選挙区に合う公報を選び、PDF が複数なら掲載ページにする", () => {
  const result = { election: "第51回衆議院議員総選挙", kind: "小選挙区", district: "岐阜県第1区" };
  assert.equal(bulletinFor([row({}), row({ ward: "2", url: "u2" })], result)!.url, "u1");
  assert.equal(bulletinFor([row({}), row({ url: "u3" })], result)!.url, "p");
  assert.equal(bulletinFor([row({ ward: "2" })], result), null);
});

test("合区と東京都・京都府を取り違えない", () => {
  const san = (district: string) => ({ election: "第27回参議院議員通常選挙", kind: "選挙区", district });
  const kyoto = [row({ election: "san27", prefecture: "京都府", ward: "" })];
  assert.equal(bulletinFor(kyoto, san("東京都")), null);
  const tottori = [row({ election: "san27", prefecture: "鳥取県", ward: "" })];
  assert.ok(bulletinFor(tottori, san("鳥取県・島根県")));
});
