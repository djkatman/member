import assert from "node:assert/strict";
import { test } from "node:test";
import { entries } from "../../scripts/family-parse.ts";

test("同じ名前の祖父と父に、それぞれのリンク先を結び付ける", () => {
  const { parsed } = entries("祖父：[[中村喜四郎 (1910年生の政治家)|中村喜四郎（先代）]]（参議院議員）<br />父：[[中村喜四郎]]（衆議院議員）");
  assert.deepEqual(parsed.map((e) => [e.kind, e.name, e.note, e.link]), [
    ["祖父", "中村喜四郎", "参議院議員", "中村喜四郎 (1910年生の政治家)"],
    ["父", "中村喜四郎", "衆議院議員", "中村喜四郎"],
  ]);
});

test("リンクのない行と脚注", () => {
  const [a] = entries("伯父・山田太郎（元知事）※").parsed;
  assert.deepEqual([a.kind, a.name, a.link, a.footnote], ["伯父", "山田太郎", null, 1]);
});
