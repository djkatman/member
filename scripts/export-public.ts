// 公開してよい内容だけのデータベースを public-data/ に作る(CI のビルドに使う)。
// 使い方: node scripts/export-public.ts  (取り込みと history.ts の後に実行し、結果をコミットする)
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { departed } from "./archive.ts";

const root = path.join(import.meta.dirname, "..");
const out = path.join(root, "public-data");

// 画面が読む表。ここにない表は公開しない(新しい表を画面で使うときに追加する)。
const TABLES: Record<string, string[]> = {
  "member.db": [
    "source", "kaiha", "person", "politician", "wikidata_match", "fact", "relative", "relation", "wp_relation", "party",
    "link", "photo", "diet_session", "meeting", "activity", "question", "bill", "vote", "vote_record", "profile", "position", "office",
    "election", "relative_district", "finance_report", "finance_org",
  ],
  "history.db": ["member", "observed", "spell"],
};

mkdirSync(out, { recursive: true });
for (const [file, keep] of Object.entries(TABLES)) {
  const target = path.join(out, file);
  rmSync(target, { force: true });
  const source = new DatabaseSync(path.join(root, "data", file), { readOnly: true });
  source.prepare("VACUUM INTO ?").run(target);
  source.close();

  const db = new DatabaseSync(target);
  db.exec("PRAGMA foreign_keys = OFF");
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
  for (const { name } of tables) if (!keep.includes(name)) db.exec(`DROP TABLE "${name}"`);
  if (file === "member.db") {
    db.exec("ALTER TABLE person DROP COLUMN legal_name"); // 照合用の本名
    // 名簿から消えた議員は、控えから公開してよい項目だけを入れる。
    db.exec("CREATE TABLE departed (key TEXT PRIMARY KEY, name TEXT NOT NULL, house TEXT NOT NULL, district TEXT NOT NULL, party TEXT NOT NULL, last_seen TEXT NOT NULL)");
    const add = db.prepare("INSERT INTO departed VALUES (?, ?, ?, ?, ?, ?)");
    for (const d of departed(path.join(root, "data", "archive"))) {
      const old = new DatabaseSync(d.file, { readOnly: true });
      const party = old.prepare(
        `SELECT t.name FROM party t JOIN person p ON p.id = t.person_id JOIN politician x ON x.person_id = p.id
         LEFT JOIN wikidata_match w ON w.person_id = p.id WHERE COALESCE(w.qid, x.house || ':' || p.name || ':' || x.district) = ?`,
      ).get(d.key) as { name: string } | undefined;
      old.close();
      add.run(d.key, d.name, d.house, d.district, party?.name ?? "", d.lastSeen);
    }
    db.exec("DELETE FROM fact WHERE field NOT IN ('birth_date', 'birthplace')"); // 画面で使わない値(Wikidata の政党など)
  }
  db.exec("VACUUM"); // 消した値をファイルに残さない
  db.close();
  console.log(target);
}
