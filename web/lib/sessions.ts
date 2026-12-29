// 国会の回次の扱い。取り込みは FIRST_SESSION から最新まで(最新は公式の会期一覧から自動で判定する)。
export const FIRST_SESSION = 217; // 2025年の常会。過去を増やすときは小さくする
// 指標の比較は、現在の衆議院がそろった特別会から。変えると指標の定義が変わる。
export const BASE_SESSION = 221;

export type Session = { session: number; kind: string; start: string; end: string };

const ERAS: Record<string, number> = { 平成: 1988, 令和: 2018 };
const date = (era: string, year: string, month: string, day: string) =>
  `${ERAS[era] + (year === "元" ? 1 : Number(year))}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;

// 衆議院の「国会会期一覧」を読む。
export function parseSessions(html: string): Session[] {
  const DATE = "(平成|令和)\\s*(元|\\d+)年\\s*(\\d+)月\\s*(\\d+)日";
  return html.split(/<\/tr>/i).flatMap((row) => {
    const text = row.replace(/<[^>]+>|&nbsp;/g, " ").replace(/[\s　]+/g, " ");
    const head = text.match(/第(\d+)回\s*(?:（|\()(常会|臨時会|特別会)/);
    const dates = [...text.matchAll(new RegExp(DATE, "g"))].map((d) => date(d[1], d[2], d[3], d[4]));
    return head && dates.length >= 2 ? [{ session: Number(head[1]), kind: head[2], start: dates[0], end: dates[1] }] : [];
  }).sort((a, b) => a.session - b.session);
}
