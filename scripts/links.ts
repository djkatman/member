// Wikidata から公式サイト・SNS を、Wikimedia Commons から自由に使える顔写真を取り込む。
// 使い方: node scripts/links.ts  (--refetch で取り直す。wikidata.ts の後に実行)
// 衆参の公式サイトの写真は転載できないため使わない(docs/sources.md)。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { ROOT, sparql } from "./lib.ts";
import { isFree, KINDS, plain, safeUrl } from "./links-parse.ts";

const refetch = process.argv.includes("--refetch");
const raw = new URL("data/raw/commons/", ROOT);
mkdirSync(raw, { recursive: true });
const db = new DatabaseSync(fileURLToPath(new URL("data/member.db", ROOT)));
const people = db.prepare("SELECT w.qid, w.person_id id FROM wikidata_match w JOIN politician x ON x.person_id = w.person_id ORDER BY w.qid").all() as { qid: string; id: number }[];
const ids = new Map(people.map((p) => [p.qid, p.id]));
const values = people.map((p) => `wd:${p.qid}`).join(" ");

// 終了日のあるアカウントと、非推奨の値は除く。
const { rows, fetchedAt } = await sparql(`SELECT ?p ?prop ?v WHERE {
  VALUES ?p { ${values} }
  VALUES (?prop ?claim ?value) { ${["P18", ...KINDS.map((k) => k.prop)].map((p) => `("${p}" p:${p} ps:${p})`).join(" ")} }
  ?p ?claim ?st . ?st ?value ?v ; wikibase:rank ?rank .
  FILTER(?rank != wikibase:DeprecatedRank) FILTER NOT EXISTS { ?st pq:P582 ?end }
}`);

// 写真のファイル名。1人に複数あるときは、名前順で最初のものを使う。
const files = new Map<string, string>();
for (const r of rows.filter((r) => r.prop === "P18").sort((a, b) => a.v!.localeCompare(b.v!))) {
  const name = decodeURIComponent(r.v!.split("Special:FilePath/")[1] ?? "").replace(/_/g, " ");
  if (name && !files.has(r.p!)) files.set(r.p!, name);
}

type Info = { thumburl?: string; descriptionurl?: string; extmetadata?: Record<string, { value?: string }> };
async function imageInfo(titles: string[]): Promise<Map<string, Info>> {
  const file = new URL(createHash("sha1").update(titles.join("|")).digest("hex") + ".json", raw);
  if (refetch || !existsSync(file)) {
    let res: Response;
    for (let attempt = 1; ; attempt++) {
      await new Promise((r) => setTimeout(r, 5000));
      res = await fetch("https://commons.wikimedia.org/w/api.php", {
        method: "POST",
        headers: { "User-Agent": "research-script/0.1" },
        body: new URLSearchParams({ action: "query", format: "json", prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "330", titles: titles.map((t) => `File:${t}`).join("|") }),
      });
      if (res.ok) break;
      // 利用制限(429)と一時的な障害は、指示された時間(なければ徐々に長く)待ってやり直す。
      if (attempt === 5 || (res.status !== 429 && res.status < 500)) throw new Error(`Commons ${res.status}`);
      const wait = Number(res.headers.get("retry-after")) || attempt * 60;
      console.log(`Commons ${res.status}: ${wait}秒待ってやり直します`);
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
    writeFileSync(file, await res.text());
  }
  const { query } = JSON.parse(readFileSync(file, "utf8")) as { query: { pages: Record<string, { title: string; imageinfo?: Info[] }> } };
  return new Map(Object.values(query.pages).flatMap((p) => (p.imageinfo ? [[p.title.replace(/^File:/, ""), p.imageinfo[0]]] : [])));
}

const names = [...new Set(files.values())].sort();
const info = new Map<string, Info>();
for (let i = 0; i < names.length; i += 40) for (const [k, v] of await imageInfo(names.slice(i, i + 40))) info.set(k, v);

db.exec(`
  BEGIN;
  DROP TABLE IF EXISTS link;
  DROP TABLE IF EXISTS photo;
  CREATE TABLE link (person_id INTEGER NOT NULL REFERENCES person(id), kind TEXT NOT NULL, url TEXT NOT NULL, fetched_at TEXT NOT NULL,
    PRIMARY KEY (person_id, kind, url));
  CREATE TABLE photo (person_id INTEGER PRIMARY KEY REFERENCES person(id), thumb TEXT NOT NULL, page TEXT NOT NULL,
    author TEXT NOT NULL, license TEXT NOT NULL, license_url TEXT, fetched_at TEXT NOT NULL);
`);
const addLink = db.prepare("INSERT OR IGNORE INTO link VALUES (?, ?, ?, ?)");
for (const r of rows) {
  const kind = KINDS.find((k) => k.prop === r.prop);
  const url = kind?.url(r.v!);
  if (kind && url && safeUrl(url)) addLink.run(ids.get(r.p!)!, kind.kind, url, fetchedAt);
}
const addPhoto = db.prepare("INSERT INTO photo VALUES (?, ?, ?, ?, ?, ?, ?)");
const skipped = new Map<string, number>();
for (const [qid, name] of files) {
  const i = info.get(name);
  const meta = (key: string) => plain(i?.extmetadata?.[key]?.value ?? "");
  const license = meta("LicenseShortName");
  const author = meta("Artist") || meta("Credit");
  // 撮影者の表示が必要なライセンスで、撮影者が分からないものは使わない。
  if (!i?.thumburl || !i.descriptionurl || !isFree(license) || (!author && !/CC0|Public domain/i.test(license))) {
    skipped.set(license || "情報なし", (skipped.get(license || "情報なし") ?? 0) + 1);
    continue;
  }
  const licenseUrl = i.extmetadata?.LicenseUrl?.value ?? "";
  addPhoto.run(ids.get(qid)!, i.thumburl, i.descriptionurl, author || "不明", license, safeUrl(licenseUrl) ? licenseUrl : null, fetchedAt);
}
db.exec("COMMIT");

const count = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
console.log(`写真 ${count("SELECT COUNT(*) n FROM photo")}/${people.length}人(使わなかったもの: ${[...skipped].map(([k, v]) => `${k} ${v}`).join("、") || "なし"})`);
for (const { kind } of KINDS) console.log(`${kind} ${count(`SELECT COUNT(DISTINCT person_id) n FROM link WHERE kind = '${kind}'`)}人`);
console.log(db.prepare("SELECT license, COUNT(*) n FROM photo GROUP BY license ORDER BY n DESC").all().map((r) => `${r.license} ${r.n}`).join("、"));
