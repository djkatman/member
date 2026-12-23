// data/member.db の控えを、名簿の取得日ごとに data/archive/ へ残す。
// member.db は取り込みのたびに作り直されるので、落選・辞職などで名簿から消えた議員の情報はここにだけ残る。
// history.ts の最後に呼ぶ。単独で実行すると、控えにいて現職にいない人を一覧にする: node scripts/archive.ts
// 控えには本名(照合用)が含まれるので、公開しない(data/ は Git の管理外)。
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const NAME = /^member-(\d{4}-\d{2}-\d{2})\.db$/;

function filled(file: string): string[] {
  const db = new DatabaseSync(file, { readOnly: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[];
  const result = tables.map((t) => t.name).filter((t) => db.prepare(`SELECT 1 FROM "${t}" LIMIT 1`).get());
  db.close();
  return result;
}

export function archive(source: string, dir: string): string {
  const db = new DatabaseSync(source, { readOnly: true });
  const { date } = db.prepare(
    "SELECT date(MAX(s.fetched_at), '+9 hours') date FROM politician x JOIN source s ON s.id = x.source_id",
  ).get() as { date: string | null };
  if (!date) throw new Error("名簿が空なので、控えを作りません");
  mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `member-${date}.db`);
  const next = `${target}.tmp`;
  rmSync(next, { force: true });
  db.prepare("VACUUM INTO ?").run(next);
  db.close();
  // 同じ日の控えは置き換える。ただし、取り込みの途中の状態で、そろっている控えを上書きしない。
  if (existsSync(target)) {
    const now = new Set(filled(next));
    const lost = filled(target).filter((t) => !now.has(t));
    if (lost.length) {
      rmSync(next);
      throw new Error(`控えにある表が空です(${lost.join("、")})。取り込みを最後まで実行してください`);
    }
  }
  renameSync(next, target);
  return target;
}

export type Departed = { key: string; name: string; house: string; district: string; lastSeen: string; file: string };

// いちばん新しい控えにいない人。file と lastSeen は、その人が最後に載っていた控え。理由(落選・辞職など)は分からない。
export function departed(dir: string): Departed[] {
  if (!existsSync(dir)) return [];
  const files = readdirSync(dir).filter((f) => NAME.test(f)).sort();
  const seen = new Map<string, Departed>();
  let current = new Set<string>();
  for (const f of files) {
    const file = path.join(dir, f);
    const db = new DatabaseSync(file, { readOnly: true });
    // キーは history.ts と同じ(Wikidata の ID。ない場合は院・氏名・選挙区)。
    const rows = db.prepare(
      `SELECT COALESCE(w.qid, x.house || ':' || p.name || ':' || x.district) key, p.name, x.house, x.district
       FROM politician x JOIN person p ON p.id = x.person_id LEFT JOIN wikidata_match w ON w.person_id = p.id`,
    ).all() as Pick<Departed, "key" | "name" | "house" | "district">[];
    db.close();
    current = new Set(rows.map((r) => r.key));
    for (const r of rows) seen.set(r.key, { ...r, lastSeen: NAME.exec(f)![1], file });
  }
  return [...seen.values()].filter((r) => !current.has(r.key));
}

if (import.meta.main) {
  const gone = departed(path.join(import.meta.dirname, "..", "data", "archive"));
  for (const r of gone) console.log(`${r.name}\t${r.house}\t${r.district}\t最後の確認 ${r.lastSeen}`);
  console.log(`現職の名簿にいない人: ${gone.length}人`);
}
