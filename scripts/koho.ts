// 都道府県の選挙管理委員会のサイトから、選挙公報の PDF の場所を探す。
// 使い方: node scripts/koho.ts  (--refetch で取り直す)
// 本文は転載せず、公式の PDF へのリンクだけを記録する。結果は docs/koho.tsv と docs/koho.md。
import { createHash } from "node:crypto";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { type Bulletin, bulletins, confirm, parsePage } from "./koho-parse.ts";
import { ROOT } from "./lib.ts";
import { cachedOcr } from "./ocr-cache.ts";

const INDEX = "https://www.soumu.go.jp/senkyo/senkyo_s/links/senkan/";
const AGENT = "research-script/0.1";
const LIMIT = 90; // 1都道府県で読むページ数の上限
const raw = new URL("data/raw/koho/", ROOT);
mkdirSync(raw, { recursive: true });
const refetch = process.argv.includes("--refetch");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// 取得できた HTML だけを保存する。失敗は空文字を返し、次の実行でもう一度試す。
async function get(url: string): Promise<{ url: string; html: string }> {
  const file = new URL(createHash("sha1").update(url).digest("hex") + ".json", raw);
  if (!refetch && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  await wait(1200);
  let result = { url, html: "" };
  try {
    const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(30000) });
    if (res.ok && /html|text\/plain/.test(res.headers.get("content-type") ?? "")) {
      const bytes = Buffer.from(await res.arrayBuffer());
      const head = (res.headers.get("content-type") ?? "") + bytes.subarray(0, 2000).toString("latin1");
      const charset = head.match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
      result = { url: res.url, html: new TextDecoder(charset).decode(bytes) };
      writeFileSync(file, JSON.stringify(result));
    }
  } catch { /* 取れないページは飛ばす */ }
  return result;
}

async function disallowed(origin: string): Promise<string[]> {
  const { html } = await get(`${origin}/robots.txt`);
  const rules: string[] = [];
  let applies = false;
  for (const line of html.split("\n")) {
    const [key, ...rest] = line.split("#")[0].split(":");
    const value = rest.join(":").trim();
    if (/^user-agent$/i.test(key.trim())) applies = value === "*";
    else if (applies && /^disallow$/i.test(key.trim()) && value) rules.push(value);
  }
  return rules;
}

// 辿るリンクの優先度。0 は辿らない。
function score(text: string): number {
  if (/市町村|市議|町議|村議|知事|県議|府議|都議|道議|海区|農業|在外|不在者|寄附|政治資金|政治団体|啓発|ポスター|入札/.test(text) && !/衆議院|参議院|国政/.test(text)) return 0;
  let n = 0;
  if (/公報/.test(text)) n += 5;
  if (/第51回|第27回|第26回|令和8年.*衆|令和7年.*参|令和4年.*参/.test(text)) n += 5;
  if (/衆議院|参議院/.test(text)) n += 3;
  if (/過去の選挙|選挙結果|各種選挙|国政選挙|選挙の記録|これまでの選挙|執行した選挙|選挙データ|選挙管理委員会/.test(text)) n += 2;
  if (text === "選挙") n += 1;
  if (/第(4\d|50)回衆|第(1\d|2[0-5])回参|平成/.test(text)) return 0;
  return n;
}

const site = (host: string) => host.replace(/^www\d?\.|^web\./, "").split(".").slice(-4).join(".");

async function crawl(name: string, start: string) {
  const found = new Map<string, Bulletin & { page: string }>();
  // https が使えないサイトは、一覧に載っている http で開く。もう一度だけ試す。
  let first = await get(start.replace(/^http:/, "https:"));
  if (!first.html) first = await get(start);
  if (!first.html) {
    console.log(`${name}: 開けません ${start}`);
    return { name, start, pages: 0, found: [] };
  }
  const home = new URL(first.url);
  const rules = await disallowed(home.origin);
  const domain = home.hostname.split(".").filter((p) => !["www", "web", "lg", "jp"].includes(p)).at(-1)!; // 例: gifu、metro
  const queue = [{ url: first.url, priority: 100, depth: 0, trail: [] as string[] }];
  const seen = new Set([start, first.url]);
  let pages = 0;
  while (queue.length && pages < LIMIT) {
    queue.sort((a, b) => b.priority - a.priority || a.depth - b.depth);
    const { url, depth, trail } = queue.shift()!;
    const res = url === first.url ? first : await get(url);
    if (!res.html) continue;
    pages++;
    const page = parsePage(res.html, res.url);
    for (const b of bulletins(page, trail)) if (!found.has(`${b.election} ${b.url}`)) found.set(`${b.election} ${b.url}`, { ...b, page: res.url });
    if (depth >= 4) continue;
    for (const link of page.links) {
      const target = new URL(link.url);
      if (!/^https?:$/.test(target.protocol) || !target.hostname.split(".").includes(domain) || seen.has(link.url)) continue;
      if (/\.(pdf|xlsx?|docx?|zip|jpe?g|png|csv)($|\?)/i.test(target.pathname) || rules.some((r) => target.pathname.startsWith(r))) continue;
      const priority = score(`${link.text}`) || (score(link.heading) >= 5 && link.text.length < 30 ? 1 : 0);
      if (!priority) continue;
      seen.add(link.url);
      queue.push({ url: link.url, priority, depth: depth + 1, trail: [link.text, ...trail].slice(0, 3) });
    }
  }
  console.log(`${name}: ${pages}ページ, 公報 ${found.size}件`);
  return { name, start, pages, found: [...found.values()] };
}

const index = await get(INDEX);
const sites = [...parsePage(index.html, index.url).links]
  .map((l) => ({ name: l.text.match(/^(.{2,3}[都道府県])選挙管理委員会/)?.[1], url: l.url }))
  .filter((s): s is { name: string; url: string } => !!s.name);
if (sites.length !== 47) throw new Error(`選挙管理委員会が47件ではありません: ${sites.length}件`);

// 同時に開くサイトは6つまで。
const results: Awaited<ReturnType<typeof crawl>>[] = [];
const waiting = [...sites];
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let s = waiting.shift(); s; s = waiting.shift()) results.push(await crawl(s.name, s.url));
}));
// 終わった順ではなく一覧の順にそろえる(実行のたびに記録の並びが変わらないように)。
results.sort((a, b) => sites.findIndex((s) => s.name === a.name) - sites.findIndex((s) => s.name === b.name));
// PDF の題字を文字認識して、投票日と区を確かめる。違うものは載せない。
const pdfs = new URL("data/raw/koho-pdf/", ROOT);
mkdirSync(pdfs, { recursive: true });
const reader = new URL("head", pdfs).pathname;
execFileSync("swiftc", ["-O", new URL("scripts/head.swift", ROOT).pathname, "-o", reader], { stdio: "inherit" });

const heads = new Map<string, string | null>(); // 開けない PDF は null
async function head(url: string): Promise<string | null> {
  if (heads.has(url)) return heads.get(url)!;
  const base = new URL(createHash("sha1").update(url).digest("hex"), pdfs).pathname;
  let text: string | null = null;
  try {
    if (refetch || !existsSync(`${base}.pdf`)) {
      await wait(500);
      const res = await fetch(url, { headers: { "User-Agent": AGENT }, signal: AbortSignal.timeout(120000) });
      const bytes = res.ok ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0);
      if (bytes.subarray(0, 4).toString() === "%PDF") writeFileSync(`${base}.pdf`, bytes);
    }
    if (existsSync(`${base}.pdf`)) text = await cachedOcr(`${base}.pdf`, new URL("scripts/head.swift", ROOT), async () =>
      (await promisify(execFile)(reader, [`${base}.pdf`], { timeout: 120000 })).stdout);
  } catch { /* 開けないものは載せない */ }
  heads.set(url, text);
  return text;
}

const today = new Date().toISOString().slice(0, 10);
const rows: string[] = [];
const rejected: string[] = [];
for (const r of results) {
  for (const b of r.found) {
    const text = await head(b.url);
    const ok = text === null ? false : confirm(text, b.election, b.wards);
    if (ok === false) { rejected.push(`| ${r.name} | ${b.election} | ${text === null ? "PDF を開けない" : "題字の投票日か区が違う"} | ${b.url} |`); continue; }
    for (const ward of b.wards.length ? b.wards : [""])
      rows.push([b.election, r.name, b.kind, ward, b.url, b.page, today, ok ? 1 : 0].join("\t"));
  }
}
writeFileSync(new URL("docs/koho.tsv", ROOT), "election\tprefecture\tkind\tward\turl\tpage\tchecked\tconfirmed\n" + rows.sort().join("\n") + "\n");
writeFileSync(new URL("docs/koho.md", ROOT), `# 選挙公報の掲載場所

作成日: ${today}。\`node scripts/koho.ts\` で作り直せる。一覧は \`koho.tsv\`。本文は転載せず、公式の PDF にリンクする。

- 起点: 総務省の都道府県選挙管理委員会の一覧(${INDEX})
- 自動の巡回なので、**ここにないことは、掲載がないことを示さない**。
- confirmed = 1 は、PDF の題字を文字認識して投票日(衆院は区も)を確かめたもの。0 は画面で「未確認」と表示する。
- 開けなかったサイト: ${results.filter((r) => !r.pages).map((r) => r.name).join("、") || "なし"}
- 公報が見つからなかった都道府県: ${results.filter((r) => r.pages && !r.found.length).map((r) => r.name).join("、") || "なし"}

## 載せなかった PDF

| 都道府県 | 選挙 | 理由 | URL |
|---|---|---|---|
${rejected.join("\n")}
`);
console.log(`合計 ${rows.length}件(除外 ${rejected.length}件)`);
