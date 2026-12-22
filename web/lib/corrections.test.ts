import assert from "node:assert/strict";
import { test } from "node:test";
import { validate } from "../../admin/correction.ts";

const base = { qid: "Q1", field: "relative", action: "add", value: "山田太郎", kind: "父", url: "https://example.com/" };

test("正しい訂正は通る", () => assert.equal(validate(base).value, "山田太郎"));
test("根拠の URL は http と https だけ", () => {
  assert.throws(() => validate({ ...base, url: "" }));
  assert.throws(() => validate({ ...base, url: "javascript:alert(1)" }));
});
test("項目と操作の組み合わせを検査する", () => {
  assert.throws(() => validate({ ...base, field: "photo", action: "add" }));
  assert.throws(() => validate({ ...base, field: "toString" }));
});
