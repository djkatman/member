import assert from "node:assert/strict";
import { test } from "node:test";
import { hereditary } from "./hereditary.ts";

const r = (kind: string, diet = true, backed = false) => ({ name: "X", kind, diet, backed });

test("父母と祖父母が国会議員なら世襲", () => {
  for (const kind of ["父", "母", "祖父", "母方祖父", "外祖父", "親", "祖父母"]) assert.ok(hereditary([r(kind)]), kind);
});

test("義理、曽祖父、伯父、国会議員でない親は含めない", () => {
  for (const kind of ["義父", "曽祖父", "高祖父", "伯父", "岳父", "兄"]) assert.equal(hereditary([r(kind)]), null, kind);
  assert.equal(hereditary([r("父", false)]), null);
});

test("裏付けのある根拠が1つでもあれば、裏付けありとする", () => {
  assert.equal(hereditary([r("父"), r("祖父", true, true)])!.backed, true);
});
