// 期間つきの記録。ある値を最初に確認した日と、最後に確認した日を持つ。
// 値が変わるか人がいなくなると、その行の last_seen は伸びなくなる。行は消さない。
import type { DatabaseSync } from "node:sqlite";

export type Observation = { key: string; value: string };

export function setup(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS member (key TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS observed (field TEXT NOT NULL, date TEXT NOT NULL, PRIMARY KEY (field, date));
    CREATE TABLE IF NOT EXISTS spell (
      key TEXT NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL,
      PRIMARY KEY (key, field, value, first_seen));
  `);
}

// その日の全員分を記録する。記録済みの日か、それより古い日なら何もしない(false)。
export function record(db: DatabaseSync, field: string, date: string, rows: Observation[]): boolean {
  const previous = (db.prepare("SELECT MAX(date) date FROM observed WHERE field = ?").get(field) as { date: string | null }).date;
  if (previous && date <= previous) return false;
  if (previous) {
    const before = (db.prepare("SELECT COUNT(DISTINCT key) n FROM spell WHERE field = ? AND last_seen = ?").get(field, previous) as { n: number }).n;
    const now = new Set(rows.map((r) => r.key)).size;
    // 取り込みの失敗を「大勢が辞めた」と記録しない。
    if (now < before * 0.9) throw new Error(`${field}: 対象が ${before}人から ${now}人に減っています。取り込みを確認してください`);
  }
  const extend = db.prepare("UPDATE spell SET last_seen = ? WHERE key = ? AND field = ? AND value = ? AND last_seen = ?");
  const open = db.prepare("INSERT OR IGNORE INTO spell VALUES (?, ?, ?, ?, ?)");
  for (const { key, value } of rows) {
    if (previous && extend.run(date, key, field, value, previous).changes > 0) continue;
    open.run(key, field, value, date, date);
  }
  db.prepare("INSERT INTO observed VALUES (?, ?)").run(field, date);
  return true;
}
