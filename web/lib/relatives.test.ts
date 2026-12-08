import assert from "node:assert/strict";
import { test } from "node:test";
import { type Entry, mergeRelatives } from "./relatives.ts";

const entry = (name: string, kind: string, origin: Entry["origin"], qid: string | null = null): Entry => ({
  name, kind, qid, origin, note: "", diet: false, backed: false, url: `${origin}:${name}:${kind}`,
});

test("2つの情報源の同じ人物をまとめ、具体的な続柄を残す", () => {
  const result = mergeRelatives([
    entry("吉田 茂", "祖父母", "Wikidata", "Q1"),
    entry("吉田茂", "祖父", "Wikipedia"),
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].kind, "祖父");
  assert.equal(result[0].qid, "Q1");
  assert.equal(result[0].sources.length, 2);
});

test("同じ名前の父と祖父は分けたままにする", () => {
  const result = mergeRelatives([
    entry("中村喜四郎", "父", "Wikipedia"),
    entry("中村喜四郎", "祖父", "Wikipedia"),
    entry("中村喜四郎", "父", "Wikidata", "Q2"),
    entry("中村喜四郎", "祖父母", "Wikidata", "Q3"),
  ]);
  assert.deepEqual(result.map((r) => [r.kind, r.qid]).sort(), [["父", "Q2"], ["祖父", "Q3"]]);
});
