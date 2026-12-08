// 国会議員だった親族の選挙区を、日本語版 Wikipedia の本人の記事の「選挙区」欄から取り込み、地盤の重なりを集計する。
// 使い方: node scripts/district.ts  (family.ts、wikipedia-family.ts、election.ts の後に実行する)
import { writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { districtPrefectures, overlaps, rosterPrefectures } from "../web/lib/jiban.ts";
import { ROOT } from "./lib.ts";
import { field, memberArticles, permalink } from "./wikipedia.ts";

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname, { timeout: 30_000 });
const relatives = db.prepare(
  `SELECT relative_qid qid FROM relation r JOIN relative v ON v.qid = r.relative_qid WHERE v.diet = 1
   UNION SELECT relative_qid FROM wp_relation WHERE diet = 1 AND relative_qid IS NOT NULL`,
).all() as { qid: string }[];

const found = [];
for (const a of await memberArticles(relatives)) {
  const values = ["", "1", "2", "3", "4", "5", "6", "7", "8"].flatMap((n) => field(a.text, new RegExp(`選挙区${n}`)) ?? []);
  // リンクは、リンク先と表示の両方を読む。
  const text = values.join(" ").replace(/\[\[([^\]|]*)\|?([^\]]*)\]\]/g, "$1 $2").replace(/_/g, " ").replace(/ \(.*?\)/g, "");
  const prefectures = districtPrefectures(text);
  if (prefectures.length) found.push({ qid: a.member.qid, prefectures, url: permalink(a.title, a.revision) });
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS relative_district;
  CREATE TABLE relative_district (relative_qid TEXT NOT NULL, prefecture TEXT NOT NULL, source_id INTEGER NOT NULL REFERENCES source(id));
`);
const addSource = db.prepare(
  `INSERT INTO source (url, as_of, fetched_at) VALUES (?, NULL, ?)
   ON CONFLICT(url) DO UPDATE SET fetched_at = excluded.fetched_at RETURNING id`,
);
const add = db.prepare("INSERT INTO relative_district VALUES (?, ?, ?)");
const now = new Date().toISOString();
for (const f of found) {
  const source = addSource.get(f.url, now)!.id as number;
  for (const p of f.prefectures) add.run(f.qid, p, source);
}
db.exec("COMMIT");

// 集計(画面と同じ判定。親族の重複は QID でまとめる)
const prefectures = Map.groupBy(found, (f) => f.qid);
const members = db.prepare("SELECT p.id, p.name, x.house, x.district FROM person p JOIN politician x ON x.person_id = p.id").all() as
  { id: number; name: string; house: string; district: string }[];
const entries = db.prepare(
  `SELECT v.name, r.kind, r.relative_qid qid, v.diet, r.referenced backed FROM relation r JOIN relative v ON v.qid = r.relative_qid WHERE r.person_id = ?
   UNION ALL SELECT name, kind, relative_qid, diet, footnote FROM wp_relation WHERE person_id = ?`,
);
const own = db.prepare("SELECT district FROM election WHERE person_id = ? AND kind <> '比例代表'");
const rows = members.map((m) => {
  const mine = [...new Set([...rosterPrefectures(m.district), ...own.all(m.id).flatMap((e) => districtPrefectures(String(e.district)))])];
  const list = (entries.all(m.id, m.id) as { name: string; kind: string; qid: string | null; diet: number; backed: number }[])
    .map((e) => ({ name: e.name, kind: e.kind, qid: e.qid, diet: Boolean(e.diet), backed: Boolean(e.backed), prefectures: prefectures.get(e.qid!)?.[0].prefectures ?? [] }));
  return { ...m, mine, hits: overlaps(mine, list) };
});
const table = ["衆議院", "参議院"].map((house) => {
  const all = rows.filter((r) => r.house === house);
  return `| ${house} | ${all.length} | ${all.filter((r) => r.mine.length).length} | ${all.filter((r) => r.hits.length).length} |`;
});
const report = `# 地盤の重なりの集計

取得日: ${now.slice(0, 10)}

条件: 先代の親族(父母、祖父母、伯父叔父、義父など)の国会議員と、**同じ都道府県**の選挙区から出ていること。
区割りは時代で変わるため区の番号は比べない。後継指名、後援会や資金の引き継ぎを確認したものではない。

| 院 | 議員 | 都道府県の選挙区がある | 地盤の重なりあり |
|---|---|---|---|
${table.join("\n")}

親族の選挙区は、Wikipedia の本人の記事で ${found.length}/${relatives.length}人分を取得した。
取得できない親族、親族の登録漏れがあるため、人数は下限。比例代表だけの議員は判定できない。
`;
writeFileSync(new URL("docs/jiban.md", ROOT), report);
console.log(report);
