import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// roster.ts は person を作り直すので、person や source を参照する表を先にすべて消す必要がある。
test("名簿の作り直しは、人や出典を参照する表をすべて消す", () => {
  const dir = new URL("../../scripts/", import.meta.url);
  const code = readdirSync(dir).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  const referencing = [...code.matchAll(/CREATE TABLE (?:IF NOT EXISTS )?(\w+) \(([^;]*?)\);/g)]
    .filter((m) => /REFERENCES (person|source)\b/.test(m[2])).map((m) => m[1]);
  const roster = readFileSync(new URL("roster.ts", dir), "utf8");
  assert.ok(referencing.includes("office"));
  assert.deepEqual(referencing.filter((t) => !roster.includes(`DROP TABLE IF EXISTS ${t};`)), []);
});
