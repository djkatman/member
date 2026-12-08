// ビルド時に ../data/member.db を読む。本名(legal_name)は取り出さない。
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Person } from "./graph.ts";
import { districtPrefectures, overlaps, rosterPrefectures } from "./jiban.ts";
import { type Entry, mergeRelatives } from "./relatives.ts";

let handle: DatabaseSync | undefined;
const db = () => (handle ??= new DatabaseSync(path.join(process.cwd(), "../data/member.db"), { readOnly: true }));
const all = <T>(sql: string, ...args: (string | number)[]) =>
  db().prepare(sql).all(...args).map((row) => ({ ...row })) as T[];

export type Member = {
  id: number; qid: string; name: string; kana: string; house: string; kaiha: string;
  district: string; terms: string | null; termEnd: string | null; profileUrl: string | null;
  sourceUrl: string; asOf: string | null;
};
export type Fact = { field: string; value: string; precision: string | null; referenced: number; url: string };

export const members = () =>
  all<Member>(`SELECT p.id, m.qid, p.name, p.kana, x.house, x.kaiha, x.district, x.terms,
      x.term_end termEnd, x.profile_url profileUrl, s.url sourceUrl, s.as_of asOf
    FROM person p JOIN politician x ON x.person_id = p.id JOIN wikidata_match m ON m.person_id = p.id
    JOIN source s ON s.id = x.source_id ORDER BY p.kana`);

export const facts = (id: number) =>
  all<Fact>(`SELECT field, value, precision, referenced, url FROM fact JOIN source ON id = source_id
    WHERE person_id = ? AND field IN ('birth_date', 'birthplace')`, id);

export function relatives(id: number) {
  const entries = [
    ...all<Entry>(`SELECT v.name, r.kind, v.qid, '' note, 'Wikidata' origin, v.diet, r.referenced backed, s.url
      FROM relation r JOIN relative v ON v.qid = r.relative_qid JOIN source s ON s.id = r.source_id
      WHERE r.person_id = ?`, id),
    ...all<Entry>(`SELECT name, kind, relative_qid qid, note, 'Wikipedia' origin, diet, footnote backed, s.url
      FROM wp_relation JOIN source s ON s.id = source_id WHERE person_id = ?`, id),
  ];
  return mergeRelatives(entries.map((e) => ({ ...e, backed: Boolean(e.backed), diet: Boolean(e.diet) })));
}

export type Activity = { category: string; meetings: number; speeches: number; chars: number };

export const activity = (id: number) =>
  all<Activity>(`SELECT category, COUNT(*) meetings, SUM(speeches) speeches, SUM(chars) chars
    FROM activity WHERE person_id = ? GROUP BY category`, id);

export const recentMeetings = (id: number) =>
  all<{ date: string; house: string; name: string; url: string; category: string }>(
    `SELECT date, house, name, url, category FROM activity JOIN meeting ON meeting.id = meeting_id
     WHERE person_id = ? ORDER BY date DESC, name LIMIT 10`, id);

export const period = () =>
  all<{ first: string; last: string }>("SELECT MIN(date) first, MAX(date) last FROM meeting")[0];

// 比較の目安: 同じ院・同じ会派で、質疑・討論などの発言がある会議数の中央値
export function peerMedian(house: string, kaiha: string) {
  const counts = all<{ n: number }>(
    `SELECT COUNT(a.meeting_id) n FROM politician x
     LEFT JOIN activity a ON a.person_id = x.person_id AND a.category = '質疑・討論など'
     WHERE x.house = ? AND x.kaiha = ? GROUP BY x.person_id ORDER BY n`, house, kaiha).map((r) => r.n);
  const middle = (counts.length - 1) / 2;
  return { size: counts.length, median: (counts[Math.floor(middle)] + counts[Math.ceil(middle)]) / 2 };
}

type Document = { session: number; number: number; title: string; url: string };

export const questions = (id: number) =>
  all<Document>("SELECT session, number, title, url FROM question WHERE person_id = ? ORDER BY session DESC, number DESC", id);

export const bills = (id: number) =>
  all<Document & { lead: number }>(
    "SELECT session, number, title, url, lead FROM bill WHERE person_id = ? ORDER BY session DESC, number DESC", id);

export const votes = (id: number) =>
  all<{ choice: string; n: number }>("SELECT choice, COUNT(*) n FROM vote_record WHERE person_id = ? GROUP BY choice", id);

export const kaihaName = (house: string, abbr: string) => {
  const name = all<{ name: string }>("SELECT name FROM kaiha WHERE house = ? AND abbr = ?", house, abbr)[0]?.name ?? abbr;
  return name === "各派に属しない議員" ? "無所属" : name; // 衆議院の表記にそろえる
};

export const party = (id: number) =>
  all<{ name: string; organizations: string; footnote: number; matches: number | null; url: string }>(
    "SELECT name, organizations, footnote, matches_kaiha matches, url FROM party JOIN source ON id = source_id WHERE person_id = ?", id)[0];

export type Official = {
  birthDate: string | null; birthplace: string | null; terms: number | null; otherTerms: number | null;
  electionYears: string | null; url: string; asOf: string | null;
};
export const official = (id: number) =>
  all<Official>(`SELECT birth_date birthDate, birthplace, terms, other_terms otherTerms, election_years electionYears,
    url, as_of asOf FROM profile JOIN source ON id = source_id WHERE person_id = ?`, id)[0];

export const positions = (id: number) =>
  all<{ kind: string; name: string; role: string }>("SELECT kind, name, role FROM position WHERE person_id = ?", id);

// 関係図に使う全現職の情報(ビルド中は一度だけ作る)
let everyone: Person[] | undefined;
export const people = () =>
  (everyone ??= members().map((m) => ({
    qid: m.qid, name: m.name, house: m.house, district: m.district, birthplace: official(m.id)?.birthplace ?? null,
    party: party(m.id)?.name ?? null,
    relatives: relatives(m.id).map(({ name, kind, qid, backed }) => ({ name, kind, qid, backed })),
  })));

// 政治資金収支報告書(scripts/finance.ts)。members は、その団体を挙げている現職の人数。
export type Funds = {
  name: string; url: string; year: number; members: number;
  total: number | null; income: number | null; spending: number | null;
  individual: number | null; corporate: number | null; political: number | null;
};
// 未収集(表がない)のときは null。
export const funds = (id: number) =>
  !all("SELECT 1 FROM sqlite_master WHERE name = 'finance_org'").length ? null : all<Funds>(`SELECT o.name, o.url, r.year, r.total, r.income, r.spending, r.individual, r.corporate, r.political,
              (SELECT count(*) FROM finance_org x WHERE x.url = o.url) members
              FROM finance_org o JOIN finance_report r ON r.url = o.url WHERE o.person_id = ? ORDER BY o.name`, id);

// 直近の国政選挙の得票(scripts/election.ts)
export type Result = {
  election: string; date: string; kind: string; district: string; votes: number | null; total: number | null;
  rank: number | null; candidates: number; seats: number; won: number; url: string;
};
export const elections = (id: number) =>
  all<Result>(`SELECT e.election, e.date, e.kind, e.district, e.votes, e.total, e.rank, e.candidates, e.seats, e.won, s.url
               FROM election e JOIN source s ON s.id = e.source_id WHERE e.person_id = ? ORDER BY e.date DESC`, id);

// 先代の親族と同じ都道府県の選挙区(scripts/district.ts)
export function jiban(m: { id: number; district: string }) {
  const own = [...rosterPrefectures(m.district), ...elections(m.id).filter((e) => e.kind !== "比例代表").flatMap((e) => districtPrefectures(e.district))];
  return overlaps(own, relatives(m.id).map((r) => ({
    ...r,
    prefectures: r.qid ? all<{ p: string }>("SELECT prefecture p FROM relative_district WHERE relative_qid = ?", r.qid).map((x) => x.p) : [],
  })));
}
