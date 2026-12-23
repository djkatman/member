// データを取り直して、更新のプルリクエストを作る。公開は、内容を確認してマージしたときに行われる。
// 使い方: node scripts/auto-update.ts             すぐに実行する
//         node scripts/auto-update.ts --dry-run   手元の原本で作り直し、コミットまで(push しない)
//         node scripts/auto-update.ts --install   毎月1日 3:00 に実行するよう登録する(macOS の launchd)
//         node scripts/auto-update.ts --uninstall 登録を解除する
// 作業中のファイルに触れないように、origin/main を別の作業フォルダ(../member-auto-update)に展開して実行する。
// data/ は本体のものをそのまま使う。
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const work = `${root}-auto-update`;
const data = path.join(root, "data");
const label = "com.giinkarte.auto-update";
const plist = path.join(homedir(), "Library/LaunchAgents", `${label}.plist`);
const dryRun = process.argv.includes("--dry-run");

function run(command: string, args: string[], cwd = work) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} が失敗しました`);
}
const output = (command: string, args: string[], cwd = work) => execFileSync(command, args, { cwd, encoding: "utf8" });

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function install() {
  const log = path.join(data, "auto-update.log");
  mkdirSync(path.dirname(plist), { recursive: true });
  writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array>
    <string>/usr/bin/caffeinate</string><string>-i</string>
    <string>${xml(process.execPath)}</string><string>${xml(import.meta.filename)}</string>
  </array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(process.env.PATH ?? "")}</string></dict>
  <key>StartCalendarInterval</key><dict><key>Day</key><integer>1</integer><key>Hour</key><integer>3</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict></plist>
`);
  spawnSync("launchctl", ["bootout", `gui/${process.getuid!()}`, plist], { stdio: "ignore" });
  run("launchctl", ["bootstrap", `gui/${process.getuid!()}`, plist], root);
  console.log(`登録しました: ${plist}\n記録: ${log}`);
}

function update() {
  run("git", ["fetch", "-q", "origin"], root);
  if (!existsSync(work)) run("git", ["worktree", "add", "-q", "--detach", work, "origin/main"], root);
  // この作業フォルダは自動更新専用なので、前回の残りは捨てる。
  run("git", ["reset", "-q", "--hard"]);
  run("git", ["checkout", "-q", "--detach", "origin/main"]);
  if (!existsSync(path.join(work, "data"))) symlinkSync(data, path.join(work, "data"));
  run("npm", ["ci", "--silent"], path.join(work, "web"));

  // history.db は作り直せないので、実行前の控えを取る。
  const history = path.join(data, "history.db");
  if (existsSync(history)) copyFileSync(history, `${history}.before-auto-update`);

  run(process.execPath, ["scripts/update.ts", ...(dryRun ? [] : ["--refetch"])]);
  run(process.execPath, ["scripts/export-public.ts"]);

  run("git", ["add", "docs", "public-data"]);
  if (spawnSync("git", ["diff", "--cached", "--quiet"], { cwd: work }).status === 0) return console.log("変化はありません");
  const today = new Date().toLocaleDateString("sv-SE");
  const branch = `auto-update-${today}${dryRun ? "-dry-run" : ""}`;
  run("git", ["checkout", "-q", "-B", branch]);
  run("git", ["commit", "-q", "-m", `データを更新する(${today}、自動)`]);
  if (dryRun) return console.log(`確認用: ${branch} にコミットしました(push していません)`);
  run("git", ["push", "-q", "-u", "origin", branch]);
  const body = `自動更新です。マージすると公開されます。先に次を確認してください。

- 件数が減っている表がないか(data/auto-update.log の「件数の変化」)
- docs/ の差分(政党の分類、世襲の集計など)

\`\`\`
${output("git", ["diff", "--stat", "origin/main...HEAD"])}\`\`\``;
  run("gh", ["pr", "create", "--base", "main", "--head", branch, "--title", `データを更新する(${today})`, "--body", body]);
}

// 画面の通知。失敗に気づけるようにする。
const notify = (message: string) =>
  spawnSync("osascript", ["-e", `display notification ${JSON.stringify(message)} with title "議員カルテ"`]);

if (process.argv.includes("--install")) install();
else if (process.argv.includes("--uninstall")) {
  spawnSync("launchctl", ["bootout", `gui/${process.getuid!()}`, plist], { stdio: "inherit" });
  rmSync(plist, { force: true });
} else {
  try {
    update();
    notify("データの更新が終わりました。プルリクエストを確認してください");
  } catch (error) {
    notify("データの自動更新に失敗しました。data/auto-update.log を確認してください");
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
