// 世襲・同地盤の集計と、都道府県ごとの分け方。順位は付けず、呼び出し側が決めた順に並べる。
import { PREFECTURES, rosterPrefectures } from "./jiban.ts";

export type Countable = { hereditary: { backed: boolean } | null; ground: string };
export type Count = { label: string; total: number; hereditary: number; unbacked: number; ground: number };

export function count(label: string, rows: Countable[]): Count {
  return {
    label,
    total: rows.length,
    hereditary: rows.filter((r) => r.hereditary).length,
    unbacked: rows.filter((r) => r.hereditary && !r.hereditary.backed).length,
    ground: rows.filter((r) => r.ground).length,
  };
}

// 人数が少ない区分は、割合が大きく振れるので出さない(活動の記録の比較と同じ10人を基準にする)。
export const percent = (n: number, total: number) => (total >= 10 ? `${((n / total) * 100).toFixed(1)}%` : "—");

// URL には都道府県コード(1〜47)を使う。
export const prefectureName = (p: string) => (p === "北海道" ? p : p === "東京" ? "東京都" : p === "大阪" || p === "京都" ? `${p}府` : `${p}県`);
export const prefectureByCode = (code: string) => PREFECTURES[Number(code) - 1];
export const prefectureCode = (p: string) => String(PREFECTURES.indexOf(p) + 1);

// 名簿の選挙区がその都道府県の議員。合区は両方に入り、比例の議員はどこにも入らない。
export const inPrefecture = <T extends { district: string }>(rows: T[], p: string) =>
  rows.filter((r) => rosterPrefectures(r.district).includes(p));
