import assert from "node:assert/strict";
import { test } from "node:test";
import { message } from "./contact.ts";

test("問い合わせは内容が必須で、氏名とメールアドレスは任意", () => {
  assert.deepEqual(message({ body: " 誤りです " }), { kind: "お問い合わせ", name: "", body: "誤りです", reply: "", page: "" });
  assert.equal(message({ body: "a", name: " 山田 ", kind: "誤りの報告" }).name, "山田");
  assert.throws(() => message({ body: "  " }), /内容/);
  assert.throws(() => message({ body: "a".repeat(4001) }), /4000/);
  assert.throws(() => message({ body: "a", reply: "abc" }), /形式/);
  assert.throws(() => message({ body: "a", kind: "広告" }), /種類/);
});

test("広告に多い形の入力は受け付けない", () => {
  assert.throws(() => message({ body: "a", name: "https://example.com" }), /URL/);
  assert.throws(() => message({ body: "https://example.com ".repeat(6) }), /リンク/);
  assert.ok(message({ body: "出典 https://example.com/1 と https://example.com/2" }));
});
