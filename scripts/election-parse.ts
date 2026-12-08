// 総務省の選挙結果の表から、候補者ごとの得票を取り出す。
import type { Sheet } from "./sheet.ts";

export type Candidate = { district: string; seats: number; name: string; legal: string | null; won: boolean; votes: number | null };
export type Char = [text: string, left: number, bottom: number, height: number];
// 2段組みの表の左側の列の範囲。mark は見出し行の「当落」を拾わない幅にする。
// 右側は shift だけずれる。
export type Layout = { shift: number; mark: [number, number]; name: [number, number]; votes: [number, number]; below: number };

export const SHUGIIN: Layout = { shift: 483, mark: [37, 43], name: [49, 160], votes: [400, 455], below: 13 };
export const SANGIIN: Layout = { shift: 359, mark: [42, 48], name: [53, 160], votes: [345, 400], below: 11 };

const number = (s: string) => (/^[\d,]+(\.\d+)?$/.test(s.trim()) ? Number(s.trim().replace(/,/g, "")) : null);
const clean = (s: string) => s.normalize("NFKC").replace(/[\s()]/g, "");
const DISTRICT = /^(京都府|\S+?[都道府県](?:・\S+?県)?)(?:第(\d+)区|.*?\(定数(\d+)(?:\((\d+)\))?(?:名|人)\))/;

function district(text: string) {
  // 先頭の数字は、左の列の値がはみ出したもの。
  const m = text.normalize("NFKC").replace(/\s/g, "").replace(/^[\d.,×]+/, "").match(DISTRICT);
  return m && {
    district: m[2] ? `${m[1]}第${m[2]}区` : m[1], // 「定数6(1)」の括弧は、あわせて選ぶ補欠の人数。
    seats: m[3] ? Number(m[3]) + Number(m[4] ?? 0) : 1 };
}

export function fromPdf(pages: Char[][], layout: Layout): Candidate[] {
  const found: Candidate[] = [];
  let current: { district: string; seats: number } | null = null;
  for (const page of pages) {
    for (const shift of [0, layout.shift]) {
      const within = (c: Char, [from, to]: [number, number]) => c[1] >= from + shift && c[1] < to + shift;
      const row = (y: number, range: [number, number]) =>
        page.filter((c) => Math.abs(c[2] - y) < 4 && within(c, range)).sort((a, b) => a[1] - b[1]).map((c) => c[0]).join("");
      const cells = page.filter((c) => (c[0] === "当" || c[0] === "落") && within(c, layout.mark));
      // 見出しの「当落」は縦に2文字が並ぶので、近くに別の印があるものは除く。
      const marks = cells.filter((c) => !cells.some((d) => d !== c && Math.abs(d[2] - c[2]) < 14));
      const titles = [...new Set(page.filter((c) => within(c, [layout.mark[0] - 12, layout.mark[0] + 10])).map((c) => Math.round(c[2])))]
        .flatMap((y) => {
          const d = district(row(y, [layout.mark[0] - 12, layout.mark[0] + 160]));
          return d ? [{ y, ...d }] : [];
        });
      for (const item of [...marks.map((c) => ({ y: c[2], mark: c[0] })), ...titles].sort((a, b) => b.y - a.y)) {
        if (!("mark" in item)) {
          current = { district: item.district, seats: item.seats };
          continue;
        }
        if (!current) throw new Error("選挙区の見出しより前に候補者があります");
        const legal = row(item.y - layout.below, layout.name);
        found.push({
          ...current, name: clean(row(item.y, layout.name)), legal: legal.startsWith("(") ? clean(legal) : null,
          won: item.mark === "当", votes: number(row(item.y, layout.votes)),
        });
      }
    }
  }
  return found;
}

// 参議院の選挙区(Excel)。改ページごとに、左の列、右の列の順に読む。
export function fromDistrictSheet(rows: Sheet, breaks: number[]): Candidate[] {
  const starts = [0, ...breaks];
  const pages = starts.map((from, i) => rows.slice(from, starts[i + 1]));
  const found: Candidate[] = [];
  let current: { district: string; seats: number } | null = null;
  for (const page of pages) {
    for (const shift of [0, 7]) {
      page.forEach((row, i) => {
        const first = row.get(shift) ?? "";
        current = district(first) ?? current;
        const mark = first.trim();
        if (mark !== "当" && mark !== "落") return;
        const legal = page[i + 1]?.get(shift + 1)?.trim() ?? "";
        found.push({
          ...current!, name: clean(row.get(shift + 1) ?? ""), legal: /^[(（]/.test(legal) ? clean(legal) : null,
          won: mark === "当", votes: number(row.get(shift + 6) ?? ""),
        });
      });
    }
  }
  return found;
}

// 参議院の比例代表(Excel)。政党ごとの表(順位、当落、氏名、得票数の6列)が横に4つ並ぶ。
export function fromListSheet(rows: Sheet): Candidate[] {
  return rows.flatMap((row) =>
    [0, 6, 12, 18].flatMap((col) => {
      const name = clean(row.get(col + 2) ?? "");
      if (!/^\d+$/.test(row.get(col)?.trim() ?? "") || !name) return [];
      const value = [3, 4, 5].map((d) => row.get(col + d)?.trim()).find((v) => v) ?? "";
      const won = row.get(col + 1)?.trim() === "当";
      return [{ district: "比例代表", seats: 50, name, legal: null, won, votes: number(value) }];
    }));
}
