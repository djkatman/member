// 「所属政党」欄の値(例: 「（民主党→）<br />自由民主党（麻生派）」)から現在の政党を取り出す。
export function currentParty(value: string): string | null {
  let text = value
    .replace(/※/g, "")
    .replace(/\{\{仮リンク\|([^|}]+)[^}]*\}\}/g, "$1")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\{\{(?:nowrap|small|smaller)\|([^{}]*)\}\}/gi, "$1")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/'{2,}|&nbsp;/g, "");
  // 括弧内は過去の所属や派閥なので、内側から順に取り除く。
  for (let before = ""; before !== text; ) {
    before = text;
    text = text.replace(/[（(][^（()）]*[）)]/g, "");
  }
  const lines = text
    .split(/<br[^>]*>|\n/i)
    .map((line) => line.replace(/<[^>]+>/g, "").trim())
    .filter(Boolean);
  // 「A→」で終わる行は過去の所属。
  const current = lines.filter((line) => !/→$/.test(line)).map((line) => line.split("→").at(-1)!.trim());
  const joined = current.join("／").replace(/^[／/]+|[／/]+$/g, "");
  return joined && joined.length <= 40 ? joined : null;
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
