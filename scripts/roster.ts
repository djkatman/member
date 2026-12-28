// 衆参の公式サイトから現職議員の名簿を作る。
// 使い方: node scripts/roster.ts [--refetch]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const ROOT = new URL("..", import.meta.url);
const RAW = new URL("data/raw/", ROOT);
const SHUGIIN = "https://www.shugiin.go.jp/internet/itdb_annai.nsf/html/statics/";
const SANGIIN = "https://www.sangiin.go.jp/japanese/joho1/kousei/giin/222/"; // 222 = 国会回次

type Page = { url: string; html: string; fetchedAt: string };
type Member = {
  house: "衆議院" | "参議院";
  name: string;
  kana: string;
  kaiha: string;
  district: string;
  terms: string | null; // 当選回数(衆議院のみ)
  termEnd: string | null; // 任期満了(参議院のみ)
  profileUrl: string | null;
  page: Page;
};

mkdirSync(RAW, { recursive: true });
const refetch = process.argv.includes("--refetch");

async function get(file: string, url: string, encoding: string): Promise<Page> {
  const body = new URL(file, RAW);
  const meta = new URL(file + ".json", RAW);
  if (refetch || !existsSync(body) || !existsSync(meta)) {
    await new Promise((r) => setTimeout(r, 3000)); // 相手サーバーへの負荷を避ける
    const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" } });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    writeFileSync(body, Buffer.from(await res.arrayBuffer()));
    writeFileSync(meta, JSON.stringify({ url, fetchedAt: new Date().toISOString() }));
  }
  const { fetchedAt } = JSON.parse(readFileSync(meta, "utf8"));
  return { url, fetchedAt, html: new TextDecoder(encoding).decode(readFileSync(body)) };
}

const rows = (html: string, cell = /<td[^>]*>(.*?)<\/td>/gis) =>
  [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gis)].map((r) => [...r[1].matchAll(cell)].map((c) => c[1]));
const text = (cell: string) =>
  cell.replace(/<[^>]+>|&nbsp;/g, " ").replace(/[\s　]+/g, " ").trim();
const link = (cell: string, base: string) => {
  const href = cell.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
  return href ? new URL(href, base).href : null;
};

async function shugiin(): Promise<Member[]> {
  const members: Member[] = [];
  for (let i = 1; i <= 10; i++) {
    const page = await get(`shugiin-${i}.html`, `${SHUGIIN}syu/${i}giin.htm`, "shift_jis");
    for (const c of rows(page.html)) {
      if (c.length !== 5 || text(c[0]).replace(/ /g, "") === "氏名") continue;
      members.push({
        house: "衆議院",
        name: text(c[0]).replace(/君$/, ""),
        kana: text(c[1]),
        kaiha: text(c[2]),
        district: text(c[3]),
        terms: text(c[4]),
        termEnd: null,
        profileUrl: link(c[0], page.url),
        page,
      });
    }
  }
  return members;
}

async function sangiin(): Promise<Member[]> {
  const page = await get("sangiin.html", `${SANGIIN}giin.htm`, "utf-8");
  return rows(page.html)
    .filter((c) => c.length === 6 && /profile\//.test(c[0]))
    .map((c) => ({
      house: "参議院",
      name: text(c[0]),
      kana: text(c[1]),
      kaiha: text(c[2]),
      district: text(c[3]),
      terms: null,
      termEnd: text(c[4]),
      profileUrl: link(c[0], page.url),
      page,
    }));
}

// 公式の会派別人数(会派の略称 → 人数)と照合する。
function check(house: string, members: Member[], official: Map<string, number>, total: number) {
  const actual = new Map<string, number>();
  for (const m of members) actual.set(m.kaiha, (actual.get(m.kaiha) ?? 0) + 1);
  const sorted = (m: Map<string, number>) => [...m.values()].sort((a, b) => b - a).join(",");
  console.log(`${house}: 取得 ${members.length} / 公式 ${total}`);
  console.log("  会派別:", [...actual].map(([k, v]) => `${k}=${v}`).join(" "));
  console.log("  公式の会派別:", [...official].map(([k, v]) => `${k}=${v}`).join(" "));
  // 参議院の集計表は会派の正式名称で書かれているため、人数の並びで照合する。
  if (members.length !== total || sorted(actual) !== sorted(official)) {
    throw new Error(`${house}の名簿が公式の人数と一致しません`);
  }
}

async function officialCounts(file: string, url: string, encoding: string, nameCol: number) {
  const page = await get(file, url, encoding);
  const counts = new Map<string, number>();
  let total = 0;
  let vacant = 0;
  for (const c of rows(page.html, /<t[dh][^>]*>(.*?)<\/t[dh]>/gis).map((r) => r.map((x) => text(x).replace(/ /g, "")))) {
    if (c.length < 2) continue;
    const n = (s: string) => Number(s.match(/^\d+/)?.[0]);
    // 衆議院の「計」は欠員を含む定数、参議院の「合計」は現員。
    if (c[0] === "計" || c[0] === "合計") total = n(c[1]) - (c[0] === "計" ? vacant : 0);
    else if (c[0] === "欠員") vacant = n(c[1]);
    else if (c[0] !== "総定数") {
      const value = n(c[nameCol + 1] ?? "");
      if (value) counts.set(c[nameCol] || c[0], value);
    }
  }
  return { counts, total };
}

// 会派の略称と正式名称の対応
async function kaihaNames(file: string, url: string, encoding: string, house: string) {
  const page = await get(file, url, encoding);
  return rows(page.html, /<t[dh][^>]*>(.*?)<\/t[dh]>/gis)
    .map((r) => r.map((x) => text(x).replace(/ /g, "")))
    .filter((c) => c.length >= 2 && !["会派名", "計", "欠員"].includes(c[0]))
    // 衆議院の無所属は略称欄が空で、名簿では「無」と書かれる。
    .map((c) => ({ house, abbr: c[1] && !/^\d/.test(c[1]) ? c[1] : "無", name: c[0] }));
}

const lower = await shugiin();
const upper = await sangiin();
const lowerOfficial = await officialCounts("shugiin-kaiha.html", `${SHUGIIN}shiryo/kaiha_m.htm`, "shift_jis", 1);
const upperOfficial = await officialCounts("sangiin-kaiha.html", `${SANGIIN}giinsu.htm`, "utf-8", 0);
check("衆議院", lower, lowerOfficial.counts, lowerOfficial.total);
check("参議院", upper, upperOfficial.counts, upperOfficial.total);

const names = [
  ...(await kaihaNames("shugiin-kaiha.html", `${SHUGIIN}shiryo/kaiha_m.htm`, "shift_jis", "衆議院")),
  ...(await kaihaNames("sangiin-kaiha-names.html", "https://www.sangiin.go.jp/japanese/joho1/kousei/giin/kaiha/kaiha222.htm", "utf-8", "参議院")),
];
for (const m of [...lower, ...upper]) {
  if (!names.some((k) => k.house === m.house && k.abbr === m.kaiha)) throw new Error(`会派の正式名称がありません: ${m.house} ${m.kaiha}`);
}

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS activity;
  DROP TABLE IF EXISTS question;
  DROP TABLE IF EXISTS bill;
  DROP TABLE IF EXISTS vote_record;
  DROP TABLE IF EXISTS wp_relation;
  DROP TABLE IF EXISTS relation;
  DROP TABLE IF EXISTS relative;
  DROP TABLE IF EXISTS fact;
  DROP TABLE IF EXISTS wikidata_match;
  DROP TABLE IF EXISTS link;
  DROP TABLE IF EXISTS photo;
  DROP TABLE IF EXISTS finance_org;
  DROP TABLE IF EXISTS finance_report;
  DROP TABLE IF EXISTS election;
  DROP TABLE IF EXISTS relative_district;
  DROP TABLE IF EXISTS profile;
  DROP TABLE IF EXISTS position;
  DROP TABLE IF EXISTS office;
  DROP TABLE IF EXISTS party;
  DROP TABLE IF EXISTS kaiha;
  DROP TABLE IF EXISTS politician;
  DROP TABLE IF EXISTS person;
  DROP TABLE IF EXISTS source;
  CREATE TABLE source (
    id INTEGER PRIMARY KEY, url TEXT NOT NULL UNIQUE,
    as_of TEXT, fetched_at TEXT NOT NULL
  );
  CREATE TABLE kaiha (house TEXT NOT NULL, abbr TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (house, abbr));
  CREATE TABLE person (id INTEGER PRIMARY KEY, name TEXT NOT NULL, legal_name TEXT, kana TEXT NOT NULL);
  CREATE TABLE politician (
    person_id INTEGER PRIMARY KEY REFERENCES person(id),
    house TEXT NOT NULL, kaiha TEXT NOT NULL, district TEXT NOT NULL,
    terms TEXT, term_end TEXT, profile_url TEXT,
    source_id INTEGER NOT NULL REFERENCES source(id)
  );
`);
const addSource = db.prepare(
  "INSERT INTO source (url, as_of, fetched_at) VALUES (?, ?, ?) ON CONFLICT(url) DO UPDATE SET url = url RETURNING id",
);
const addPerson = db.prepare("INSERT INTO person (name, legal_name, kana) VALUES (?, ?, ?) RETURNING id");
const addPolitician = db.prepare("INSERT INTO politician VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
for (const m of [...lower, ...upper]) {
  const asOf = m.page.html.match(/(令和\d+年\d+月\d+日)現在/)?.[1] ?? null;
  const source = addSource.get(m.page.url, asOf, m.page.fetchedAt)!.id as number;
  // 参議院は「通称 [本名]」の形式がある。本名は照合用で、画面の表示には使わない。
  const [, name, legalName = null] = m.name.match(/^(.*?)(?:\s*[[［](.+)[\]］])?$/)!;
  const person = addPerson.get(name, legalName, m.kana)!.id as number;
  addPolitician.run(person, m.house, m.kaiha, m.district, m.terms, m.termEnd, m.profileUrl, source);
}
const addKaiha = db.prepare("INSERT INTO kaiha VALUES (?, ?, ?)");
for (const k of names) addKaiha.run(k.house, k.abbr, k.name);
db.exec("COMMIT");
console.log("data/member.db に登録しました");
