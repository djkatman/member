// 首相官邸の閣僚等名簿から、現職の議員の内閣の役職を取り込む(公共データ利用規約 第1.0版。出典と加工を表示する)。
// 使い方: node scripts/cabinet.ts [--refetch] [--data <member.db のあるフォルダ>]  (先に profile.ts を実行する)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { cabinet } from "./cabinet-parse.ts";
import { nameKey, ROOT } from "./lib.ts";

const SITE = "https://www.kantei.go.jp";
const RAW = new URL("data/raw/cabinet/", ROOT);
const at = process.argv.indexOf("--data");
const DATA = at < 0 ? fileURLToPath(new URL("data/", ROOT)) : path.resolve(process.argv[at + 1]);
const refetch = process.argv.includes("--refetch");
mkdirSync(RAW, { recursive: true });

async function get(file: string, url: string) {
  const body = new URL(file, RAW);
  if (refetch || !existsSync(body)) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    writeFileSync(body, Buffer.from(await res.arrayBuffer()));
  }
  return readFileSync(body, "utf8");
}

// 内閣が替わると URL の番号が変わるので、トップページから現在の名簿を探す。
const number = (await get("top.html", `${SITE}/`)).match(/\/jp\/(\d+)\/meibo\/index\.html/)?.[1];
if (!number) throw new Error("閣僚名簿の場所が分かりません");
const pages = [];
for (const file of ["index", "fukudaijin", "seimukan", "sourihosakan"]) {
  const url = `${SITE}/jp/${number}/meibo/${file}.html`;
  pages.push({ url, ...cabinet(await get(`${number}-${file}.html`, url)) });
}
if (pages[0].offices.length < 15) throw new Error(`閣僚名簿を読み取れません: ${pages[0].offices.length}人`);

const db = new DatabaseSync(path.join(DATA, "member.db"));
const members = db
  // 公開用データベース(CI)には本名の列がないので、ある場合だけ使う。
  .prepare("SELECT p.*, x.house FROM person p JOIN politician x ON x.person_id = p.id")
  .all() as { id: number; name: string; legal_name?: string | null; kana: string; house: string }[];

const unmatched: string[] = [];
const rows = pages.flatMap((page) => page.offices.flatMap((o) => {
  if (!o.house) return []; // 国会議員でない人
  const same = members.filter((m) => m.house === o.house);
  let found = same.filter((m) => [m.name, m.legal_name].some((n) => n && nameKey(n) === nameKey(o.name)));
  if (found.length !== 1) found = (found.length ? found : same).filter((m) => nameKey(m.kana) === nameKey(o.kana));
  if (found.length !== 1) unmatched.push(`${o.title}: ${o.name || o.kana}`);
  return found.length === 1 ? [{ ...o, id: found[0].id, url: page.url, asOf: page.asOf }] : [];
}));
if (unmatched.length > 3) throw new Error(`対応づけられない人が多すぎます:\n${unmatched.join("\n")}`);

db.exec(`
  BEGIN;
  DROP TABLE IF EXISTS office;
  CREATE TABLE office (person_id INTEGER NOT NULL REFERENCES person(id), title TEXT NOT NULL, period TEXT, url TEXT NOT NULL, as_of TEXT);
  DELETE FROM position WHERE kind = '内閣の役職';
`);
const addOffice = db.prepare("INSERT INTO office VALUES (?, ?, ?, ?, ?)");
// 現職の役職は position にも入れて、変化を履歴に残す。
const addPosition = db.prepare("INSERT INTO position VALUES (?, '内閣の役職', ?, '')");
for (const r of rows) {
  addOffice.run(r.id, r.title, r.period, r.url, r.asOf);
  if (!r.period) addPosition.run(r.id, r.title);
}
db.exec("COMMIT");

console.log(`内閣の役職: ${rows.filter((r) => !r.period).length}件、退任 ${rows.filter((r) => r.period).length}件`);
console.log(`対応づけられなかった人: ${unmatched.join("、") || "なし"}`);
