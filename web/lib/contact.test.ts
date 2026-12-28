import assert from "node:assert/strict";
import { test } from "node:test";
import { message } from "./contact.ts";

test("問い合わせは内容が必須で、返信先は任意", () => {
  assert.deepEqual(message({ body: " 誤りです " }), { body: "誤りです", reply: "", page: "" });
  assert.throws(() => message({ body: "  " }), /内容/);
  assert.throws(() => message({ body: "a".repeat(4001) }), /4000/);
  assert.throws(() => message({ body: "a", reply: "abc" }), /形式/);
});
