// 日本語版 Wikipedia の「親族(政治家)」欄から、政治家である親族を取り込む。
// 使い方: node scripts/wikipedia-family.ts [--refetch]  (先に family.ts を実行する)
// 使うのは続柄と氏名などの事実だけ。出典には取得した版の URL を残す。
import { writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ROOT, sparql } from "./lib.ts";
import { batches, field, memberArticles, permalink } from "./wikipedia.ts";

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT m.person_id id, m.qid, p.name FROM wikidata_match m JOIN person p ON p.id = m.person_id ORDER BY m.qid")
  .all() as { id: number; qid: string; name: string }[];

const KIN = /父|母|おじ|おば|兄|弟|姉|妹|夫|妻|子|男|女|甥|姪|孫|従|いとこ|はとこ|義|養|婿|嫁|舅|姑|親戚|遠縁|配偶者/;
type Entry = { kind: string; name: string; note: string; link: string | null; footnote: number };

function entries(value: string): { parsed: Entry[]; unparsed: string[] } {
  const links = new Map<string, string>();
  const flat = value
    .replace(/\{\{仮リンク\|([^|}]+)[^}]*\}\}/g, "$1")
    .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, target, label) => {
      const shown = (label || target).replace(/ \(.*\)$/, "");
      links.set(shown.replace(/[\s　]/g, ""), target.split("#")[0]);
      return shown;
    })
    .replace(/\{\{(?:nowrap|small|smaller)\|([^{}]*)\}\}/gi, "$1")
    .replace(/\{\{(?:plainlist|flatlist|ubl|unbulleted list|hlist)\s*\|/gi, "\n")
    .replace(/<br[^>]*>|<\/?li>|\|/gi, "\n")
    .replace(/\{\{|\}\}|<[^>]+>|'''?|&nbsp;/g, "");
  const parsed: Entry[] = [];
  const unparsed: string[] = [];
  for (const raw of flat.split("\n")) {
    const footnote = Number(raw.includes("※"));
    const line = raw
      .replace(/※/g, "")
      .replace(/^[\s*#:;・]+/, "")
      .replace(/^([^（(・：:]+)[（(](父方|母方)[）)]/, "$2$1") // 「祖父（母方）・氏名」の形式
      .trim();
    if (!line) continue;
    const paren = line.match(/^(.*?)[（(](.*)[）)]/);
    const head = (paren ? paren[1] : line).trim();
    const inside = paren ? paren[2] : "";
    let kind = "", name = "", note = inside;
    // 空白区切りは姓名の区切りと紛らわしいため、続柄の語と完全に一致する場合だけ認める。
    const before =
      head.match(/^([^・：:]{1,15})[・：:]\s*(.+)$/) ??
      head.match(/^((?:父方|母方)?の?(?:高|曾|曽|大|義)?(?:祖父|祖母|伯父|叔父|伯母|叔母|父|母|兄|弟|姉|妹))[\s　]+(.+)$/);
    const first = inside.split(/[、,・]/)[0];
    if (before && KIN.test(before[1])) [, kind, name] = before;
    else if (paren && first.length <= 12 && KIN.test(first) && !/大臣|議員|知事|長$/.test(first)) {
      kind = first; name = head; note = inside.slice(first.length + 1);
    }
    name = name.replace(/[\s　]/g, "");
    if (!kind || !name || name.length > 15) { unparsed.push(line); continue; }
    parsed.push({ kind: kind.trim(), name, note, link: links.get(name) ?? null, footnote });
  }
  return { parsed, unparsed };
}

type Found = Entry & { person: number; revision: number; title: string };
const found: Found[] = [];
const unparsed: string[] = [];
let withArticle = 0, withField = 0;
for (const { member: m, title, text, revision } of await memberArticles(members)) {
  withArticle++;
  const value = field(text, /親族\s*[（(]\s*政治家\s*[）)]/);
  if (!value) continue;
  withField++;
  const result = entries(value);
  unparsed.push(...result.unparsed.map((u) => `${m.name}: ${u.slice(0, 80)}`));
  for (const e of result.parsed) found.push({ ...e, person: m.id, revision, title });
}

// 記事へのリンクがある親族は、Wikidata でも政治家かどうかを確認する。
const linked = new Map<string, { qid: string; diet: boolean; politician: boolean }>();
for (const batch of batches([...new Set(found.flatMap((f) => (f.link ? [f.link] : [])))], 100)) {
  const { rows } = await sparql(`SELECT ?title ?r ?diet ?politician WHERE {
    VALUES ?title { ${batch.map((t) => JSON.stringify(t) + "@ja").join(" ")} }
    ?w schema:name ?title; schema:isPartOf <https://ja.wikipedia.org/>; schema:about ?r. ?r wdt:P31 wd:Q5.
    BIND(EXISTS { ?r p:P39/ps:P39 ?pos. VALUES ?pos { wd:Q17506823 wd:Q14552828 } } AS ?diet)
    BIND(EXISTS { ?r wdt:P106 wd:Q82955 } AS ?politician) }`);
  for (const r of rows) {
    linked.set(r.title!, { qid: r.r!, diet: r.diet === "true", politician: r.politician === "true" });
  }
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS wp_relation;
  CREATE TABLE wp_relation (
    person_id INTEGER NOT NULL REFERENCES person(id), kind TEXT NOT NULL, name TEXT NOT NULL,
    note TEXT NOT NULL, relative_qid TEXT, diet INTEGER NOT NULL, footnote INTEGER NOT NULL,
    source_id INTEGER NOT NULL REFERENCES source(id), UNIQUE (person_id, name, kind)
  );
`);
const addSource = db.prepare(
  "INSERT INTO source (url, as_of, fetched_at) VALUES (?, NULL, ?) ON CONFLICT(url) DO UPDATE SET url = url RETURNING id",
);
const addRelation = db.prepare("INSERT OR IGNORE INTO wp_relation VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
const now = new Date().toISOString();
const skipped: string[] = [];
for (const f of found) {
  const item = f.link ? linked.get(f.link) : undefined;
  const note = f.note.replace(/秘書|候補/g, "×$&");
  const office = /(議員|大臣|知事|市長|町長|村長|区長|首相|総理|議長)(?!×)/.test(note);
  if (!office && !item?.politician && !item?.diet) { skipped.push(`${f.name}(${f.kind})`); continue; }
  // 貴族院だけの経歴は国会議員に数えない。
  const diet = item?.diet || /(衆議院|参議院|衆院|参院|国会)(議員|議長)(?!×)|首相|総理|(?<!副)大臣/.test(note);
  const url = permalink(f.title, f.revision);
  const source = addSource.get(url, now)!.id as number;
  addRelation.run(f.person, f.kind, f.name, f.note, item?.qid ?? null, Number(diet), f.footnote, source);
}
db.exec("COMMIT");

// Wikidata 分と合わせた集計。直系は父母と祖父母(曾祖父・義父などは含めない)。
const DIRECT = /^(?:(?:父方|母方)の?|外)?(?:実)?(?:父|母|祖父|祖母)$/;
type Row = { house: string; person_id: number; kind: string; diet: number };
const wp = db.prepare("SELECT house, person_id, kind, diet FROM wp_relation JOIN politician USING (person_id)").all() as Row[];
const wd = db
  .prepare("SELECT house, person_id, kind, diet FROM relation JOIN relative ON qid = relative_qid JOIN politician USING (person_id)")
  .all() as Row[];
const isDirect = (r: Row) => r.diet === 1 && (DIRECT.test(r.kind) || r.kind === "親" || r.kind === "祖父母");
let report = `# 親族関係(Wikidata と日本語版 Wikipedia の合算)\n\n取得日: ${now.slice(0, 10)}\n\n`;
for (const [heading, filter] of [
  ["政治家の親族がいる", () => true],
  ["国会議員経験者の親族がいる", (r: Row) => r.diet === 1],
  ["父母・祖父母が国会議員経験者", isDirect],
] as [string, (r: Row) => boolean][]) {
  report += `## ${heading}\n\n| 院 | Wikidata | Wikipedia | 合算 |\n|---|---|---|---|\n`;
  for (const house of ["衆議院", "参議院"]) {
    const total = db.prepare("SELECT COUNT(*) n FROM politician WHERE house = ?").get(house)!.n as number;
    const ids = (rows: Row[]) => new Set(rows.filter((r) => r.house === house && filter(r)).map((r) => r.person_id));
    const cell = (s: Set<number>) => `${s.size} (${((s.size / total) * 100).toFixed(1)}%)`;
    report += `| ${house}(${total}人) | ${cell(ids(wd))} | ${cell(ids(wp))} | ${cell(ids([...wd, ...wp]))} |\n`;
  }
  report += "\n";
}
const n = (sql: string) => db.prepare(sql).get()!.n as number;
report += `- 記事がある議員: ${withArticle}人、「親族(政治家)」欄に記入がある議員: ${withField}人\n`;
report += `- Wikipedia から登録した関係: ${n("SELECT COUNT(*) n FROM wp_relation")}件`;
report += `(欄に脚注があるもの ${n("SELECT COUNT(*) n FROM wp_relation WHERE footnote = 1")}件)\n`;
report += `- 政治家と確認できず登録しなかった記載: ${skipped.length}件\n`;
report += `- 形式を読み取れなかった記載: ${unparsed.length}件\n`;
report += "- 欄の記入漏れがあるため、割合は下限として扱う。\n";
writeFileSync(new URL("docs/family-combined.md", ROOT), report);
writeFileSync(new URL("data/family-unparsed.txt", ROOT), unparsed.join("\n") + "\n");
console.log(report);
