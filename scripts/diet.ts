// 衆参の公式サイトから、質問主意書・議員立法・参議院本会議の押しボタン投票を取り込む。
// 使い方: node scripts/diet.ts [--refetch]  (先に roster.ts を実行する)
// 質問や法案の本文は取得しない。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { ROOT } from "./lib.ts";
import { rawDir, sessions } from "./sessions.ts";

const refetch = process.argv.includes("--refetch");
const DIET = await sessions(refetch);
const SESSIONS = DIET.map((s) => s.session);
const latest = SESSIONS.at(-1)!;
const RAW = new Map(DIET.map((s) => [s.session, rawDir("diet", s, latest, refetch)]));
const SHUGIIN = "https://www.shugiin.go.jp/internet/";
const SANGIIN = "https://www.sangiin.go.jp/japanese/";

async function get(session: number, url: string): Promise<string> {
  const file = new URL(createHash("sha1").update(url).digest("hex"), RAW.get(session)!);
  if (!existsSync(file)) {
    for (let attempt = 1; ; attempt++) {
      await new Promise((r) => setTimeout(r, attempt * 2000));
      try {
        const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" } });
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        break;
      } catch (error) {
        if (attempt === 4) throw error;
      }
    }
  }
  return new TextDecoder(url.startsWith(SHUGIIN) ? "shift_jis" : "utf-8").decode(readFileSync(file));
}

const text = (html: string) => html.replace(/<[^>]+>|&nbsp;/g, " ").replace(/[\s　]+/g, " ").trim();
const rows = (html: string) => [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gis)].map((m) => m[1]);
const cells = (row: string) => [...row.matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gis)].map((m) => m[1]);
const href = (html: string, base: string) => new URL(html.match(/href\s*=\s*["']([^"']+)["']/i)![1], base).href;

const VARIANTS: Record<string, string> = {
  髙: "高", 﨑: "崎", 邊: "辺", 邉: "辺", 齋: "斎", 齊: "斉", 澤: "沢", 濵: "浜", 濱: "浜",
  櫻: "桜", 廣: "広", 國: "国", 德: "徳", 惠: "恵", 眞: "真", 栁: "柳", 槇: "槙", 瀨: "瀬", 愼: "慎",
};
const norm = (s: string) =>
  s.normalize("NFKC").replace(/[\s　]/g, "").replace(/外.{1,4}名$/, "").replace(/君$/, "").replace(/./gu, (c) => VARIANTS[c] ?? c);

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT p.id, p.name, p.legal_name, x.house FROM person p JOIN politician x ON x.person_id = p.id")
  .all() as { id: number; name: string; legal_name: string | null; house: string }[];
const ids = new Map<string, number>();
for (const m of members) {
  for (const n of [m.name, m.legal_name]) {
    if (!n) continue;
    const key = `${m.house}:${norm(n)}`;
    if (ids.has(key) && ids.get(key) !== m.id) throw new Error(`同じ院に同姓同名: ${key}`);
    ids.set(key, m.id);
  }
}
const unmatched = new Set<string>();
function find(house: string, name: string) {
  const id = ids.get(`${house}:${norm(name)}`);
  if (id === undefined) unmatched.add(`${house} ${name.replace(/君$/, "")}`);
  return id;
}

type Item = { house: string; session: number; number: number; title: string; url: string; names: string[] };

// 質問主意書
const questions: Item[] = [];
for (const session of SESSIONS) {
  const lower = `${SHUGIIN}itdb_shitsumon.nsf/html/shitsumon/kaiji${session}_l.htm`;
  for (const row of rows(await get(session, lower))) {
    const c = cells(row);
    if (!/SHITSUMON\.TEISHUTSUSHA/.test(row) || !/^\d+$/.test(text(c[0] ?? ""))) continue;
    questions.push({ house: "衆議院", session, number: Number(text(c[0])), title: text(c[1]), url: href(c[4], lower),
      names: [text(c[2])] });
  }
  const upper = `${SANGIIN}joho1/kousei/syuisyo/${session}/syuisyo.htm`;
  const page = await get(session, upper);
  // 件名の行の次の行に、番号と提出者がある。
  const pattern = /href="(meisai\/m\d+\.htm)"[^>]*>(.*?)<\/a>.*?<td headers="t\d+"[^>]*>\s*(\d+)\s*<\/td>.*?>提出者<\/th>\s*<td[^>]*>(.*?)<\/td>/gs;
  const links = new Set(page.match(/meisai\/m\d+\.htm/g)).size;
  const found = [...page.matchAll(pattern)];
  if (found.length !== links) throw new Error(`参議院の質問主意書を読み落としています: ${found.length} / ${links}`);
  for (const m of found) {
    questions.push({ house: "参議院", session, number: Number(m[3]), title: text(m[2]),
      url: new URL(m[1], upper).href, names: [text(m[4])] });
  }
}
// 番号は1から連番なので、読み落としがないかを確かめる。
for (const session of SESSIONS) {
  for (const house of ["衆議院", "参議院"]) {
    const numbers = questions.filter((q) => q.house === house && q.session === session).map((q) => q.number);
    if (!numbers.length || Math.max(...numbers) !== new Set(numbers).size) {
      throw new Error(`${house} 第${session}回の質問主意書を読み落としています (${numbers.length}件)`);
    }
  }
}

// 議員立法(対象の国会で新たに提出された法律案)
const bills: Item[] = [];
for (const session of SESSIONS) {
  const lower = `${SHUGIIN}itdb_gian.nsf/html/gian/kaiji${session}.htm`;
  const table = (await get(session, lower)).match(/<caption[^>]*>衆法の一覧<\/caption>(.*?)<\/table>/is)![1];
  for (const row of rows(table)) {
    const c = cells(row);
    if (Number(text(c[0] ?? "")) !== session) continue;
    const url = href(c[4], lower);
    const detail = rows(await get(session, url)).map((r) => cells(r).map(text));
    const list = detail.find((d) => d[0] === "議案提出者一覧")?.[1] || detail.find((d) => d[0] === "議案提出者")?.[1] || "";
    const names = list.split(/[;；]/).map((n) => n.replace(/外.+名$/, "").trim()).filter(Boolean);
    bills.push({ house: "衆議院", session, number: Number(text(c[1])), title: text(c[2]), url, names });
  }
  const upper = `${SANGIIN}joho1/kousei/gian/${session}/gian.htm`;
  const index = await get(session, upper);
  const section = index.slice(index.indexOf("法律案（参法）一覧"), index.indexOf("予算一覧", index.indexOf("法律案（参法）一覧")));
  for (const m of section.matchAll(new RegExp(`href="(\\./meisai/m\\d{3}100${session}(\\d{3})\\.htm)"[^>]*>(.*?)</a>`, "gs"))) {
    const url = new URL(m[1], upper).href;
    const proposer = rows(await get(session, url)).map((r) => cells(r).map(text)).find((d) => d[0] === "発議者")?.[1] ?? "";
    // 参議院の公式ページに載るのは筆頭の発議者だけ。
    const names = [proposer.replace(/\s*外\d+名$/, "")].filter(Boolean);
    bills.push({ house: "参議院", session, number: Number(m[2]), title: text(m[3]), url, names });
  }
}

// 参議院本会議の押しボタン投票
type Vote = { id: string; session: number; date: string; title: string; url: string; choices: [number, string][] };
const votes: Vote[] = [];
for (const session of SESSIONS) {
  const index = `${SANGIIN}touhyoulist/${session}/vote_ind.htm`;
  for (const link of (await get(session, index)).matchAll(new RegExp(`href="(${session}-(\\d{4})-v\\d+\\.htm)"`, "gi"))) {
    const url = new URL(link[1], index).href;
    const page = await get(session, url);
    const date = page.match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日\s*<br>\s*投票結果/)!;
    const total = Number(page.match(/投票総数\s*(\d+)/)![1]);
    const choices: [number, string][] = [];
    let voted = 0;
    for (const [, item] of page.matchAll(/<li class="giin">(.*?)<\/li>/gs)) {
      const [, mark, name] = item.match(/^(.*)<span class="names">(.*?)<\/span>/s)!;
      const label = text(mark).replace(/ /g, "");
      if (!["賛成", "反対", "投票なし"].includes(label)) throw new Error(`読めない投票の表示 ${url}: ${label}`);
      if (label !== "投票なし") voted++;
      const id = find("参議院", text(name));
      if (id !== undefined) choices.push([id, label]);
    }
    if (voted !== total) throw new Error(`投票数が一致しません ${url}: ${voted} / ${total}`);
    votes.push({ id: link[1].replace(".htm", ""), session,
      date: `${date[1]}-${date[2].padStart(2, "0")}-${date[3].padStart(2, "0")}`,
      title: text(page.match(/<dl class="ankenmei">.*?<dd>(.*?)<\/dd>/s)![1]), url, choices });
  }
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS diet_session;
  DROP TABLE IF EXISTS question;
  DROP TABLE IF EXISTS bill;
  DROP TABLE IF EXISTS vote_record;
  DROP TABLE IF EXISTS vote;
  CREATE TABLE diet_session (session INTEGER PRIMARY KEY, kind TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL);
  CREATE TABLE question (
    person_id INTEGER NOT NULL REFERENCES person(id), session INTEGER NOT NULL, number INTEGER NOT NULL,
    title TEXT NOT NULL, url TEXT NOT NULL
  );
  CREATE TABLE bill (
    person_id INTEGER NOT NULL REFERENCES person(id), session INTEGER NOT NULL, number INTEGER NOT NULL,
    title TEXT NOT NULL, url TEXT NOT NULL, lead INTEGER NOT NULL, UNIQUE (person_id, url)
  );
  CREATE TABLE vote (id TEXT PRIMARY KEY, session INTEGER NOT NULL, date TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL);
  CREATE TABLE vote_record (
    vote_id TEXT NOT NULL REFERENCES vote(id), person_id INTEGER NOT NULL REFERENCES person(id),
    choice TEXT NOT NULL, PRIMARY KEY (vote_id, person_id)
  );
`);
const addSession = db.prepare("INSERT INTO diet_session VALUES (?, ?, ?, ?)");
for (const s of DIET) addSession.run(s.session, s.kind, s.start, s.end);
const addQuestion = db.prepare("INSERT INTO question VALUES (?, ?, ?, ?, ?)");
for (const q of questions) {
  const id = find(q.house, q.names[0]);
  if (id !== undefined) addQuestion.run(id, q.session, q.number, q.title, q.url);
}
const addBill = db.prepare("INSERT OR IGNORE INTO bill VALUES (?, ?, ?, ?, ?, ?)");
for (const b of bills) {
  b.names.forEach((name, i) => {
    const id = find(b.house, name);
    if (id !== undefined) addBill.run(id, b.session, b.number, b.title, b.url, Number(i === 0));
  });
}
const addVote = db.prepare("INSERT INTO vote VALUES (?, ?, ?, ?, ?)");
const addRecord = db.prepare("INSERT INTO vote_record VALUES (?, ?, ?)");
for (const v of votes) {
  addVote.run(v.id, v.session, v.date, v.title, v.url);
  for (const [person, choice] of v.choices) addRecord.run(v.id, person, choice);
}
db.exec("COMMIT");

// 集計
const n = (sql: string, ...args: string[]) => db.prepare(sql).get(...args)!.n as number;
const count = (house: string, table: string) =>
  n(`SELECT COUNT(DISTINCT person_id) n FROM ${table} JOIN politician USING (person_id) WHERE house = ?`, house);
const total = (house: string) => n("SELECT COUNT(*) n FROM politician WHERE house = ?", house);
let report = `# 質問主意書・議員立法・本会議投票\n\n対象: 第${SESSIONS[0]}〜${latest}回国会。取得日: ${new Date().toISOString().slice(0, 10)}\n\n`;
report += `| | 衆議院(${total("衆議院")}人) | 参議院(${total("参議院")}人) |\n|---|---|---|\n`;
report += `| 質問主意書の件数 | ${["衆議院", "参議院"].map((h) => questions.filter((q) => q.house === h).length).join(" | ")} |\n`;
report += `| 質問主意書を出した現職 | ${count("衆議院", "question")} | ${count("参議院", "question")} |\n`;
report += `| 議員立法の件数 | ${["衆議院", "参議院"].map((h) => bills.filter((b) => b.house === h).length).join(" | ")} |\n`;
report += `| 提出者になった現職 | ${count("衆議院", "bill")} | ${count("参議院", "bill")}(筆頭のみ) |\n`;
report += `\n## 参議院本会議の押しボタン投票(${votes.length}件)\n\n`;
const rates = db.prepare(`SELECT AVG(choice <> '投票なし') rate FROM vote_record GROUP BY person_id`).all() as { rate: number }[];
for (const [label, test] of [
  ["すべて投票", (r: number) => r === 1], ["9割以上", (r: number) => r >= 0.9 && r < 1],
  ["5割以上9割未満", (r: number) => r >= 0.5 && r < 0.9], ["5割未満", (r: number) => r < 0.5],
] as [string, (r: number) => boolean][]) {
  report += `- ${label}: ${rates.filter((r) => test(r.rate)).length}人\n`;
}
report += `
## 限界
- 質問主意書は、提出しないことが活動の少なさを意味しない。政府の立場の議員は通常提出しない。
- 件数は内容の重要さを表さない。
- 衆議院の議員立法は提出者全員を数える(賛成者は数えない)。参議院は公式ページに載る筆頭の発議者だけで、共同発議者は数えていない。衆参の件数は比べられない。
- 「投票なし」の理由(欠席、棄権、病気、公務、議長など)は分からない。
- 押しボタン投票以外の採決は含まない。衆議院は議員ごとの賛否の記録を原則公開していない。
`;
writeFileSync(new URL("docs/activity-diet.md", ROOT), report);
console.log(report);
console.log("現職の名簿にない提出者・投票者:", [...unmatched].join(", "));
