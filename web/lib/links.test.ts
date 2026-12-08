import assert from "node:assert/strict";
import { test } from "node:test";
import { isFree, KINDS, plain, safeUrl } from "../../scripts/links-parse.ts";

test("自由に使えるライセンスだけを通す", () => {
  for (const ok of ["CC BY 4.0", "CC BY-SA 3.0", "CC0", "Public domain", "GJSTU 2.0"]) assert.ok(isFree(ok), ok);
  for (const no of ["CC BY-NC 4.0", "CC BY-ND 2.0", "Fair use", "", "All rights reserved"]) assert.ok(!isFree(no), no);
});

test("URL は http(s) だけを使い、アカウント名は埋め込みに使えない文字を逃がす", () => {
  assert.ok(!safeUrl("javascript:alert(1)"));
  assert.ok(safeUrl("https://example.jp/a"));
  assert.equal(KINDS[1].url("a/b"), "https://x.com/a%2Fb");
  assert.equal(plain('<a href="x">Taro &amp; Co</a>'), "Taro & Co");
});
