// 日本語版 Wikipedia の議員の記事を取得し、情報欄の値を取り出す。
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { ROOT, sparql } from "./lib.ts";

const RAW = new URL("data/raw/wikipedia/", ROOT);
mkdirSync(RAW, { recursive: true });
const refetch = process.argv.includes("--refetch");
export const batches = <T>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export type Article = { text: string; revision: number };

// 本文の取得(間隔を空け、結果は保存して再利用する)
async function articles(batch: string[]): Promise<Record<string, Article>> {
  const file = new URL(createHash("sha1").update(batch.join("|")).digest("hex") + ".json", RAW);
  if (!refetch && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const out: Record<string, Article> = {};
  let more: Record<string, string> = {};
  do {
    let json: any;
    for (let attempt = 1; ; attempt++) {
      await wait(attempt * 5000);
      const res = await fetch("https://ja.wikipedia.org/w/api.php", {
        method: "POST",
        headers: { "User-Agent": "research-script/0.1" },
        body: new URLSearchParams({ action: "query", format: "json", formatversion: "2", prop: "revisions",
          rvprop: "content|ids", rvslots: "main", titles: batch.join("|"), maxlag: "5", ...more }),
      });
      json = await res.json().catch(() => null);
      if (res.ok && json?.query) break;
      if (attempt === 8) throw new Error(`Wikipedia ${res.status}`);
    }
    for (const p of json.query.pages) {
      const r = p.revisions?.[0];
      if (r) out[p.title] = { text: r.slots.main.content, revision: r.revid };
    }
    more = json.continue ?? null;
  } while (more);
  writeFileSync(file, JSON.stringify(out));
  return out;
}

// QID の順に並んだ議員の記事を返す。
export async function memberArticles<T extends { qid: string }>(members: T[]) {
  const titles = new Map<string, string>();
  for (const batch of batches(members.map((m) => m.qid), 100)) {
    const { rows } = await sparql(`SELECT ?m ?title WHERE { VALUES ?m { ${batch.map((q) => "wd:" + q).join(" ")} }
    ?w schema:about ?m; schema:isPartOf <https://ja.wikipedia.org/>; schema:name ?title }`);
    for (const r of rows) titles.set(r.m!, r.title!);
  }
  const found: (Article & { member: T; title: string })[] = [];
  for (const batch of batches(members.filter((m) => titles.has(m.qid)), 25)) {
    const pages = await articles(batch.map((m) => titles.get(m.qid)!));
    for (const member of batch) {
      const title = titles.get(member.qid)!;
      if (pages[title]) found.push({ ...pages[title], member, title });
    }
  }
  return found;
}

export const permalink = (title: string, revision: number) =>
  `https://ja.wikipedia.org/w/index.php?title=${encodeURIComponent(title)}&oldid=${revision}`;

// 欄の値を取り出す。脚注は ※ に置き換える。入れ子を数えて、次の欄の手前で止める。
export function field(text: string, name: RegExp): string | null {
  const body = text
    .replace(/<!--.*?-->/gs, "")
    .replace(/<ref[^>]*\/>|<ref[^>]*>.*?<\/ref>|\{\{(?:efn2?|r|sfn|refnest)\s*\|(?:[^{}]|\{\{[^{}]*\}\})*\}\}/gis, "※");
  const start = body.match(new RegExp(`\\|\\s*(?:${name.source})\\s*=`));
  if (!start) return null;
  let depth = 0;
  let i = start.index! + start[0].length;
  const from = i;
  for (; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === "{{" || two === "[[") { depth++; i++; }
    else if (two === "}}" || two === "]]") { if (depth === 0) break; depth--; i++; }
    else if (body[i] === "|" && depth === 0) break;
  }
  return body.slice(from, i).trim() || null;
}
