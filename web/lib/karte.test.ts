import assert from "node:assert/strict";
import { test } from "node:test";
import { type Entry, karte } from "./karte.ts";

const e = (id: number, over: Partial<Entry> = {}): Entry =>
  ({ id, house: "衆議院", kaiha: "A", officer: false, questions: id, written: 0, bills: 0, voted: null, ...over });
const everyone = [...Array.from({ length: 11 }, (_, i) => e(i)), e(99, { officer: true, questions: 100 }), e(50, { kaiha: "B" })];

test("同じ院・会派で役職でない人だけと比べる", () => {
  const { reason, indicators } = karte(everyone[2], everyone);
  assert.equal(reason, null);
  assert.deepEqual(indicators[0].peers, { size: 11, low: 2.5, median: 5, high: 7.5, max: 10 });
  // 衆議院は投票の記録がないので、指標に含めない。
  assert.equal(indicators.length, 3);
});

test("役職者と、同じ立場が少ない人は比較しない", () => {
  assert.match(karte(everyone[11], everyone).reason!, /対象外/);
  const alone = karte(everyone[12], everyone);
  assert.match(alone.reason!, /1人と少ない/);
  assert.equal(alone.indicators[0].peers, null);
  assert.equal(alone.indicators[0].value, 50);
});
