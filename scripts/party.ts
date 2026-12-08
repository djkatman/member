// 「所属政党」欄の値(例: 「（民主党→）<br />自由民主党（麻生派）」)から現在の政党を取り出す。
// 政党欄には国政政党(または無所属)だけを入れ、併記された政治団体は分ける。
export const PARTIES = [
  "自由民主党", "立憲民主党", "公明党", "日本維新の会", "国民民主党", "日本共産党", "参政党", "民主改革の会",
  "中道改革連合", "チームみらい", "いのちの党", "日本保守党", "社会民主党",
];
export const OTHER = "その他の政治団体";
export type Affiliation = { party: string; organizations: string[] };

// 対応する括弧の中の改行は、行の区切りではない。閉じ忘れの括弧は無視する。
function joinParentheses(text: string): string {
  const open: number[] = [];
  const pairs: [number, number][] = [];
  [...text].forEach((c, i) => {
    if (c === "（" || c === "(") open.push(i);
    else if ((c === "）" || c === ")") && open.length) pairs.push([open.pop()!, i]);
  });
  return text.replace(/<br[^>]*>|\n/gi, (br, at: number) => (pairs.some(([a, b]) => a < at && at < b) ? " " : br));
}

export function currentParty(value: string): Affiliation | null {
  const text = value
    .replace(/※/g, "")
    .replace(/\[\[(?:ファイル|File|画像):[^\]]*\]\]/gi, "") // 党旗などの画像
    .replace(/\{\{仮リンク\|([^|}]+)[^}]*\}\}/g, "$1")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\{\{(?:nowrap|small|smaller)\|([^{}]*)\}\}/gi, "$1")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/'{2,}|&nbsp;/g, "");
  const names = joinParentheses(text)
    .split(/<br[^>]*>|\n/i)
    .map((line) => line.replace(/<[^>]+>/g, "").trim())
    // 「A→」「（A→）」で終わる行は過去の所属。括弧の閉じ忘れがあっても行ごとに判定する。
    .filter((line) => line && !/→[）)]*$/.test(line))
    .flatMap((line) => {
      // 括弧内は過去の所属や派閥なので、内側から順に取り除く。
      for (let before = ""; before !== line; ) {
        before = line;
        line = line.replace(/[（(][^（()）]*[）)]/g, "");
      }
      return line.split("→").at(-1)!.split(/[／/]/);
    })
    .map((name) => name.replace(/[（()）]/g, "").trim())
    .filter((name) => name && name.length <= 30);
  if (!names.length) return null;
  const party = names.find((n) => PARTIES.includes(n)) ?? (names.includes("無所属") ? "無所属" : OTHER);
  return { party, organizations: names.filter((n) => n !== party) };
}

// 公式名簿の会派の略称と、対応する政党。無所属の会派などは対応がない。
const EXPECTED: Record<string, string> = {
  自民: "自由民主党", 中道: "中道改革連合", 維新: "日本維新の会", 国民: "国民民主党", 民主: "国民民主党",
  参政: "参政党", みらい: "チームみらい", みら: "チームみらい", 共産: "日本共産党", 立憲: "立憲民主党",
  公明: "公明党", い党: "いのちの党", 保守: "日本保守党", 社民: "社会民主党",
};

export function matchesKaiha(party: string, kaiha: string): boolean | null {
  const expected = EXPECTED[kaiha];
  return expected ? party.includes(expected) : null;
}
