// 国会会議録検索システムAPIから、現職議員の発言を会議ごとに集計する。
// 使い方: node scripts/activity.ts [--refetch]  (先に roster.ts, wikidata.ts を実行する)
// 発言の本文は保存しない。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { BASE_SESSION } from "../web/lib/sessions.ts";
import { ROOT } from "./lib.ts";
import { rawDir, sessions } from "./sessions.ts";

const refetch = process.argv.includes("--refetch");
const DIET = await sessions(refetch);
const latest = DIET.at(-1)!.session;

type Speech = {
  name: string; yomi: string; group: string; position: string; role: string; chars: number;
};
type Meeting = {
  id: string; session: number; house: string; meeting: string; date: string; url: string; speeches: Speech[];
};
type PageData = { total: number; next: number | null; meetings: Meeting[]; fetchedAt: string };

async function page(session: number, raw: URL, start: number): Promise<PageData> {
  const file = new URL(`${start}.json`, raw);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const url = `https://kokkai.ndl.go.jp/api/meeting?sessionFrom=${session}&sessionTo=${session}` +
    `&startRecord=${start}&maximumRecords=10&recordPacking=json`;
  let json: any;
  for (let attempt = 1; ; attempt++) {
    // 利用条件: 同時に複数送らず、数秒の間隔を空ける。
    await new Promise((r) => setTimeout(r, attempt * 4000));
    try {
      const res = await fetch(url, { headers: { "User-Agent": "research-script/0.1" } });
      if (res.ok) { json = await res.json(); break; }
      if (attempt === 5) throw new Error(`会議録API ${res.status}`);
    } catch (error) {
      if (attempt === 5) throw error;
    }
  }
  const data: PageData = {
    total: json.numberOfRecords,
    next: json.nextRecordPosition ?? null,
    fetchedAt: new Date().toISOString(),
    meetings: (json.meetingRecord ?? []).map((m: any) => ({
      id: m.issueID, session: m.session, house: m.nameOfHouse, meeting: m.nameOfMeeting, date: m.date,
      url: m.meetingURL,
      speeches: m.speechRecord.filter((s: any) => s.speaker !== "会議録情報").map((s: any) => ({
        name: s.speaker ?? "", yomi: s.speakerYomi ?? "", group: s.speakerGroup ?? "",
        position: s.speakerPosition ?? "", role: s.speakerRole ?? "",
        // 冒頭の「○氏名君」と空白を除いた文字数
        chars: (s.speech ?? "").replace(/^○[^　\s]*[　\s]/, "").replace(/\s/g, "").length,
      })),
    })),
  };
  writeFileSync(file, JSON.stringify(data));
  return data;
}

const meetings = new Map<string, Meeting>();
let fetchedAt = "";
for (const s of DIET) {
  const raw = rawDir("kokkai", s, latest, refetch);
  const found = new Set<string>();
  let total = 0;
  for (let start: number | null = 1; start; ) {
    const data: PageData = await page(s.session, raw, start);
    total = data.total;
    if (data.fetchedAt > fetchedAt) fetchedAt = data.fetchedAt;
    for (const m of data.meetings) { meetings.set(m.id, m); found.add(m.id); }
    console.error(`第${s.session}回 ${found.size}/${total}`);
    start = data.next;
  }
  if (found.size !== total) throw new Error(`第${s.session}回の取得した会議数が一致しません。${raw.pathname} を消して取り直してください`);
}

// 会議名と日付のない記録(索引など)は会議ではないので除く。
for (const [id, m] of meetings) if (!m.meeting || !m.date) meetings.delete(id);

// 発言者と現職議員の照合
const VARIANTS: Record<string, string> = {
  髙: "高", 﨑: "崎", 邊: "辺", 邉: "辺", 齋: "斎", 齊: "斉", 澤: "沢", 濵: "浜", 濱: "浜",
  櫻: "桜", 廣: "広", 國: "国", 德: "徳", 惠: "恵", 眞: "真", 栁: "柳", 槇: "槙", 瀨: "瀬", 愼: "慎",
};
const norm = (s: string) => s.normalize("NFKC").replace(/[\s　]/g, "").replace(/./gu, (c) => VARIANTS[c] ?? c);
const kana = (s: string) =>
  norm(s).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/ー/g, "");

const db = new DatabaseSync(new URL("data/member.db", ROOT).pathname);
const members = db
  .prepare("SELECT p.id, p.name, p.legal_name, p.kana, x.house, x.kaiha FROM person p JOIN politician x ON x.person_id = p.id")
  .all() as { id: number; name: string; legal_name: string | null; kana: string; house: string; kaiha: string }[];
const byName = new Map<string, typeof members>();
for (const m of members) {
  for (const n of new Set([m.name, m.legal_name].filter(Boolean).map((n) => norm(n!)))) {
    byName.set(n, [...(byName.get(n) ?? []), m]);
  }
}

// 発言時の立場。質問の機会は立場で大きく違うため、分けて数える。
function category(position: string): "政府答弁" | "議事運営" | "質疑・討論など" {
  if (/大臣|政務官|官房|長官/.test(position)) return "政府答弁";
  if (/議長|委員長|会長|主査/.test(position)) return "議事運営";
  return "質疑・討論など";
}

type Total = { speeches: number; chars: number };
const totals = new Map<string, Total>(); // 議員, 会議, 立場
const unmatched = new Map<string, number>();
for (const m of meetings.values()) {
  for (const s of m.speeches) {
    if (/参考人|公述人|証人/.test(s.role)) continue;
    let found = byName.get(norm(s.name)) ?? [];
    if (found.length > 1) found = found.filter((c) => c.house === m.house); // 同姓同名は院で区別
    const person = found.length === 1 ? found[0] : undefined;
    // 同名の官僚などを除くため、読みが一致することを条件にする。
    if (!person || (s.yomi && kana(s.yomi) !== kana(person.kana))) {
      if (s.group) unmatched.set(`${s.name}(${s.group})`, (unmatched.get(`${s.name}(${s.group})`) ?? 0) + 1);
      continue;
    }
    const key = JSON.stringify([person.id, m.id, category(s.position)]);
    const t = totals.get(key) ?? { speeches: 0, chars: 0 };
    t.speeches++;
    t.chars += s.chars;
    totals.set(key, t);
  }
}

db.exec(`
  PRAGMA foreign_keys = ON;
  BEGIN;
  DROP TABLE IF EXISTS activity;
  DROP TABLE IF EXISTS meeting;
  CREATE TABLE meeting (
    id TEXT PRIMARY KEY, session INTEGER NOT NULL, house TEXT NOT NULL, name TEXT NOT NULL,
    date TEXT NOT NULL, url TEXT NOT NULL, fetched_at TEXT NOT NULL
  );
  CREATE TABLE activity (
    person_id INTEGER NOT NULL REFERENCES person(id), meeting_id TEXT NOT NULL REFERENCES meeting(id),
    category TEXT NOT NULL, speeches INTEGER NOT NULL, chars INTEGER NOT NULL,
    PRIMARY KEY (person_id, meeting_id, category)
  );
`);
const addMeeting = db.prepare("INSERT INTO meeting VALUES (?, ?, ?, ?, ?, ?, ?)");
for (const m of meetings.values()) addMeeting.run(m.id, m.session, m.house, m.meeting, m.date, m.url, fetchedAt);
const addActivity = db.prepare("INSERT INTO activity VALUES (?, ?, ?, ?, ?)");
for (const [key, t] of totals) {
  const [person, meeting, kind] = JSON.parse(key);
  addActivity.run(person, meeting, kind, t.speeches, t.chars);
}
db.exec("COMMIT");

// 集計できた指標と偏りの確認
const counted = [...meetings.values()].filter((m) => m.session >= BASE_SESSION);
const dates = counted.map((m) => m.date).sort();
const stats = db.prepare(`SELECT p.id, p.name, x.house, x.kaiha,
    COUNT(DISTINCT CASE WHEN a.category = '質疑・討論など' THEN a.meeting_id END) asked,
    COUNT(CASE WHEN a.category = '政府答弁' THEN 1 END) government,
    COUNT(CASE WHEN a.category = '議事運営' THEN 1 END) chair
  FROM person p JOIN politician x ON x.person_id = p.id LEFT JOIN (SELECT a.* FROM activity a JOIN meeting m ON m.id = a.meeting_id WHERE m.session >= ${BASE_SESSION}) a ON a.person_id = p.id
  GROUP BY p.id`).all() as { house: string; kaiha: string; asked: number; government: number; chair: number }[];
const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : 0;
};
let report = `# 国会での発言の集計\n\n- 集計の対象: 第${BASE_SESSION}回〜第${latest}回国会の会議録 ${counted.length}件`;
report += `(${dates[0]} 〜 ${dates.at(-1)})\n- 取得日: ${fetchedAt.slice(0, 10)}。会議録の公開には時間がかかるため、直近の会議は含まれない。\n- 取り込みは第${DIET[0].session}回国会から(全${meetings.size}件)。\n\n`;
report += "## 質疑・討論などで発言した会議数\n\n| 院 | 人数 | 0回 | 中央値 | 0回のうち政府・議事の役職での発言あり |\n|---|---|---|---|---|\n";
for (const house of ["衆議院", "参議院"]) {
  const list = stats.filter((s) => s.house === house);
  const zero = list.filter((s) => s.asked === 0);
  report += `| ${house} | ${list.length} | ${zero.length} | ${median(list.map((s) => s.asked))} | ${zero.filter((s) => s.government || s.chair).length} |\n`;
}
report += "\n## 会派ごとの違い(質問の機会は会派への時間配分に左右される)\n\n| 院 | 会派 | 人数 | 中央値 | 0回の割合 |\n|---|---|---|---|---|\n";
for (const house of ["衆議院", "参議院"]) {
  const groups = Map.groupBy(stats.filter((s) => s.house === house), (s) => s.kaiha);
  for (const [kaiha, list] of [...groups].filter(([, l]) => l.length >= 5).sort((a, b) => b[1].length - a[1].length)) {
    const zero = list.filter((s) => s.asked === 0).length;
    report += `| ${house} | ${kaiha} | ${list.length} | ${median(list.map((s) => s.asked))} | ${Math.round((zero / list.length) * 100)}% |\n`;
  }
}
report += `
## 集計できる指標
- 立場別(質疑・討論など / 政府答弁 / 議事運営)の、発言した会議数・発言回数・文字数

## 限界(この数字だけで議員を評価しない)
- 質問の時間は会派に配分される。与党議員は質問の機会が少ない。
- 大臣・政務官などは答弁が中心で、委員長・議長は議事の発言が中心になる。
- 出席していても発言しなければ記録に現れない。出欠は集計していない。
- 質問主意書、議員立法、採決の賛否、委員会の所属は集計していない。
- 発言の回数や文字数は、内容の質を表さない。
- 期間の途中で就任した議員(補欠選挙・繰り上げなど)は、機会が少ない。
- 地元活動、党内の政策調整など、国会の外の仕事は含まれない。
`;
writeFileSync(new URL("docs/activity.md", ROOT), report);
writeFileSync(new URL("data/activity-unmatched.txt", ROOT),
  [...unmatched].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v}\t${k}`).join("\n") + "\n");
console.log(report);
console.log(`会派があるのに照合できなかった発言者: ${unmatched.size}人`);
