// 直近の国政選挙の得票数を取り込む(衆議院: 第51回、参議院: 第27回・第26回)。
// 使い方: node scripts/election.ts [--refetch]  (先に roster.ts を実行する。macOS と swiftc が必要)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { type Candidate, fromDistrictSheet, fromListSheet, fromPdf, SANGIIN, SHUGIIN } from "./election-parse.ts";
import { ballotNames, nameKey, ROOT, sameDistrict } from "./lib.ts";
import { xls, xlsx } from "./sheet.ts";

const DIR = new URL("data/raw/election/", ROOT);
mkdirSync(DIR, { recursive: true });
const refetch = process.argv.includes("--refetch");

async function download(name: string) {
  const file = new URL(name, DIR);
  if (!existsSync(file) || refetch) {
    await new Promise((r) => setTimeout(r, 1500));
    const res = await fetch(`https://www.soumu.go.jp/main_content/${name}`, { headers: { "User-Agent": "research-script/0.1" } });
    if (!res.ok) throw new Error(`${res.status} ${name}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file.pathname;
}

const source = new URL("scripts/pdfchars.swift", ROOT);
const binary = new URL("pdfchars", DIR);
if (!existsSync(binary) || statSync(binary).mtimeMs < statSync(source).mtimeMs) {
  execFileSync("swiftc", ["-O", source.pathname, "-o", binary.pathname], { stdio: "inherit" });
}
const chars = (file: string) => JSON.parse(execFileSync(binary.pathname, [file], { maxBuffer: 1e9 }).toString());

const SOURCES = [
  { house: "衆議院", election: "第51回衆議院議員総選挙", date: "2026-02-08", kind: "小選挙区", file: "001061487.pdf", read: (f: string) => fromPdf(chars(f), SHUGIIN) },
  { house: "参議院", election: "第27回参議院議員通常選挙", date: "2025-07-20", kind: "選挙区", file: "001027842.xlsx", read: (f: string) => { const s = xlsx(f); return fromDistrictSheet(s, s.breaks); } },
  { house: "参議院", election: "第27回参議院議員通常選挙", date: "2025-07-20", kind: "比例代表", file: "001027823.xlsx", read: (f: string) => fromListSheet(xlsx(f)) },
  { house: "参議院", election: "第26回参議院議員通常選挙", date: "2022-07-10", kind: "選挙区", file: "000825874.pdf", read: (f: string) => fromPdf(chars(f), SANGIIN) },
  { house: "参議院", election: "第26回参議院議員通常選挙", date: "2022-07-10", kind: "比例代表", file: "000825842.xls", read: (f: string) => fromListSheet(xls(f)) },
];

// PDF の外字は文字として取り出せない。原本を目で確認した氏名を指定する(区と得票数で特定する)。
const GAIJI = [{ file: "000825874.pdf", district: "京都府", votes: 293071, name: "吉井章" }];

// 姓や名の一部だけをかなにした投票用の表記は、機械的に作れないので個別に指定する(院と名簿の氏名)。
const ALIASES: Record<string, string> = { "参議院 谷合 正明": "谷あい正明", "参議院 白川 容子": "白川よう子" };

// 読み取り漏れは、区ごとの当選者数と定数の不一致で見つける。
function check(label: string, list: Candidate[], districts: number) {
  const groups = Map.groupBy(list, (c) => c.district);
  const wrong = [...groups].filter(([, g]) => g.filter((c) => c.won).length !== g[0].seats);
  const missing = list.filter((c) => !c.name || (c.votes === null && c.district !== "比例代表"));
  const odd = [...groups.keys()].filter((d) => d !== "比例代表" && !/^(北海道|東京都|京都府|大阪府|[^\d・]{2,3}県(・[^\d・]{2,3}県)?)(第\d+区)?$/.test(d));
  if (odd.length) throw new Error(`${label}: 区名の読み取りが不正 ${odd}`);
  if (groups.size !== districts || wrong.length || missing.length) {
    throw new Error(`${label}: 区 ${groups.size}/${districts}、当選者数の不一致 ${wrong.map(([d, g]) => `${d}=${g.filter((c) => c.won).length}`)}、氏名や得票の欠け ${missing.length}`);
  }
}
const DISTRICTS: Record<string, number> = { "001061487.pdf": 289, "001027842.xlsx": 45, "000825874.pdf": 45 };

const results = [];
for (const s of SOURCES) {
  const list = s.read(await download(s.file));
  for (const g of GAIJI.filter((x) => x.file === s.file)) {
    const c = list.find((x) => x.district === g.district && x.votes === g.votes && !x.name);
    if (!c) throw new Error(`外字の指定に合う行がありません: ${g.name}`);
    c.name = g.name;
  }
  check(`${s.election} ${s.kind}`, list, DISTRICTS[s.file] ?? 1);
  console.log(`${s.election} ${s.kind}: 候補者 ${list.length}、当選 ${list.filter((c) => c.won).length}`);
  results.push({ ...s, list });
}

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname, { timeout: 30_000 });
const members = db
  .prepare("SELECT p.id, p.name, p.legal_name legal, p.kana, x.house, x.district FROM person p JOIN politician x ON x.person_id = p.id")
  .all() as { id: number; name: string; legal: string | null; kana: string; house: string; district: string }[];

const rows = [];
const ambiguous: string[] = [];
for (const r of results) {
  for (const m of members.filter((x) => x.house === r.house)) {
    const keys = new Set([...ballotNames(m.name, m.kana), ...[m.legal, ALIASES[`${m.house} ${m.name}`]].flatMap((n) => (n ? [nameKey(n)] : []))]);
    // 別人との取り違えを防ぐため、名簿の選挙区と合う候補だけを対象にする。
    const hits = r.list.filter((c) =>
      sameDistrict(m.house, m.district, r.kind, c.district) && [c.name, c.legal].some((n) => n && keys.has(nameKey(n))));
    if (hits.length > 1) ambiguous.push(`${m.name}: ${r.election} ${r.kind}`);
    if (hits.length !== 1) continue;
    const c = hits[0];
    const group = r.list.filter((x) => x.district === c.district);
    const total = r.kind === "比例代表" ? null : group.reduce((n, x) => n + x.votes!, 0);
    const rank = r.kind === "比例代表" ? null : group.filter((x) => x.votes! > c.votes!).length + 1;
    rows.push({ member: m, source: r, candidate: c, total, rank });
  }
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS election;
  CREATE TABLE election (
    person_id INTEGER NOT NULL REFERENCES person(id), election TEXT NOT NULL, date TEXT NOT NULL, kind TEXT NOT NULL,
    district TEXT NOT NULL, registered TEXT, -- 届出上の氏名。照合用で、画面に表示しない
    votes REAL, total REAL, rank INTEGER, candidates INTEGER, seats INTEGER, won INTEGER NOT NULL,
    source_id INTEGER NOT NULL REFERENCES source(id)
  );
`);
const addSource = db.prepare(
  `INSERT INTO source (url, as_of, fetched_at) VALUES (?, ?, ?)
   ON CONFLICT(url) DO UPDATE SET as_of = excluded.as_of, fetched_at = excluded.fetched_at RETURNING id`,
);
const add = db.prepare("INSERT INTO election VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
const now = new Date().toISOString();
const sources = new Map(results.map((r) => [r.file, addSource.get(`https://www.soumu.go.jp/main_content/${r.file}`, r.date, now)!.id as number]));
for (const { member: m, source: s, candidate: c, total, rank } of rows) {
  add.run(m.id, s.election, s.date, s.kind, c.district, c.legal, c.votes, total, rank, s.list.filter((x) => x.district === c.district).length, c.seats, Number(c.won), sources.get(s.file)!);
}
db.exec("COMMIT");

const found = new Set(rows.map((r) => r.member.id));
const none = members.filter((m) => !found.has(m.id));
const proportional = (m: (typeof members)[number]) => m.house === "衆議院" && m.district.includes("比");
const list = (items: string[]) => items.map((x) => "- " + x).join("\n") || "なし";
const report = `# 選挙の得票数の取り込み結果

取得日: ${now.slice(0, 10)}
出典: 総務省の選挙結果(https://www.soumu.go.jp/senkyo/senkyo_s/data/)を加工して作成

- 衆議院: 第51回(2026-02-08)の小選挙区。比例代表だけの当選者には個人の得票がない。
- 参議院: 第27回(2025-07-20)と第26回(2022-07-10)の選挙区と比例代表。特定枠は個人の得票がない。
- 補欠選挙と繰上当選は取り込んでいない。

## 結果がない議員

- 衆議院の比例代表のみ: ${none.filter(proportional).length}人
- そのほか(補欠選挙・繰上当選、または氏名の表記の違い): ${none.filter((m) => !proportional(m)).length}人

${list(none.filter((m) => !proportional(m)).map((m) => `${m.name}(${m.house} ${m.district})`))}

## 同姓同名で対応づけなかったもの

${list(ambiguous)}
`;
writeFileSync(new URL("docs/election.md", ROOT), report);
console.log(report);
