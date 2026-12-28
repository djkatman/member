// データの収集から画面の生成までを順に実行する。
// 使い方: node scripts/update.ts            手元の原本(data/raw/)から作り直す
//         node scripts/update.ts --refetch  公式サイト、Wikidata、Wikipedia、会議録を取り直す(1時間ほど)
//         node scripts/update.ts --refetch-from=links  途中で失敗したとき、指定した段階から取り直す
// 途中で失敗や中断があれば、データベースは実行前の状態に戻す。macOS と swiftc が必要。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { withBackup } from "./backup.ts";
import { ROOT } from "./lib.ts";

const root = fileURLToPath(ROOT);
const web = fileURLToPath(new URL("web/", ROOT));
const database = fileURLToPath(new URL("data/member.db", ROOT));
const from = process.argv.find((a) => a.startsWith("--refetch-from="))?.split("=")[1];
const refetch = from !== undefined || process.argv.includes("--refetch");

// 順番に意味がある(roster.ts は他の表をすべて消す)。
// fixed は公表済みの固定ファイルを読むもの。--refetch でも取り直さない。
const STEPS = [
  { script: "roster" }, { script: "wikidata" }, { script: "family" }, { script: "wikipedia-family" },
  { script: "wikipedia-party" }, { script: "links" }, { script: "activity" }, { script: "diet" }, { script: "profile" }, { script: "committee" }, { script: "cabinet" },
  { script: "election", fixed: true }, { script: "district" }, { script: "finance", fixed: true }, { script: "history" }, { script: "koho", fixed: true }, { script: "report" },
];

if (from && !STEPS.some((s) => s.script === from)) throw new Error(`--refetch-from の段階がありません: ${from}`);
// 指定がなければ、すべての段階を取り直しの対象にする。
const first = from ? STEPS.findIndex((s) => s.script === from) : 0;

// Ctrl+C でもすぐには終了せず、データベースを戻してから終わる。
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => {});

function run(label: string, command: string, args: string[], cwd: string) {
  console.log(`\n=== ${label} (${new Date().toLocaleTimeString("ja-JP")})`);
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${label} が失敗しました(${result.signal ?? `終了コード ${result.status}`})`);
}

function counts(): Record<string, number> {
  if (!existsSync(database)) return {};
  const db = new DatabaseSync(database, { readOnly: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[];
  const result = Object.fromEntries(tables.map((t) => [t.name, db.prepare(`SELECT count(*) n FROM "${t.name}"`).get()!.n as number]));
  db.close();
  return result;
}

mkdirSync(new URL("data/", ROOT), { recursive: true });
try {
  run("テスト", "npm", ["test", "--silent"], web);
  let before: Record<string, number> = {};
  withBackup(database, () => {
    before = counts();
    for (const [i, { script, fixed }] of STEPS.entries()) {
      run(script, process.execPath, [`scripts/${script}.ts`, ...(refetch && i >= first && !fixed ? ["--refetch"] : [])], root);
    }
    run("画面の生成", "npm", ["run", "build"], web);
  });
  const after = counts();
  console.log("\n=== 件数の変化(減っている表は確認する)");
  for (const name of Object.keys({ ...before, ...after })) {
    const [a, b] = [before[name] ?? 0, after[name] ?? 0];
    console.log(`${name.padEnd(18)} ${a} → ${b}${b < a ? "  ※減少" : ""}`);
  }
  console.log("\n更新が終わりました。docs/ の記録の差分を確認してください。");
} catch (error) {
  console.error(`\n${(error as Error).message}\nデータベースは実行前の状態のままです。`);
  process.exitCode = 1;
}
