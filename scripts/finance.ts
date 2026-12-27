// 総務大臣届出の国会議員関係政治団体の収支報告書(令和7年分)を取り込む。
// 使い方: node scripts/finance.ts [--refetch]  (先に roster.ts を実行する。macOS と swiftc が必要)
// 保存するのは団体ごとの総額と寄附の区分別の金額だけ。寄附者の氏名・住所は取り込まない。
// 都道府県の選挙管理委員会に届け出た団体は含まない。
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { donations, summary } from "./finance-parse.ts";
import { nameKey as key, ROOT } from "./lib.ts";
import { cachedOcr } from "./ocr-cache.ts";

const YEAR = 2025;
const INDEX = "https://www.soumu.go.jp/senkyo/seiji_s/seijishikin/reports/SS20261127/SG/index.html";
const DIR = new URL("data/raw/finance/", ROOT);
const refetch = process.argv.includes("--refetch");
mkdirSync(DIR, { recursive: true });

async function download(url: string, file: URL) {
  if (existsSync(file) && !refetch) return;
  await new Promise((r) => setTimeout(r, 1500));
  const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" }, signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const source = new URL("scripts/ocr.swift", ROOT);
const ocr = new URL("ocr", DIR);
const outdated = (file: URL) => !existsSync(file) || statSync(file).mtimeMs < statSync(source).mtimeMs;
if (outdated(ocr)) execFileSync("swiftc", ["-O", source.pathname, "-o", ocr.pathname], { stdio: "inherit" });

// 索引の表: 氏名と公職は先頭の行にだけあり、続く行は団体名と区分だけ。
const indexFile = new URL("index.html", DIR);
await download(INDEX, indexFile);
const html = new TextDecoder("shift_jis").decode(readFileSync(indexFile));
const text = (s: string) => s.replace(/<[^>]+>|&nbsp;/g, "").replace(/\s+/g, " ").trim();
const orgs: { person: string; house: string; name: string; category: string; url: string }[] = [];
let current: { person: string; house: string } | null = null;
for (const [, row] of html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)) {
  const cells = [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((m) => m[1]);
  const link = row.match(/<a[^>]+href="([^"]+\.pdf)"/);
  if (!link) continue;
  const at = cells.findIndex((c) => c.includes(link[1]));
  if (at >= 2) current = { person: text(cells[at - 2]), house: text(cells[at - 1]).replace("議員", "") };
  if (!current) throw new Error(`氏名のない行があります: ${text(row)}`);
  orgs.push({ ...current, name: text(cells[at]), category: text(cells[at + 1] ?? ""), url: new URL(link[1], INDEX).href });
}
const linked = new Set([...html.matchAll(/href="([^"]+\.pdf)"/g)].map((m) => new URL(m[1], INDEX).href));
if (new Set(orgs.map((o) => o.url)).size !== linked.size) throw new Error("索引の読み取り漏れがあります");

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare(`SELECT p.id, p.name, p.legal_name legal, x.house, f.other_terms otherHouse,
            (SELECT group_concat(e.registered, '/') FROM election e WHERE e.person_id = p.id) registered
            FROM person p JOIN politician x ON x.person_id = p.id LEFT JOIN profile f ON f.person_id = p.id`)
  .all() as { id: number; name: string; legal: string | null; house: string; otherHouse: number | null; registered: string | null }[];
// 索引の表記が名簿と違い、団体名(例: 三原じゅん子後援会)から同じ人と確認したもの。
const ALIASES: Record<string, string[]> = {
  "三原 じゅん子": ["三原順子"], "保岡 宏武": ["保岡広武"],
};
const keysOf = new Map(members.map((m) => [m.id, new Set([m.name, m.legal, ...(ALIASES[m.name] ?? []), ...(m.registered?.split("/") ?? [])].flatMap((n) => (n ? [key(n)] : [])))]));
let unmatched = 0;
const pending = new Set<string>();
const matched = orgs.flatMap((o) => {
  const names = o.person.split(/[（(）)]/).map(key).filter(Boolean);
  const same = members.filter((m) => names.some((n) => keysOf.get(m.id)!.has(n)));
  const here = same.filter((m) => m.house === o.house);
  if (here.length === 1) return [{ ...o, id: here[0].id }];
  // 院が違うのは、収支の年より後に院を移った場合。別人の資金を結び付けないよう、
  // 公式プロフィールで両院の当選を確認できる場合だけ対応づける。
  if (!here.length && same.length === 1) {
    if (same[0].otherHouse) return [{ ...o, id: same[0].id }];
    pending.add(`${same[0].name}(現在は${same[0].house}、団体の届出は${o.house})`);
  }
  unmatched++;
  return [];
});

const urls = [...new Set(matched.map((o) => o.url))];
const reports = new Map<string, Awaited<ReturnType<typeof read>>>();
async function read(file: URL) {
  const output = await cachedOcr(file.pathname, source, () => execFileSync(ocr.pathname, [file.pathname], { encoding: "utf8", maxBuffer: 1e8 }));
  const { page, lines, amounts = [] } = JSON.parse(output);
  return { page: page as number | null, summary: page ? summary(lines, amounts) : null, donations: page ? donations(lines, amounts) : null };
}
for (const [i, url] of urls.entries()) {
  const file = new URL(url.split("/").at(-1)!, DIR);
  await download(url, file);
  reports.set(url, await read(file));
  if ((i + 1) % 50 === 0) console.error(`${i + 1}/${urls.length}`);
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS finance_org;
  DROP TABLE IF EXISTS finance_report;
  CREATE TABLE finance_report (
    url TEXT PRIMARY KEY, year INTEGER NOT NULL, total INTEGER, carried INTEGER, income INTEGER, spending INTEGER, next INTEGER,
    individual INTEGER, corporate INTEGER, political INTEGER, source_id INTEGER NOT NULL REFERENCES source(id)
  );
  CREATE TABLE finance_org (
    person_id INTEGER NOT NULL REFERENCES person(id), name TEXT NOT NULL, category TEXT NOT NULL,
    url TEXT NOT NULL REFERENCES finance_report(url), UNIQUE (person_id, url)
  );
`);
const addSource = db.prepare(
  `INSERT INTO source (url, as_of, fetched_at) VALUES (?, ?, ?)
   ON CONFLICT(url) DO UPDATE SET as_of = excluded.as_of, fetched_at = excluded.fetched_at RETURNING id`,
);
const addReport = db.prepare("INSERT INTO finance_report VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
const addOrg = db.prepare("INSERT OR IGNORE INTO finance_org VALUES (?, ?, ?, ?)");
const now = new Date().toISOString();
for (const [url, r] of reports) {
  const s = r.summary, d = r.donations;
  addReport.run(url, YEAR, s?.total ?? null, s?.carried ?? null, s?.income ?? null, s?.spending ?? null, s?.next ?? null,
    d?.individual ?? null, d?.corporate ?? null, d?.political ?? null, addSource.get(url, "2026-11-27", now)!.id as number);
}
for (const o of matched) addOrg.run(o.id, o.name, o.category, o.url);
db.exec("COMMIT");

const all = [...reports.values()];
const count = (test: (r: (typeof all)[number]) => unknown) => `${all.filter(test).length}/${all.length}`;
const people = new Set(matched.map((o) => o.id));
const houses = ["衆議院", "参議院"].map((h) =>
  `| ${h} | ${members.filter((m) => m.house === h && people.has(m.id)).length}/${members.filter((m) => m.house === h).length} |`);
const report = `# 政治資金収支報告書の取り込み結果

取得日: ${now.slice(0, 10)}
出典: 総務省「政治資金収支報告書」令和7年分(令和8年11月27日公表) ${INDEX} を加工して作成

## 範囲

- 対象は**総務大臣届出**の国会議員関係政治団体だけ。都道府県の選挙管理委員会に届け出た団体は含まない。
  総務省の名簿(令和7年12月31日時点)では総務大臣届出539、都道府県届出1,370で、含まれるのは一部。
- 団体間で資金を移すことがあるため、議員ごとの合計は出さない(二重に数えることになる)。
- 「団体がない・金額がない」は、資金がないことを意味しない。

## 総務大臣届出の団体がある議員

| 院 | 人数 |
|---|---|
${houses.join("\n")}

## 読み取り

報告書は紙を読み込んだ画像のため、文字認識で読んでいる。検算が合う値だけを採用し、合わないものは空欄にする。

- 収支の総括表(収入 = 繰越 + 本年、翌年繰越 = 収入 - 支出): ${count((r) => r.summary)}
- 寄附の内訳(個人 + 法人 + 政治団体 = 小計): ${count((r) => r.donations)}
- 総括表のページが見つからない: ${count((r) => !r.page)}

検算が合っても、誤読の可能性は残る。公開前に原本と照合する。

## 対応づけていない団体

現職の議員と氏名が一致しない団体: ${unmatched}件(落選者、引退者、候補者などを含むと考えられる)

同じ氏名の現職がいるが、院が違い、両院の当選を確認できないもの(人の確認が必要):

${[...pending].map((x) => "- " + x).join("\n") || "なし"}
`;
writeFileSync(new URL("docs/finance.md", ROOT), report);
console.log(report);
