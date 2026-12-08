// 照合済みの議員について、政治家である親族を Wikidata から取り込む。
// 使い方: node scripts/family.ts [--refetch]  (先に roster.ts, wikidata.ts を実行する)
import { writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ROOT, sparql } from "./lib.ts";

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT m.person_id id, m.qid, x.house FROM wikidata_match m JOIN politician x USING (person_id)")
  .all() as { id: number; qid: string; house: string }[];

// [プロパティ, 議員から見た相手の続柄, 相手側に書かれていた場合の続柄]
const PROPS = [
  ["P22", "父", "子"],
  ["P25", "母", "子"],
  ["P26", "配偶者", "配偶者"],
  ["P40", "子", "親"],
  ["P3373", "兄弟姉妹", "兄弟姉妹"],
  ["P1038", "親族", "親族"],
];
const forward = PROPS.map(([p, kind]) => `(p:${p} ps:${p} "${kind}")`).join(" ");
const reverse = PROPS.map(([p, , kind]) => `(p:${p} ps:${p} "${kind}")`).join(" ");

type Link = { m: string; r: string; kind: string; referenced: number; derived: number };
const links: Link[] = [];
let fetchedAt = "";
const batches = <T>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const values = (name: string, qids: string[]) => `VALUES ?${name} { ${qids.map((q) => "wd:" + q).join(" ")} }`;

for (const batch of batches(members.map((m) => m.qid), 80)) {
  for (const [pattern, table, inverted] of [["?m ?p ?s. ?s ?ps ?r.", forward, ""], ["?r ?p ?s. ?s ?ps ?m.", reverse, "1"]]) {
    const result = await sparql(`SELECT ?m ?r ?kind ?detail ?ended ?referenced WHERE {
      ${values("m", batch)} VALUES (?p ?ps ?kind) { ${table} }
      ${pattern} ?s wikibase:rank ?rank. FILTER(?rank != wikibase:DeprecatedRank)
      OPTIONAL { ?s pq:P1039 ?type. ?type rdfs:label ?detail FILTER(LANG(?detail) = "ja") }
      BIND(EXISTS { ?s pq:P582 ?end } AS ?ended)
      BIND(EXISTS { ?s prov:wasDerivedFrom ?ref } AS ?referenced) }`);
    fetchedAt = result.fetchedAt;
    for (const row of result.rows) {
      let kind = row.kind!;
      // P1039 の続柄は「値の側が何にあたるか」を表すため、相手側の項目にある続柄は使わない。
      if (kind === "親族" && row.detail && !inverted) kind = `親族(${row.detail})`;
      if (kind === "配偶者" && row.ended === "true") kind = "元配偶者";
      links.push({ m: row.m!, r: row.r!, kind, referenced: Number(row.referenced === "true"), derived: 0 });
    }
  }
  // 祖父母と孫は、間の人物を保存せずに関係だけを取り出す。
  const parent = "(wdt:P22|wdt:P25|^wdt:P40)";
  const child = "(wdt:P40|^wdt:P22|^wdt:P25)";
  for (const [path, kind] of [[`?m ${parent} ?x. ?x ${parent} ?r.`, "祖父母"], [`?m ${child} ?x. ?x ${child} ?r.`, "孫"]]) {
    const result = await sparql(`SELECT DISTINCT ?m ?r ?sex WHERE { ${values("m", batch)} ${path} FILTER(?r != ?m)
      OPTIONAL { ?r wdt:P21 ?sex } }`);
    for (const row of result.rows) {
      // 性別が分かる祖父母は、祖父か祖母にする。
      const grand = row.sex?.endsWith("Q6581097") ? "祖父" : row.sex?.endsWith("Q6581072") ? "祖母" : "祖父母";
      links.push({ m: row.m!, r: row.r!, kind: kind === "祖父母" ? grand : kind, referenced: 0, derived: 1 });
    }
  }
}

// 親族のうち政治家だけを残す。
const relatives = new Map<string, { name: string; diet: number }>();
const all = [...new Set(links.map((l) => l.r).filter((r) => /^Q\d+$/.test(r)))];
for (const batch of batches(all, 150)) {
  const result = await sparql(`SELECT ?r ?name ?diet WHERE { ${values("r", batch)}
    ?r wdt:P31 wd:Q5; rdfs:label ?name FILTER(LANG(?name) = "ja")
    BIND(EXISTS { ?r p:P39/ps:P39 ?pos. VALUES ?pos { wd:Q17506823 wd:Q14552828 } } AS ?diet)
    FILTER(?diet || EXISTS { ?r wdt:P106 wd:Q82955 }) }`);
  for (const r of result.rows) relatives.set(r.r!, { name: r.name!, diet: Number(r.diet === "true") });
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS relation;
  DROP TABLE IF EXISTS relative;
  CREATE TABLE relative (qid TEXT PRIMARY KEY, name TEXT NOT NULL, diet INTEGER NOT NULL);
  CREATE TABLE relation (
    person_id INTEGER NOT NULL REFERENCES person(id), relative_qid TEXT NOT NULL REFERENCES relative(qid),
    kind TEXT NOT NULL, referenced INTEGER NOT NULL, derived INTEGER NOT NULL,
    source_id INTEGER NOT NULL REFERENCES source(id), UNIQUE (person_id, relative_qid, kind)
  );
`);
const addRelative = db.prepare("INSERT INTO relative VALUES (?, ?, ?)");
for (const [qid, r] of relatives) addRelative.run(qid, r.name, r.diet);
const addRelation = db.prepare(
  `INSERT INTO relation VALUES (?, ?, ?, ?, ?, (SELECT id FROM source WHERE url = ?))
   ON CONFLICT DO UPDATE SET referenced = max(referenced, excluded.referenced)`,
);
const ids = new Map(members.map((m) => [m.qid, m.id]));
// 直接の関係を先に登録し、同じ相手への推定(祖父母・孫)が重ならないようにする。
for (const l of links.sort((a, b) => a.derived - b.derived)) {
  if (!relatives.has(l.r)) continue;
  addRelation.run(ids.get(l.m)!, l.r, l.kind, l.referenced, l.derived, `https://www.wikidata.org/wiki/${l.m}`);
}
// 具体的な続柄がある相手については、続柄なしの「親族」を重ねて持たない。
db.exec(`DELETE FROM relation WHERE kind = '親族' AND EXISTS (SELECT 1 FROM relation o
  WHERE o.person_id = relation.person_id AND o.relative_qid = relation.relative_qid AND o.kind <> '親族')`);
db.exec(`DELETE FROM relation WHERE kind = '親' AND EXISTS (SELECT 1 FROM relation o
  WHERE o.person_id = relation.person_id AND o.relative_qid = relation.relative_qid AND o.kind IN ('父', '母'))`);
db.exec("COMMIT");

const n = (sql: string, ...args: string[]) => db.prepare(sql).get(...args)!.n as number;
const excluded = new Set(links.filter((l) => !relatives.has(l.r)).map((l) => l.r)).size;
let report = `# 親族関係の取り込み結果\n\n取得日: ${fetchedAt.slice(0, 10)} / 情報源: Wikidata\n\n`;
report += "| 政治家の親族が登録されている現職 | 衆議院 | 参議院 |\n|---|---|---|\n";
for (const [name, where] of [
  ["政治家の親族がいる", "1"],
  ["国会議員経験者の親族がいる", "diet = 1"],
  ["親・祖父母が国会議員経験者", "diet = 1 AND kind IN ('父', '母', '親', '祖父母', '祖父', '祖母')"],
]) {
  const cell = (house: string) => {
    const total = n("SELECT COUNT(*) n FROM politician WHERE house = ?", house);
    const count = n(`SELECT COUNT(DISTINCT person_id) n FROM relation JOIN relative ON qid = relative_qid
      JOIN politician USING (person_id) WHERE house = ? AND ${where}`, house);
    return `${count}/${total} (${((count / total) * 100).toFixed(1)}%)`;
  };
  report += `| ${name} | ${cell("衆議院")} | ${cell("参議院")} |\n`;
}
report += `\n- 登録した関係: ${n("SELECT COUNT(*) n FROM relation")}件`;
report += `(直接 ${n("SELECT COUNT(*) n FROM relation WHERE derived = 0")}件、`;
report += `うち Wikidata に出典あり ${n("SELECT COUNT(*) n FROM relation WHERE referenced = 1")}件)\n`;
report += `- 政治家と確認できないため登録しなかった親族: ${excluded}人\n`;
report += "- 登録がないことは、親族がいないことを意味しない。上の割合は下限として扱う。\n";
writeFileSync(new URL("docs/family.md", ROOT), report);
console.log(report);
