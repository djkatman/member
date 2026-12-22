// 人が確認する項目の一覧を data/check/ に CSV で書き出す(公開リポジトリには入れない)。
// 手順は docs/kakunin.md。
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { funds, members, photo, relatives } from "../web/lib/db.ts";
import { hereditary } from "../web/lib/hereditary.ts";

const root = path.join(import.meta.dirname, "..");
process.chdir(path.join(root, "web")); // db.ts は web/ からの相対パスで読む

const SITE = "https://giin-karte.djkatman.workers.dev";
const header = ["番号", "優先度", "種類", "議員名", "院", "確認する内容", "画面", "出典", "担当者", "結果", "根拠URL", "確認日", "メモ"];
const rows: (string | number)[][] = [];
const add = (priority: number, type: string, m: { name: string; house: string; qid: string }, what: string, source: string) =>
  rows.push([0, priority, type, m.name, m.house, what, `${SITE}/members/${m.qid}/`, source]);

for (const m of members()) {
  for (const r of relatives(m.id)) {
    const direct = hereditary([r]) !== null; // 父母・祖父母で国会議員
    const priority = direct ? (r.backed ? 3 : 1) : r.backed ? 0 : 2;
    if (priority) add(priority, "親族", m, `${r.kind}: ${r.name}${r.backed ? "" : "(出典・脚注なし)"}`, r.sources.map((s) => s.url).join(" "));
  }
  const p = photo(m.id);
  if (p) add(4, "顔写真", m, "写真が本人か", p.page);
  for (const f of funds(m.id) ?? []) add(5, "政治資金", m, `${f.name}の金額が原本と一致するか`, f.url);
}

rows.sort((a, b) => Number(a[1]) - Number(b[1]));
rows.forEach((r, i) => (r[0] = i + 1));

// 表計算ソフトで式として扱われないようにする
const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`;
const out = path.join(root, "data/check/check-list.csv");
if (existsSync(out)) throw new Error(`${out} があるため中止しました(記入した結果を上書きしないため)。別の場所へ移してから実行してください。`);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, "\ufeff" + [header, ...rows.map((r) => [...r, "", "", "", "", ""])].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n");

const count = new Map<string, number>();
for (const r of rows) count.set(`${r[1]} ${r[2]}`, (count.get(`${r[1]} ${r[2]}`) ?? 0) + 1);
console.log(out, rows.length, Object.fromEntries(count));
