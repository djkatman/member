// ビルド時に ../data/member.db を読む(DATA_DIR で場所を変えられる。CI は ../public-data)。本名(legal_name)は取り出さない。
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Person } from "./graph.ts";
import type { Entry as KarteEntry } from "./karte.ts";
import { BASE_SESSION, type Session } from "./sessions.ts";
import { districtPrefectures, overlaps, rosterPrefectures } from "./jiban.ts";
import { type Entry, mergeRelatives } from "./relatives.ts";

import { existsSync, readFileSync } from "node:fs";
import { bulletinFor, parseRows, type Row as KohoRow } from "./koho.ts";

let handle: DatabaseSync | undefined;
const dataFile = (name: string) => path.resolve(process.cwd(), process.env.DATA_DIR ?? "../data", name);
const db = () => (handle ??= new DatabaseSync(dataFile("member.db"), { readOnly: true }));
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

// 管理画面の訂正(scripts/apply-corrections.ts)で使った根拠の URL
export const corrected = (url: string) => has("corrected") && all("SELECT 1 FROM corrected WHERE url = ?", url).length > 0;

export function relatives(id: number) {
  const entries = [
    ...all<Entry>(`SELECT v.name, r.kind, v.qid, '' note, 'Wikidata' origin, v.diet, r.referenced backed, s.url
      FROM relation r JOIN relative v ON v.qid = r.relative_qid JOIN source s ON s.id = r.source_id
      WHERE r.person_id = ?`, id),
    ...all<Entry>(`SELECT name, kind, relative_qid qid, note, 'Wikipedia' origin, diet, footnote backed, s.url
      FROM wp_relation JOIN source s ON s.id = source_id WHERE person_id = ?`, id),
  ];
  return mergeRelatives(entries.map((e) => ({ ...e, origin: corrected(e.url) ? ("訂正" as const) : e.origin, backed: Boolean(e.backed), diet: Boolean(e.diet) })));
}

export type Activity = { category: string; meetings: number; speeches: number; chars: number };

export const activity = (id: number) =>
  all<Activity>(`SELECT category, COUNT(*) meetings, SUM(speeches) speeches, SUM(chars) chars
    FROM activity JOIN meeting ON meeting.id = meeting_id
    WHERE person_id = ? AND session >= ${BASE_SESSION} GROUP BY category`, id);

export const recentMeetings = (id: number) =>
  all<{ date: string; house: string; name: string; url: string; category: string }>(
    `SELECT date, house, name, url, category FROM activity JOIN meeting ON meeting.id = meeting_id
     WHERE person_id = ? ORDER BY date DESC, name LIMIT 10`, id);

export const period = () =>
  all<{ first: string; last: string }>("SELECT MIN(date) first, MAX(date) last FROM meeting WHERE session >= ?", BASE_SESSION)[0];

type Document = { session: number; number: number; title: string; url: string };

export const questions = (id: number) =>
  all<Document>("SELECT session, number, title, url FROM question WHERE person_id = ? ORDER BY session DESC, number DESC", id);

export const bills = (id: number) =>
  all<Document & { lead: number }>(
    "SELECT session, number, title, url, lead FROM bill WHERE person_id = ? ORDER BY session DESC, number DESC", id);

export const votes = (id: number) =>
  all<{ choice: string; n: number }>(`SELECT choice, COUNT(*) n FROM vote_record JOIN vote ON vote.id = vote_id
    WHERE person_id = ? AND session >= ${BASE_SESSION} GROUP BY choice`, id);

// diet_session は取り込みで作る。まだない古いデータ(取り込み前の public-data)でもビルドできるようにする。
export const sessionRange = () => {
  const [r] = all<{ first: number | null; latest: number | null }>(
    `SELECT MIN(session) first, MAX(session) latest FROM ${has("diet_session") ? "diet_session" : "meeting"}`);
  return { first: r.first ?? BASE_SESSION, latest: r.latest ?? BASE_SESSION };
};

// 国会ごとの記録の件数。記録が1件もない回は返さない(議員でなかった回と区別できないため)。
export type SessionRecord = Session & { asked: number; written: number; proposed: number; ballots: number };
export const sessionRecords = (id: number) =>
  !has("diet_session") ? [] : all<SessionRecord>(`SELECT s.session, s.kind, s.start, s.end,
      (SELECT COUNT(*) FROM activity a JOIN meeting m ON m.id = a.meeting_id
        WHERE a.person_id = ?1 AND m.session = s.session AND a.category = '質疑・討論など') asked,
      (SELECT COUNT(*) FROM question WHERE person_id = ?1 AND session = s.session) written,
      (SELECT COUNT(*) FROM bill WHERE person_id = ?1 AND session = s.session) proposed,
      (SELECT COUNT(*) FROM vote_record r JOIN vote v ON v.id = r.vote_id
        WHERE r.person_id = ?1 AND v.session = s.session AND r.choice <> '投票なし') ballots
    FROM diet_session s
    WHERE EXISTS (SELECT 1 FROM activity a JOIN meeting m ON m.id = a.meeting_id WHERE a.person_id = ?1 AND m.session = s.session)
      OR asked + written + proposed + ballots > 0
    ORDER BY s.session DESC`, id);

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

// 議員カルテ(lib/karte.ts)に使う全現職の記録(ビルド中は一度だけ作る)
let records: KarteEntry[] | undefined;
export const karteEntries = () =>
  (records ??= members().map((m) => {
    const speeches = activity(m.id);
    const of = (category: string) => speeches.find((a) => a.category === category)?.meetings ?? 0;
    const ballots = votes(m.id);
    const total = ballots.reduce((n, b) => n + b.n, 0);
    const cast = ballots.filter((b) => b.choice !== "投票なし").reduce((n, b) => n + b.n, 0);
    return {
      id: m.id, house: m.house, kaiha: m.kaiha, officer: of("政府答弁") + of("議事運営") > 0,
      questions: of("質疑・討論など"), written: questions(m.id).filter((q) => q.session >= BASE_SESSION).length,
      bills: bills(m.id).filter((b) => b.session >= BASE_SESSION).length,
      voted: total ? Math.round((cast / total) * 1000) / 10 : null,
    };
  }));

// 所属などの記録の積み重ね(scripts/history.ts)。current は、最新の確認日にもあった値。
export type Spell = { field: string; value: string; first: string; last: string; current: number };
let past: DatabaseSync | null | undefined;
export function history(qid: string): Spell[] {
  if (past === undefined) {
    const file = dataFile("history.db");
    past = existsSync(file) ? new DatabaseSync(file, { readOnly: true }) : null;
  }
  return (past?.prepare(`SELECT field, value, first_seen first, last_seen last,
      last_seen = (SELECT MAX(date) FROM observed o WHERE o.field = spell.field) current
    FROM spell WHERE key = ? ORDER BY field, first_seen`).all(qid) ?? []).map((row) => ({ ...row })) as Spell[];
}

// 直近の選挙の選挙公報(docs/koho.tsv)。null は収集前。
let koho: KohoRow[] | null | undefined;
export function bulletins(id: number) {
  if (koho === undefined) {
    const file = path.join(process.cwd(), "../docs/koho.tsv");
    koho = existsSync(file) ? parseRows(readFileSync(file, "utf8")) : null;
  }
  return elections(id).flatMap((e) => bulletinFor(koho ?? [], e) ?? []);
}

// 顔写真(Wikimedia Commons)と公式サイト・SNS(Wikidata)。scripts/links.ts が作る。表がなければ空。
const has = (table: string) => all("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", table).length > 0;
export type Photo = { thumb: string; page: string; author: string; license: string; licenseUrl: string | null };
export const photo = (id: number): Photo | undefined =>
  has("photo") ? all<Photo>("SELECT thumb, page, author, license, license_url licenseUrl FROM photo WHERE person_id = ?", id)[0] : undefined;
export const links = (id: number) =>
  has("link")
    ? all<{ kind: string; url: string }>(`SELECT kind, url FROM link WHERE person_id = ?
        ORDER BY CASE kind WHEN '公式サイト' THEN 0 WHEN 'X' THEN 1 WHEN 'Instagram' THEN 2 WHEN 'Facebook' THEN 3 ELSE 4 END, url`, id)
    : [];

// このサイトについてのページに出す、名簿の時点と、情報を取り直した最後の日。
export const freshness = () => ({
  roster: all<{ asOf: string }>("SELECT DISTINCT s.as_of asOf FROM politician x JOIN source s ON s.id = x.source_id WHERE s.as_of IS NOT NULL").map((r) => r.asOf),
  fetched: all<{ day: string }>("SELECT substr(MAX(fetched_at), 1, 10) day FROM source")[0].day,
});

// 衆議院の委員名簿の時点。委員会ごとに違うので、いちばん新しい日を返す。
export const committeeAsOf = () =>
  all<{ asOf: string }>("SELECT as_of asOf FROM source WHERE url LIKE '%itdb_iinkai%' AND as_of IS NOT NULL")
    .map((r) => r.asOf)
    .sort((a, b) => a.localeCompare(b, "ja", { numeric: true }))
    .at(-1);

// 首相官邸の閣僚等名簿の役職。period があるものは退任。
export const offices = (id: number) =>
  has("office")
    ? all<{ title: string; period: string | null; url: string; asOf: string | null }>(
        "SELECT title, period, url, as_of asOf FROM office WHERE person_id = ? ORDER BY period IS NOT NULL", id)
    : [];

// 名簿から消えた議員。理由は控えから分からないので、出典を確認したものだけ docs/departures.tsv に書く。
export function former() {
  const rows = has("departed")
    ? all<{ key: string; name: string; house: string; district: string; party: string; lastSeen: string }>(
        "SELECT key, name, house, district, party, last_seen lastSeen FROM departed ORDER BY last_seen DESC, key")
    : [];
  const file = path.resolve(process.cwd(), "../docs/departures.tsv");
  const reasons = new Map(
    (existsSync(file) ? readFileSync(file, "utf8").split("\n").slice(1) : [])
      .map((line) => line.split("\t"))
      .filter((c) => c.length === 4)
      .map(([key, date, reason, url]) => [key, { date, reason, url }]),
  );
  return rows.map((r) => ({ ...r, reason: reasons.get(r.key) }));
}

// 現職の議員が内閣の役職を退任した記録。
export const resigned = () =>
  has("office")
    ? all<{ qid: string; name: string; title: string; period: string; url: string }>(
        `SELECT m.qid, p.name, o.title, o.period, o.url FROM office o JOIN person p ON p.id = o.person_id
         JOIN wikidata_match m ON m.person_id = p.id WHERE o.period IS NOT NULL ORDER BY p.kana`)
    : [];

// 現在の大臣(副大臣・政務官は除く)。首相官邸の名簿の順。
export const ministers = () =>
  has("office")
    ? all<{ qid: string; name: string; title: string }>(
        `SELECT m.qid, p.name, o.title FROM office o JOIN person p ON p.id = o.person_id JOIN wikidata_match m ON m.person_id = p.id
         WHERE o.period IS NULL AND o.title LIKE '%大臣%' AND o.title NOT LIKE '%副大臣%' AND o.title NOT LIKE '%政務官%' AND o.title NOT LIKE '%補佐官%'
         ORDER BY o.rowid`)
    : [];

// いちばん新しい国会に提出された議員立法(提出番号の大きい順)。現職の提出者がいるものだけ。
export const latestBills = (limit: number) =>
  all<{ session: number; number: number; title: string; url: string; house: string }>(
    `SELECT session, number, title, url, house FROM (
       SELECT b.session, b.number, b.title, b.url, x.house, ROW_NUMBER() OVER (PARTITION BY x.house ORDER BY b.number DESC) n
       FROM (SELECT session, number, title, url, MIN(person_id) person_id FROM bill
             WHERE session = (SELECT MAX(session) FROM bill) GROUP BY url) b
       JOIN politician x ON x.person_id = b.person_id)
     WHERE n <= ? ORDER BY house DESC, number DESC`, limit);
