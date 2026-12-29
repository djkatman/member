import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSessions } from "./sessions.ts";

test("会期一覧から回次、種類、開会日、終了日を読む", () => {
  const html = `<tr><th>回次</th></tr>
    <tr><td>第222回<br>（臨時会）</td><td>令和8年10月5日</td><td>令和8年12月23日</td><td>80日</td></tr>
    <tr><td>第220回（常会）</td><td>令和8年1月23日</td><td>（令和8年1月23日 解散）</td></tr>
    <tr><td>第200回（臨時会）</td><td>令和元年10月 4日</td><td>令和元年12月9日</td></tr>`;
  assert.deepEqual(parseSessions(html), [
    { session: 200, kind: "臨時会", start: "2019-10-04", end: "2019-12-09" },
    { session: 220, kind: "常会", start: "2026-01-23", end: "2026-01-23" },
    { session: 222, kind: "臨時会", start: "2026-10-05", end: "2026-12-23" },
  ]);
});
