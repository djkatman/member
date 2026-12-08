// Wikidata への問い合わせ(結果は data/raw/wikidata/ に保存して再利用する)。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

export const ROOT = new URL("..", import.meta.url);
const RAW = new URL("data/raw/wikidata/", ROOT);
export type Row = Record<string, string | undefined>;

mkdirSync(RAW, { recursive: true });
const refetch = process.argv.includes("--refetch");

export async function sparql(query: string): Promise<{ rows: Row[]; fetchedAt: string }> {
  const file = new URL(createHash("sha1").update(query).digest("hex") + ".json", RAW);
  if (refetch || !existsSync(file)) {
    let res: Response;
    for (let attempt = 1; ; attempt++) {
      await new Promise((r) => setTimeout(r, attempt * attempt * 2000));
      res = await fetch("https://query.wikidata.org/sparql", {
        method: "POST",
        headers: { "User-Agent": "research-script/0.1", Accept: "application/sparql-results+json" },
        body: new URLSearchParams({ query }),
      });
      if (res.ok) break;
      // 一時的なエラーだけ再試行する。
      if (attempt === 5 || (res.status < 500 && res.status !== 429)) throw new Error(`Wikidata ${res.status}`);
    }
    const json = (await res.json()) as { results: { bindings: Record<string, { value: string }>[] } };
    const rows = json.results.bindings.map((b) =>
      Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value.replace("http://www.wikidata.org/entity/", "")])),
    );
    writeFileSync(file, JSON.stringify({ rows, fetchedAt: new Date().toISOString() }));
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

// 氏名の照合用: 空白を除き、異体字をそろえる。
const VARIANTS: Record<string, string> = { 髙: "高", 﨑: "崎", 德: "徳", 濵: "浜", 濱: "浜", 邊: "辺", 邉: "辺", 齋: "斎", 齊: "斉", 澤: "沢", 廣: "広", 櫻: "桜", 愼: "慎" };
export const nameKey = (name: string) =>
  name.normalize("NFKC").replace(/[\s\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/gu, "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/./gu, (c) => VARIANTS[c] ?? c);

// 投票用の氏名は姓や名をかなで書くことがあるので、漢字とかなの組み合わせを作る。
export function ballotNames(name: string, kana: string): string[] {
  const parts = (s: string) => s.trim().split(/[\s　]+/);
  const [n, k] = [parts(name), parts(kana)];
  const all = n.length === 2 && k.length === 2 ? [n[0], k[0]].flatMap((f) => [n[1], k[1]].map((g) => f + g)) : [name, kana];
  return all.map(nameKey);
}

// 名簿の選挙区(例: 北海道1、（比）東北、宮城、鳥取・島根、比例)と、選挙結果の区が矛盾しないか。
export function sameDistrict(house: string, roster: string, kind: string, district: string): boolean {
  const bare = (s: string) => s.replace("東京都", "東京").replace(/(大阪|京都)府/, "$1").replace(/県|第|区/g, "");
  if (house === "衆議院") return roster.includes("比") || bare(district) === bare(roster);
  return roster === "比例" ? kind === "比例代表" : kind === "選挙区" && bare(district) === bare(roster);
}
