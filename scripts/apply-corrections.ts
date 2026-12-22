// データベースのコピーを作り、訂正を反映する。元のデータは変えない。
// 使い方: node scripts/apply-corrections.ts <元のフォルダ> <出力先> <訂正の JSON>
import { cpSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { validate } from "../admin/correction.ts";
import { sameKind } from "../web/lib/relatives.ts";

const compact = (s: string) => s.replace(/[\s　]/g, "");

export function apply(db: DatabaseSync, rows: unknown[]) {
  db.exec("CREATE TABLE IF NOT EXISTS corrected (url TEXT PRIMARY KEY)");
  let applied = 0;
  for (const c of rows.map(validate)) { // 古いものから順に。後の訂正が優先する
    const person = db.prepare("SELECT person_id id FROM wikidata_match WHERE qid = ?").get(c.qid) as { id: number } | undefined;
    if (!person) continue; // 現職でなくなった
    const { id } = person;
    const source = () => {
      db.prepare("INSERT OR IGNORE INTO corrected VALUES (?)").run(c.url);
      const found = db.prepare("SELECT id FROM source WHERE url = ?").get(c.url) as { id: number } | undefined;
      return found?.id ?? Number(db.prepare("INSERT INTO source (url, fetched_at) VALUES (?, datetime('now'))").run(c.url).lastInsertRowid);
    };
    if (c.field === "birth_date" || c.field === "birthplace") {
      db.prepare("DELETE FROM fact WHERE person_id = ? AND field = ?").run(id, c.field);
      db.prepare("INSERT INTO fact (person_id, field, value, precision, referenced, source_id) VALUES (?, ?, ?, NULL, 1, ?)").run(id, c.field, c.value, source());
      db.prepare(`UPDATE profile SET ${c.field} = NULL WHERE person_id = ?`).run(id); // 訂正した値を表示する
    } else if (c.field === "party") {
      db.prepare("DELETE FROM party WHERE person_id = ?").run(id);
      db.prepare("INSERT INTO party (person_id, name, organizations, footnote, matches_kaiha, source_id) VALUES (?, ?, '', 1, NULL, ?)").run(id, c.value, source());
    } else if (c.field === "relative" && c.action === "add") {
      db.prepare("INSERT INTO wp_relation (person_id, kind, name, note, relative_qid, diet, footnote, source_id) VALUES (?, ?, ?, '', NULL, ?, 1, ?)")
        .run(id, c.kind, c.value, c.diet, source());
    } else if (c.field === "relative") {
      const matches = (r: { name: string; kind: string }) => compact(r.name) === compact(c.value) && (sameKind(r.kind, c.kind) || sameKind(c.kind, r.kind));
      for (const r of db.prepare("SELECT r.rowid row, v.name, r.kind FROM relation r JOIN relative v ON v.qid = r.relative_qid WHERE r.person_id = ?").all(id) as any[])
        if (matches(r)) db.prepare("DELETE FROM relation WHERE rowid = ?").run(r.row);
      for (const r of db.prepare("SELECT rowid row, name, kind FROM wp_relation WHERE person_id = ?").all(id) as any[])
        if (matches(r)) db.prepare("DELETE FROM wp_relation WHERE rowid = ?").run(r.row);
    } else if (c.field === "link") {
      db.prepare("DELETE FROM link WHERE person_id = ? AND url = ?").run(id, c.value);
      if (c.action === "add") db.prepare("INSERT INTO link (person_id, kind, url, fetched_at) VALUES (?, ?, ?, datetime('now'))").run(id, c.kind, c.value);
    } else {
      db.prepare("DELETE FROM photo WHERE person_id = ?").run(id);
    }
    applied++;
  }
  return applied;
}

if (import.meta.main) {
  const [from, to, file] = process.argv.slice(2);
  if (!file || path.resolve(from) === path.resolve(to)) throw new Error("使い方: node scripts/apply-corrections.ts <元> <出力先> <訂正の JSON>");
  const read = JSON.parse(readFileSync(file, "utf8"));
  const rows = Array.isArray(read) && read[0]?.results ? read[0].results : read; // wrangler d1 execute --json の形式
  cpSync(from, to, { recursive: true });
  const db = new DatabaseSync(path.join(to, "member.db"));
  console.log(`${apply(db, rows)}件の訂正を反映しました`);
  db.close();
}
