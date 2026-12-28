import assert from "node:assert/strict";
import { test } from "node:test";
import { partySlug } from "./party-slug.ts";

test("政党ページの URL は英数字で、表にない政党も重ならない", () => {
  assert.equal(partySlug("自由民主党"), "ldp");
  assert.match(partySlug("新しい党"), /^p-[0-9a-f]{8}$/);
  assert.notEqual(partySlug("新しい党"), partySlug("別の党"));
});
