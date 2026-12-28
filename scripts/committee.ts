// 衆議院の公式の委員名簿から、委員会の所属を取り込む。
// 使い方: node scripts/committee.ts [--refetch]  (先に profile.ts を実行する。profile.ts は position 表を作り直す)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { committee } from "./committee-parse.ts";
import { nameKey, ROOT } from "./lib.ts";

const BASE = "https://www.shugiin.go.jp/internet/itdb_iinkai.nsf/html/iinkai/";
const RAW = new URL("data/raw/committee/", ROOT);
const refetch = process.argv.includes("--refetch");
mkdirSync(RAW, { recursive: true });

async function get(file: string): Promise<{ url: string; html: string; fetchedAt: string }> {
  const body = new URL(file, RAW), meta = new URL(`${file}.json`, RAW);
  const url = BASE + file;
  if (refetch || !existsSync(body) || !existsSync(meta)) {
    await new Promise((r) => setTimeout(r, 3000));
    const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" } });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    writeFileSync(body, Buffer.from(await res.arrayBuffer()));
    writeFileSync(meta, JSON.stringify({ fetchedAt: new Date().toISOString() }));
  }
  return { url, html: new TextDecoder("shift_jis").decode(readFileSync(body)), fetchedAt: JSON.parse(readFileSync(meta, "utf8")).fetchedAt };
}

const index = await get("list.htm");
const files = [...new Set([...index.html.matchAll(/href="(iin_[a-z0-9]+\.htm)"/gi)].map((m) => m[1]))];
if (files.length < 20) throw new Error(`委員会の一覧を読み取れません: ${files.length}件`);
const pages = [];
for (const file of files) {
  const page = await get(file);
  pages.push({ ...page, ...committee(page.html) });
}

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT p.id, p.name, p.legal_name legal, p.kana FROM person p JOIN politician x ON x.person_id = p.id WHERE x.house = '衆議院'")
  .all() as { id: number; name: string; legal: string | null; kana: string }[];

const unmatched: string[] = [];
const rows = pages.flatMap((p) => p.members.flatMap((m) => {
  // 表記が違うことがあるので、氏名で決まらなければ読みで照合する。2人以上いれば対応づけない。
  let found = members.filter((x) => [x.name, x.legal].some((n) => n && nameKey(n) === nameKey(m.name)));
  if (found.length !== 1) found = (found.length ? found : members).filter((x) => nameKey(x.kana) === nameKey(m.kana));
  if (found.length !== 1) unmatched.push(`${p.name}: ${m.name}(${m.kana})`);
  return found.length === 1 ? [{ id: found[0].id, committee: p.name, role: m.role }] : [];
}));
if (unmatched.length > rows.length * 0.02) throw new Error(`対応づけられない委員が多すぎます:\n${unmatched.join("\n")}`);

db.exec("BEGIN");
db.exec(`DELETE FROM position WHERE kind = '委員会' AND person_id IN (SELECT person_id FROM politician WHERE house = '衆議院')`);
const add = db.prepare("INSERT INTO position VALUES (?, '委員会', ?, ?)");
for (const r of rows) add.run(r.id, r.committee, r.role);
const source = db.prepare(
  "INSERT INTO source (url, as_of, fetched_at) VALUES (?, ?, ?) ON CONFLICT(url) DO UPDATE SET as_of = excluded.as_of, fetched_at = excluded.fetched_at",
);
for (const p of pages) source.run(p.url, p.asOf, p.fetchedAt);
db.exec("COMMIT");

console.log(`衆議院の委員会: ${pages.length}件、所属 ${rows.length}件、${new Set(rows.map((r) => r.id)).size}/${members.length}人`);
console.log(`対応づけられなかった委員: ${unmatched.join("、") || "なし"}`);
