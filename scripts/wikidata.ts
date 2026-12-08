// 名簿を Wikidata と照合し、生年月日・出生地・政党を追加する。
// 使い方: node scripts/wikidata.ts [--refetch]  (先に roster.ts を実行する)
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ROOT, sparql } from "./lib.ts";

const POSITION = { 衆議院: "Q17506823", 参議院: "Q14552828" } as const;
type House = keyof typeof POSITION;
// 異体字と空白の違いを吸収する。
const VARIANTS: Record<string, string> = {
  髙: "高", 﨑: "崎", 邊: "辺", 邉: "辺", 齋: "斎", 齊: "斉", 澤: "沢", 濵: "浜", 濱: "浜",
  櫻: "桜", 廣: "広", 國: "国", 德: "徳", 惠: "恵", 眞: "真", 栁: "柳", 槇: "槙", 瀨: "瀬",
};
const norm = (s: string) =>
  s.normalize("NFKC").replace(/[\s　]/g, "").replace(/./gu, (c) => VARIANTS[c] ?? c);
const hira = (s: string) =>
  norm(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT p.id, p.name, p.legal_name, p.kana, x.house FROM person p JOIN politician x ON x.person_id = p.id")
  .all() as { id: number; name: string; legal_name: string | null; kana: string; house: House }[];

// 候補: 衆参の議員経験がある存命の人物
type Candidate = { names: Set<string>; kana: Set<string>; houses: Set<House> };
const candidates = new Map<string, Candidate>();
for (const [house, position] of Object.entries(POSITION) as [House, string][]) {
  const { rows } = await sparql(`SELECT ?m ?name ?kana WHERE {
    ?m wdt:P31 wd:Q5; p:P39/ps:P39 wd:${position}.
    FILTER NOT EXISTS { ?m wdt:P570 ?died }
    { ?m rdfs:label ?name } UNION { ?m skos:altLabel ?name } FILTER(LANG(?name) = "ja")
    OPTIONAL { ?m wdt:P1814 ?kana }
  }`);
  for (const r of rows) {
    const c = candidates.get(r.m!) ?? { names: new Set(), kana: new Set(), houses: new Set() };
    c.names.add(norm(r.name!));
    if (r.kana) c.kana.add(hira(r.kana));
    c.houses.add(house);
    candidates.set(r.m!, c);
  }
}

// 議員経験が未登録の新人向けに、氏名が一致する政治家も候補にする。
const known = new Set([...candidates.values()].flatMap((c) => [...c.names]));
const missing = members.filter((m) => !known.has(norm(m.name)));
const labels = missing
  .flatMap((m) => [m.name, m.legal_name].filter(Boolean) as string[])
  .flatMap((n) => [n, n.replace(/ /g, "")])
  .map((n) => `"${n.replace(/["\\]/g, "")}"@ja`);
if (labels.length) {
  const { rows } = await sparql(`SELECT ?m ?name ?kana WHERE {
    VALUES ?name { ${labels.join(" ")} }
    ?m rdfs:label|skos:altLabel ?name; wdt:P31 wd:Q5; wdt:P106 wd:Q82955.
    FILTER NOT EXISTS { ?m wdt:P570 ?died }
    OPTIONAL { ?m wdt:P1814 ?kana }
  }`);
  for (const r of rows) {
    if (candidates.has(r.m!)) continue;
    const c = candidates.get(r.m!) ?? { names: new Set(), kana: new Set(), houses: new Set() };
    c.names.add(norm(r.name!));
    if (r.kana) c.kana.add(hira(r.kana));
    candidates.set(r.m!, c);
  }
}

// 照合。1人に絞れないもの、読みが食い違うものは紐付けず、確認待ちにする。
type Match = { qid: string; method: string };
const matches = new Map<number, Match>();
const review: string[] = [];
// 人が確認した紐付けは、自動照合より優先する。
const manual = new Map(
  readFileSync(new URL("docs/manual-matches.tsv", ROOT), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split("\t") as [string, string]),
);
for (const name of manual.keys()) {
  if (members.filter((m) => m.name === name).length !== 1) throw new Error(`手動の紐付けを1人に特定できません: ${name}`);
}
for (const m of members) {
  const confirmed = manual.get(m.name);
  if (confirmed) {
    matches.set(m.id, { qid: confirmed, method: "手動確認" });
    continue;
  }
  const names = [m.name, m.legal_name].filter(Boolean).map((n) => norm(n!));
  let found = [...candidates].filter(([, c]) => names.some((n) => c.names.has(n)));
  const sameHouse = found.filter(([, c]) => c.houses.has(m.house));
  if (sameHouse.length) found = sameHouse;
  const sameKana = found.filter(([, c]) => c.kana.has(hira(m.kana)));
  if (sameKana.length) found = sameKana;

  const label = `${m.name} (${m.house})`;
  if (found.length !== 1) {
    review.push(`${label}: 候補${found.length}件 ${found.map(([q]) => q).join(" ")}`);
    continue;
  }
  const [qid, c] = found[0];
  const kanaOk = c.kana.has(hira(m.kana));
  if (c.kana.size && !kanaOk) {
    review.push(`${label}: 読みが不一致 ${qid} ${[...c.kana].join("/")}`);
  } else if (!kanaOk && !c.houses.has(m.house)) {
    review.push(`${label}: 氏名しか一致しない ${qid}`);
  } else {
    const method = [kanaOk && "読み", c.houses.has(m.house) && "院"].filter(Boolean).join("+");
    matches.set(m.id, { qid, method: `氏名+${method}` });
  }
}
const used = [...matches.values()].map((m) => m.qid);
if (new Set(used).size !== used.length) throw new Error("同じ Wikidata 項目が複数の議員に紐付いています");

// 詳細の取得。値ごとに Wikidata 側の出典の有無も記録する。
type Fact = { qid: string; field: string; value: string; precision: string | null; referenced: number };
const facts: Fact[] = [];
let bloodCount = 0;
let fetchedAt = "";
for (let i = 0; i < used.length; i += 80) {
  const values = `VALUES ?m { ${used.slice(i, i + 80).map((q) => "wd:" + q).join(" ")} }`;
  const referenced = "BIND(EXISTS { ?s prov:wasDerivedFrom ?ref } AS ?referenced)";
  const birth = await sparql(`SELECT ?m ?value ?precision ?referenced WHERE { ${values}
    ?m p:P569 ?s. ?s a wikibase:BestRank; psv:P569 [ wikibase:timeValue ?value; wikibase:timePrecision ?precision ].
    ${referenced} }`);
  const birthplace = await sparql(`SELECT ?m ?value ?referenced WHERE { ${values}
    ?m p:P19 ?s. ?s a wikibase:BestRank; ps:P19 ?item.
    ?item rdfs:label ?value FILTER(LANG(?value) = "ja")
    ${referenced} }`);
  const party = await sparql(`SELECT ?m ?value ?referenced WHERE { ${values}
    ?m p:P102 ?s. ?s ps:P102 ?item; wikibase:rank ?rank.
    FILTER(?rank != wikibase:DeprecatedRank) FILTER NOT EXISTS { ?s pq:P582 ?end }
    ?item rdfs:label ?value FILTER(LANG(?value) = "ja")
    ${referenced} }`);
  const blood = await sparql(`SELECT ?m WHERE { ${values} ?m wdt:P1853 [] }`);
  bloodCount += new Set(blood.rows.map((r) => r.m)).size;
  fetchedAt = birth.fetchedAt;
  for (const r of birth.rows) {
    // 精度 11=日、10=月、9=年。年より粗い値は使わない。
    const precision = Number(r.precision);
    if (precision < 9) continue;
    const length = precision >= 11 ? 10 : precision === 10 ? 7 : 4;
    facts.push({ qid: r.m!, field: "birth_date", value: r.value!.slice(0, length),
      precision: precision >= 11 ? "日" : precision === 10 ? "月" : "年", referenced: Number(r.referenced === "true") });
  }
  for (const [field, result] of [["birthplace", birthplace], ["party", party]] as const) {
    for (const r of result.rows) {
      facts.push({ qid: r.m!, field, value: r.value!, precision: null, referenced: Number(r.referenced === "true") });
    }
  }
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS fact;
  DROP TABLE IF EXISTS wikidata_match;
  CREATE TABLE wikidata_match (
    person_id INTEGER PRIMARY KEY REFERENCES person(id), qid TEXT NOT NULL UNIQUE, method TEXT NOT NULL
  );
  CREATE TABLE fact (
    person_id INTEGER NOT NULL REFERENCES person(id), field TEXT NOT NULL, value TEXT NOT NULL,
    precision TEXT, referenced INTEGER NOT NULL, source_id INTEGER NOT NULL REFERENCES source(id),
    UNIQUE (person_id, field, value)
  );
`);
const addMatch = db.prepare("INSERT INTO wikidata_match VALUES (?, ?, ?)");
const addSource = db.prepare(
  "INSERT INTO source (url, as_of, fetched_at) VALUES (?, NULL, ?) ON CONFLICT(url) DO UPDATE SET fetched_at = excluded.fetched_at RETURNING id",
);
const addFact = db.prepare("INSERT OR IGNORE INTO fact VALUES (?, ?, ?, ?, ?, ?)");
for (const [person, { qid, method }] of matches) {
  addMatch.run(person, qid, method);
  const source = addSource.get(`https://www.wikidata.org/wiki/${qid}`, fetchedAt)!.id as number;
  for (const f of facts.filter((f) => f.qid === qid)) {
    addFact.run(person, f.field, f.value, f.precision, f.referenced, source);
  }
}
db.exec("COMMIT");

// 充足率と確認待ちの一覧を出力する。
const count = (sql: string, ...args: string[]) => db.prepare(sql).get(...args)!.n as number;
let report = "# Wikidata 照合結果\n\n";
report += `取得日: ${fetchedAt.slice(0, 10)}\n\n| 項目 | 衆議院 | 参議院 |\n|---|---|---|\n`;
const line = (name: string, sql: (h: House) => number) => {
  const cell = (h: House) => {
    const total = members.filter((m) => m.house === h).length;
    const n = sql(h);
    return `${n}/${total} (${Math.round((n / total) * 100)}%)`;
  };
  report += `| ${name} | ${cell("衆議院")} | ${cell("参議院")} |\n`;
};
line("照合できた", (h) =>
  count("SELECT COUNT(*) n FROM wikidata_match JOIN politician USING (person_id) WHERE house = ?", h));
for (const [field, name] of [["birth_date", "生年月日"], ["birthplace", "出生地"], ["party", "政党"]]) {
  const sql = "SELECT COUNT(DISTINCT person_id) n FROM fact JOIN politician USING (person_id) WHERE field = ? AND house = ?";
  line(name, (h) => count(sql, field, h));
  line(`${name}(出典あり)`, (h) => count(sql + " AND referenced = 1", field, h));
}
const multi = count("SELECT COUNT(*) n FROM (SELECT person_id FROM fact WHERE field = 'party' GROUP BY person_id HAVING COUNT(*) > 1)");
report += `\n- 政党が複数残っている議員: ${multi}人(終了日の未登録とみられる。現所属は判定できない)\n`;
report += `- 血液型の登録がある議員: ${bloodCount}人(本人の公表を確認できないため取り込まない)\n`;
report += `\n## 確認待ち(${review.length}件、未登録)\n\n${review.map((r) => "- " + r).join("\n")}\n`;
writeFileSync(new URL("docs/coverage.md", ROOT), report);
console.log(report);
