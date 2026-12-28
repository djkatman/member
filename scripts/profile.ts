// 衆参の公式プロフィールから、当選回数・委員会・生年月日・出身地・政府の役職を取り込む。
// 使い方: node scripts/profile.ts [--refetch]  (先に roster.ts を実行する)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ROOT } from "./lib.ts";
import { lower, upper } from "./profile-parse.ts";

const RAW = new URL("data/raw/profile/", ROOT);
if (process.argv.includes("--refetch")) rmSync(RAW, { recursive: true, force: true });
mkdirSync(RAW, { recursive: true });

async function get(url: string): Promise<Buffer> {
  const file = new URL(createHash("sha1").update(url).digest("hex"), RAW);
  if (!existsSync(file)) {
    for (let attempt = 1; ; attempt++) {
      await new Promise((r) => setTimeout(r, attempt * 2000));
      try {
        const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" } });
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        break;
      } catch (error) {
        if (attempt === 4) throw error;
      }
    }
  }
  return readFileSync(file);
}

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT p.id, p.name, x.house, x.terms, x.profile_url url FROM person p JOIN politician x ON x.person_id = p.id")
  .all() as { id: number; name: string; house: string; terms: string | null; url: string }[];

const results = [];
for (const m of members) {
  const upperHouse = m.house === "参議院";
  const html = new TextDecoder(upperHouse ? "utf-8" : "shift_jis").decode(await get(m.url));
  // 別人のページを取り込まないよう、氏名の読みか表記があることを確かめる。
  const compact = (s: string) => s.replace(/<[^>]+>|[\s　]/g, "");
  if (!compact(html).includes(compact(m.name).slice(0, 2))) throw new Error(`氏名がページにありません: ${m.name} ${m.url}`);
  results.push({ member: m, profile: (upperHouse ? upper : lower)(html) });
  if (results.length % 100 === 0) console.error(`${results.length}/${members.length}`);
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS profile;
  DROP TABLE IF EXISTS position;
  CREATE TABLE profile (
    person_id INTEGER PRIMARY KEY REFERENCES person(id), birth_date TEXT, birthplace TEXT,
    terms INTEGER, other_terms INTEGER, election_years TEXT, source_id INTEGER NOT NULL REFERENCES source(id)
  );
  CREATE TABLE position (
    person_id INTEGER NOT NULL REFERENCES person(id), kind TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL
  );
`);
const addSource = db.prepare(
  `INSERT INTO source (url, as_of, fetched_at) VALUES (?, ?, ?)
   ON CONFLICT(url) DO UPDATE SET as_of = excluded.as_of, fetched_at = excluded.fetched_at RETURNING id`,
);
const addProfile = db.prepare("INSERT INTO profile VALUES (?, ?, ?, ?, ?, ?, ?)");
const addPosition = db.prepare("INSERT INTO position VALUES (?, ?, ?, ?)");
const now = new Date().toISOString();
for (const { member: m, profile: p } of results) {
  const source = addSource.get(m.url, p.asOf, now)!.id as number;
  addProfile.run(m.id, p.birthDate, p.birthplace, p.terms, p.otherTerms, p.electionYears, source);
  for (const c of p.committees) addPosition.run(m.id, "委員会", c.name, c.role);
  for (const name of p.posts) addPosition.run(m.id, "政府の役職", name, "");
}
db.exec("COMMIT");

// 充足状況と、他の情報源との食い違い
const rows = (house: string) => results.filter((r) => r.member.house === house);
const cell = (house: string, test: (r: (typeof results)[number]) => boolean) =>
  `${rows(house).filter(test).length}/${rows(house).length}`;
let report = `# 公式プロフィールの取り込み結果\n\n取得日: ${now.slice(0, 10)}\n\n| 項目 | 衆議院 | 参議院 |\n|---|---|---|\n`;
for (const [label, test] of [
  ["生年月日(年月以上)", (r) => !!r.profile.birthDate], ["出身地", (r) => !!r.profile.birthplace],
  ["当選回数", (r) => r.profile.terms !== null], ["委員会", (r) => r.profile.committees.length > 0],
  ["政府の役職の記載", (r) => r.profile.posts.length > 0],
] as [string, (r: (typeof results)[number]) => boolean][]) {
  report += `| ${label} | ${cell("衆議院", test)} | ${cell("参議院", test)} |\n`;
}
const wikidata = db.prepare("SELECT value FROM fact WHERE person_id = ? AND field = 'birth_date'");
const birthDiff = results.flatMap(({ member: m, profile: p }) => {
  const other = wikidata.get(m.id)?.value as string | undefined;
  const length = Math.min(other?.length ?? 0, p.birthDate?.length ?? 0);
  return length && other!.slice(0, length) !== p.birthDate!.slice(0, length)
    ? [`${m.name}(${m.house}): 公式 ${p.birthDate} / Wikidata ${other}`] : [];
});
const termDiff = results.flatMap(({ member: m, profile: p }) =>
  m.terms && p.terms !== null && parseInt(m.terms) !== p.terms
    ? [`${m.name}: 名簿 ${m.terms} / プロフィール ${p.terms}`] : []);
const list = (items: string[]) => items.map((x) => "- " + x).join("\n") || "なし";
report += `\n衆議院の委員会はここでは取り込まない(委員名簿から committee.ts が取り込む)。政府の役職は文章から抜き出したもので、漏れがあり得る。\n`;
report += `\n## 生年月日が Wikidata と食い違う(画面では公式を表示)\n\n${list(birthDiff)}\n`;
report += `\n## 衆議院の当選回数が名簿と食い違う\n\n${list(termDiff)}\n`;
writeFileSync(new URL("docs/profile.md", ROOT), report);
console.log(report);
