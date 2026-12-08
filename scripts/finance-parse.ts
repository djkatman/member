// 「収支の総括表」の文字認識結果から金額を取り出す。検算が成り立つ値だけを採用する。
export type Line = [text: string, left: number, top: number, width: number];
export type Summary = {
  total: number; carried: number; income: number; spending: number; next: number;
};
export type Donations = { individual: number; corporate: number; political: number };

const LABELS = {
  total: /収?入総/, carried: /前年.*繰越/, income: /本年.*収入/, spending: /支出総/, next: /翌年.*繰越/,
  individual: /個人からの寄/, corporate: /法人その他/, political: /政治団体からの寄/, subtotal: /^小計/,
};
type Label = keyof typeof LABELS;

export function amount(text: string): number | null {
  const s = text.normalize("NFKC").replace(/[\s,.、円\\¥|)(\]\[}{］［」「]/g, "").replace(/^[Oo〇]$/, "0");
  // 「000」のように 0 で始まるものは、数字の一部だけを読んだもの。
  return /^(0|[1-9]\d{0,11})$/.test(s) ? Number(s) : null;
}

// 項目名のある行の高さを探す。
function labelRows(lines: Line[]): Map<Label, number> {
  const rows: { top: number; parts: Line[] }[] = [];
  for (const line of lines.filter((l) => l[1] < 0.36).sort((a, b) => a[2] - b[2])) {
    const row = rows.at(-1);
    if (row && Math.abs(row.top - line[2]) < 0.008) row.parts.push(line);
    else rows.push({ top: line[2], parts: [line] });
  }
  const found = new Map<Label, number>();
  for (const [label, pattern] of Object.entries(LABELS) as [Label, RegExp][]) {
    const row = rows.find((r) =>
      pattern.test(r.parts.sort((a, b) => a[1] - b[1]).map((p) => p[0]).join("").normalize("NFKC").replace(/\s/g, "")));
    if (row) found.set(label, row.top);
  }
  return found;
}

// その行の金額の読み取り候補。欄の中の一部だけを読んだ断片は使わない(偶然、検算に合うことがあるため)。
function candidates(lines: Line[], amounts: Line[], top: number | undefined, from: number, to: number): number[] {
  if (top === undefined) return [];
  const inCell = (l: Line) => Math.abs(l[2] - top) < 0.016 && l[1] >= from && l[1] + l[3] <= to && /\d|^[Oo〇]/.test(l[0].normalize("NFKC"));
  const all = [...lines, ...amounts].filter(inCell);
  const left = Math.min(...all.map((l) => l[1]));
  const right = Math.max(...all.map((l) => l[1] + l[3]));
  const whole = all.filter((l) => l[1] - left < 0.02 && right - (l[1] + l[3]) < 0.02).map((l) => amount(l[0]));
  // 桁ごとに分かれて読まれた場合は、左からつなぐ。
  const joined = amount(lines.filter(inCell).sort((a, b) => a[1] - b[1]).map((l) => l[0]).join(""));
  return [...new Set([joined, ...whole].filter((n): n is number => n !== null))];
}

// 条件を満たす組が1通りだけの場合に採用する。
function unique<T>(options: T[]): T | null {
  return new Set(options.map((o) => JSON.stringify(o))).size === 1 ? options[0] : null;
}

export function summary(lines: Line[], amounts: Line[]): Summary | null {
  const rows = labelRows(lines);
  const [totals, carrieds, incomes, spendings, nexts] = (["total", "carried", "income", "spending", "next"] as const)
    .map((label) => candidates(lines, amounts, rows.get(label), 0.6, 1.01));
  const options: Summary[] = [];
  for (const total of totals)
    for (const carried of carrieds)
      for (const income of incomes)
        for (const spending of spendings)
          for (const next of nexts)
            if (total === carried + income && next === total - spending) options.push({ total, carried, income, spending, next });
  return unique(options);
}

export function donations(lines: Line[], amounts: Line[]): Donations | null {
  const rows = labelRows(lines);
  const [individuals, corporates, politicals, subtotals] = (["individual", "corporate", "political", "subtotal"] as const)
    .map((label) => candidates(lines, amounts, rows.get(label), 0.36, 0.69));
  const options: Donations[] = [];
  for (const individual of individuals)
    for (const corporate of corporates)
      for (const political of politicals)
        if (subtotals.includes(individual + corporate + political)) options.push({ individual, corporate, political });
  return unique(options);
}
