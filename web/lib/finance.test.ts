import assert from "node:assert/strict";
import { test } from "node:test";
import { amount, donations, summary, type Line } from "../../scripts/finance-parse.ts";

const row = (label: string, value: string, top: number, left = 0.8): Line[] => [[label, 0.08, top, 0.2], [value, left, top, 0.1]];
const page = (next: string): Line[] => [
  ...row("収入総額", "14,135, 228", 0.16), ...row("（前年からの繰越額）", "4,780,044", 0.2),
  ...row("（本年の収入額）", "9,355,184", 0.24), ...row("支出総額", "11,118,428", 0.28), ...row("翌年への繰越額", next, 0.32),
];

test("金額の表記を数にする", () => {
  assert.equal(amount("1, 234,567"), 1234567);
  assert.equal(amount("0）"), 0);
  assert.equal(amount("約100"), null);
});

test("検算が合う場合だけ採用し、読み直しの候補で補う", () => {
  assert.equal(summary(page("3,016,800"), [])?.next, 3016800);
  assert.equal(summary(page("3,016,300"), []), null);
  assert.equal(summary(page("3,016,300"), [["3,016,800", 0.8, 0.32, 0.1]])?.next, 3016800);
});

test("欄の一部だけの読み取りは使わない", () => {
  assert.equal(amount("000"), null);
  const fragments: Line[] = [["9", 0.75, 0.32, 0.01], ["3,016,", 0.8, 0.32, 0.06]];
  assert.equal(summary(page("3,016,800"), fragments)?.next, 3016800);
});

test("寄附は小計と一致する場合だけ採用する", () => {
  const lines = (sub: string) => [
    ...row("（ア）個人からの寄附", "750,000", 0.6, 0.5), ...row("（イ）法人その他の団体からの寄附", "200,000", 0.64, 0.5),
    ...row("（ウ）政治団体からの寄附", "0", 0.68, 0.5), ...row("小計", sub, 0.72, 0.5),
  ];
  assert.deepEqual(donations(lines("950,000"), []), { individual: 750000, corporate: 200000, political: 0 });
  assert.equal(donations(lines("900,000"), []), null);
});
