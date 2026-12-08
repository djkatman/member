import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { record, setup } from "../../scripts/history-store.ts";

const spells = (db: DatabaseSync) =>
  db.prepare("SELECT key, value, first_seen f, last_seen l FROM spell ORDER BY key, first_seen").all().map((r) => Object.values(r).join(" "));

test("変化した値は新しい期間になり、前の期間と去った人の記録は残る", () => {
  const db = new DatabaseSync(":memory:");
  setup(db);
  const rows = (...values: string[]) => values.map((v) => ({ key: v[0], value: v.slice(1) }));
  const ten = (...head: string[]) => rows(...head, ..."cdefghij".split("").map((k) => `${k}X`));
  assert.ok(record(db, "kaiha", "2026-01-01", ten("a自民", "b立憲")));
  assert.ok(record(db, "kaiha", "2026-02-01", ten("a自民", "b無所属")));
  assert.ok(record(db, "kaiha", "2026-03-01", ten("a自民")));
  assert.deepEqual(spells(db).slice(0, 3), [
    "a 自民 2026-01-01 2026-03-01", "b 立憲 2026-01-01 2026-01-01", "b 無所属 2026-02-01 2026-02-01",
  ]);
  // 同じ日の再実行は何も変えない。大幅に減ったときは止める。
  assert.equal(record(db, "kaiha", "2026-03-01", []), false);
  assert.throws(() => record(db, "kaiha", "2026-04-01", rows("a自民")), /減っています/);
});

test("一度離れて戻った値は、別の期間になる", () => {
  const db = new DatabaseSync(":memory:");
  setup(db);
  for (const [date, value] of [["2026-01-01", "A"], ["2026-02-01", "B"], ["2026-03-01", "A"]]) record(db, "f", date, [{ key: "k", value }]);
  assert.equal(spells(db).length, 3);
});
