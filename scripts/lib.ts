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
