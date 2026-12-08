import assert from "node:assert/strict";
import { test } from "node:test";
import { quantile, wilson } from "./stats.ts";

test("中央値と四分位", () => {
  assert.equal(quantile([3, 1, 2, 4], 0.5), 2.5);
  assert.equal(quantile([1, 2, 3, 4, 5], 0.25), 2);
});

test("割合の信頼区間は、人数が少ないほど広い", () => {
  const [a, b] = wilson(1, 10), [c, d] = wilson(100, 1000);
  assert.ok(a > 0 && b > 0.4 && d - c < b - a);
  assert.equal(wilson(0, 5)[0], 0);
});
