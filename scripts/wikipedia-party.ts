// 日本語版 Wikipedia の「所属政党」欄から、現在の政党を取り込む。
// 使い方: node scripts/wikipedia-party.ts [--refetch]  (先に wikidata.ts を実行する)
import { writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ROOT } from "./lib.ts";
import { currentParty, matchesKaiha } from "./party.ts";
import { field, memberArticles, permalink } from "./wikipedia.ts";

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare(`SELECT m.person_id id, m.qid, p.name, x.house, x.kaiha FROM wikidata_match m
    JOIN person p ON p.id = m.person_id JOIN politician x ON x.person_id = p.id ORDER BY m.qid`)
  .all() as { id: number; qid: string; name: string; house: string; kaiha: string }[];
const pages = await memberArticles(members);

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS party;
  CREATE TABLE party (
    person_id INTEGER PRIMARY KEY REFERENCES person(id), name TEXT NOT NULL, organizations TEXT NOT NULL,
    footnote INTEGER NOT NULL, matches_kaiha INTEGER, source_id INTEGER NOT NULL REFERENCES source(id)
  );
`);
const addSource = db.prepare(
  "INSERT INTO source (url, as_of, fetched_at) VALUES (?, NULL, ?) ON CONFLICT(url) DO UPDATE SET url = url RETURNING id",
);
const addParty = db.prepare("INSERT INTO party VALUES (?, ?, ?, ?, ?, ?)");
const now = new Date().toISOString();
const mismatch: string[] = [];
const done = new Set<number>();
for (const { member: m, title, text, revision } of pages) {
  const value = field(text, /所属政党/);
  const found = value ? currentParty(value) : null;
  if (!found) continue;
  const { party, organizations } = found;
  const match = matchesKaiha(party, m.kaiha);
  if (match === false) mismatch.push(`${m.name}(${m.house}): 会派 ${m.kaiha} / 政党 ${party}`);
  const source = addSource.get(permalink(title, revision), now)!.id as number;
  addParty.run(m.id, party, organizations.join("、"),
    // 過去の所属の脚注は数えない。
    Number(value!.slice(value!.lastIndexOf("→") + 1).includes("※")), match === null ? null : Number(match), source);
  done.add(m.id);
}
db.exec("COMMIT");
const missing = members.filter((m) => !done.has(m.id)).map((m) => `${m.name}(${m.house}、会派 ${m.kaiha})`);

const n = (sql: string) => db.prepare(sql).get()!.n as number;
const list = (items: string[]) => items.map((x) => "- " + x).join("\n") || "なし";
let report = `# 政党の取り込み結果\n\n情報源: 日本語版 Wikipedia の「所属政党」欄。取得日: ${now.slice(0, 10)}\n\n`;
report += `- 政党を取り込んだ現職: ${done.size} / ${members.length}人\n`;
report += `- 会派と一致: ${n("SELECT COUNT(*) n FROM party WHERE matches_kaiha = 1")}人\n`;
report += `- 会派と食い違う: ${mismatch.length}人\n`;
report += `- 会派からは確かめられない(無所属の会派など): ${n("SELECT COUNT(*) n FROM party WHERE matches_kaiha IS NULL")}人\n`;
report += `\n食い違いは誤りとは限らない。会派と政党はもともと一致しないことがある。\n中道会派の食い違いは、2026年9月の中道改革連合の分裂(公明系は公明党に復党、立憲系は民主改革の会を結成)による。\n出典: https://www.komei.or.jp/komeinews/p514111/ https://www.jiji.com/jc/article?k=2026091600098&g=pol\n公開前に1件ずつ確認する。国政政党ではない所属は「その他の政治団体」とし、団体名は別に持つ。\n\n## 会派と食い違う\n\n${list(mismatch)}\n\n## 取り込めなかった\n\n${list(missing)}\n`;
writeFileSync(new URL("docs/party.md", ROOT), report);
console.log(report);
