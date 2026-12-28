import assert from "node:assert/strict";
import { test } from "node:test";
import { committee } from "../../scripts/committee-parse.ts";

test("委員名簿から委員会名、時点、役職を取り出す", () => {
  const html = `<title>委員名簿 内閣委員会</title><p>令和 8年11月 2日現在</p><table>
    <tr><td>役職</td><td>氏名</td><td>ふりがな</td><td>会派</td></tr>
    <tr><td>委員長</td><td>井出　庸生君</td><td>いで　ようせい</td><td>自民</td></tr>
    <tr><td>委員</td><td>山田　太郎君</td><td>やまだ　たろう</td><td>自民</td></tr></table>`;
  assert.deepEqual(committee(html), {
    name: "内閣委員会", asOf: "令和8年11月2日",
    members: [{ name: "井出 庸生", kana: "いで ようせい", role: "委員長" }, { name: "山田 太郎", kana: "やまだ たろう", role: "" }],
  });
});
