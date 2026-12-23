import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { archive, departed } from "../../scripts/archive.ts";

test("名簿から消えた人は、以前の控えに情報が残る", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "archive-"));
  const source = path.join(dir, "member.db");
  const out = path.join(dir, "archive");
  const build = (date: string, names: string[], facts = true) => {
    rmSync(source, { force: true });
    const db = new DatabaseSync(source);
    db.exec(`CREATE TABLE source (id INTEGER PRIMARY KEY, fetched_at TEXT);
      CREATE TABLE person (id INTEGER PRIMARY KEY, name TEXT);
      CREATE TABLE politician (person_id INTEGER, house TEXT, district TEXT, source_id INTEGER);
      CREATE TABLE wikidata_match (person_id INTEGER, qid TEXT);
      CREATE TABLE fact (person_id INTEGER, value TEXT);
      INSERT INTO source VALUES (1, '${date}T00:00:00Z')`);
    names.forEach((name, i) => {
      db.prepare("INSERT INTO person VALUES (?, ?)").run(i, name);
      db.prepare("INSERT INTO politician VALUES (?, '衆議院', '東京1', 1)").run(i);
      if (facts) db.prepare("INSERT INTO fact VALUES (?, 'x')").run(i);
    });
    db.close();
  };
  build("2026-01-01", ["甲", "乙"]);
  const first = archive(source, out);
  build("2026-02-01", ["甲"]);
  archive(source, out);
  assert.deepEqual(departed(out).map((r) => [r.name, r.lastSeen, r.file]), [["乙", "2026-01-01", first]]);
  // 同じ日の取り込み途中の状態では上書きしない。
  build("2026-02-01", ["甲"], false);
  assert.throws(() => archive(source, out), /fact/);
  rmSync(dir, { recursive: true });
});
