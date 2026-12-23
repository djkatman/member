// 現職の院・選挙区・会派・政党・委員会などを data/history.db に積み上げる。
// 使い方: node scripts/history.ts  (取り込みの後に実行する)
// data/member.db は作り直されるが、history.db は消さない。日付は原本を取得した日。
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { archive } from "./archive.ts";
import { type Observation, record, setup } from "./history-store.ts";
import { ROOT } from "./lib.ts";

const current = new DatabaseSync(fileURLToPath(new URL("data/member.db", ROOT)), { readOnly: true });
const history = new DatabaseSync(fileURLToPath(new URL("data/history.db", ROOT)));
setup(history);

// 人の識別は Wikidata の ID(院を移っても同じ)。ない場合は院・氏名・選挙区。
const KEY = `COALESCE(w.qid, x.house || ':' || p.name || ':' || x.district)`;
const FROM = `FROM politician x JOIN person p ON p.id = x.person_id LEFT JOIN wikidata_match w ON w.person_id = p.id`;
const FIELDS: [field: string, value: string, join: string, source: string][] = [
  ["院", "x.house", "", "x"],
  ["選挙区", "x.district", "", "x"],
  ["会派", "x.kaiha", "", "x"],
  ["政党", "t.name", "JOIN party t ON t.person_id = p.id", "t"],
  ["委員会・役職", "t.kind || ' ' || t.name || CASE WHEN t.role <> '' THEN ' ' || t.role ELSE '' END",
    "JOIN position t ON t.person_id = p.id JOIN profile f ON f.person_id = p.id", "f"],
];

history.exec("BEGIN");
const name = history.prepare("INSERT INTO member VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET name = excluded.name");
for (const row of current.prepare(`SELECT ${KEY} key, p.name ${FROM}`).all() as { key: string; name: string }[]) name.run(row.key, row.name);
for (const [field, value, join, source] of FIELDS) {
  const rows = current.prepare(
    `SELECT ${KEY} key, ${value} value, date(s.fetched_at, '+9 hours') date ${FROM} ${join} JOIN source s ON s.id = ${source}.source_id`,
  ).all() as (Observation & { date: string })[];
  if (!rows.length) continue;
  const date = rows.reduce((max, r) => (r.date > max ? r.date : max), "");
  console.log(`${field}: ${date} ${record(history, field, date, rows) ? `${rows.length}件を記録` : "記録済み"}`);
}
history.exec("COMMIT");

// 名簿から消える人の情報を残すため、member.db の控えを取る。
console.log(`控え: ${archive(fileURLToPath(new URL("data/member.db", ROOT)), fileURLToPath(new URL("data/archive", ROOT)))}`);
