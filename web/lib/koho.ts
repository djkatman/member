// 議員の直近の選挙に対応する選挙公報(scripts/koho.ts が作る docs/koho.tsv)。
export type Row = { election: string; prefecture: string; kind: string; ward: string; url: string; page: string; confirmed: string };
export type Result = { election: string; kind: string; district: string };
export type Link = { label: string; url: string; direct: boolean; confirmed: boolean };

const KEYS: Record<string, string> = { 第51回衆議院議員総選挙: "shu51", 第27回参議院議員通常選挙: "san27", 第26回参議院議員通常選挙: "san26" };

export function parseRows(tsv: string): Row[] {
  const [head, ...lines] = tsv.trim().split("\n").map((l) => l.split("\t"));
  return lines.map((l) => Object.fromEntries(head.map((name, i) => [name, l[i] ?? ""])) as Row);
}

// 衆院の選挙区は「岐阜県第1区」、参院は「岐阜県」や合区の形。
function matches(row: Row, result: Result): boolean {
  const district = result.district.normalize("NFKC");
  if (result.kind === "小選挙区") return district === `${row.prefecture}第${row.ward}区`;
  const short = row.prefecture.replace(/[都府県]$/, "");
  return district.includes(row.prefecture) || (district.includes("・") && district.split("・").some((p) => p.replace(/[都府県]$/, "") === short));
}

export function bulletinFor(rows: Row[], result: Result): Link | null {
  const election = KEYS[result.election];
  // 参院の比例代表は全国で同じ内容なので、確かめられた都道府県の1つを使う。
  const proportional = result.kind === "比例代表";
  let found = rows.filter((r) => r.election === election && (proportional ? r.kind === "比例代表" : r.kind === "選挙区" && matches(r, result)));
  if (!found.length) return null;
  const sure = found.filter((r) => r.confirmed === "1");
  if (sure.length) found = sure;
  if (proportional) found = found.filter((r) => r.page === found[0].page);
  // PDF が複数あるときは、どれが該当か決めずに掲載ページへ案内する。
  const direct = new Set(found.map((r) => r.url)).size === 1;
  return {
    label: `${result.election}の選挙公報(${proportional ? "比例代表" : result.district})`,
    url: direct ? found[0].url : found[0].page,
    direct,
    confirmed: sure.length > 0,
  };
}
