// main を GitHub に送り、この Mac でビルドして Cloudflare に公開する。コミットは先に済ませておく。
// 使い方: node scripts/deploy.ts             push して公開する
//         node scripts/deploy.ts --dry-run   手元の状態でビルドまで(push も公開もしない)
// 初回だけ web/ で npx wrangler login を実行する。手順は CI(.github/workflows/ci.yml)の公開とそろえる。
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
const web = path.join(root, "web");
const dryRun = process.argv.includes("--dry-run");
const wrangler = ["--yes", "wrangler@4.176.2"];

function run(command: string, args: string[], cwd = root, env: Record<string, string> = {}) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} が失敗しました`);
}
const output = (command: string, args: string[], cwd = root) =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, WRANGLER_HIDE_BANNER: "true" } });

function deploy(temp: string) {
  if (!dryRun) {
    // 公開する内容と GitHub の main を一致させる。
    if (output("git", ["branch", "--show-current"]).trim() !== "main") throw new Error("main ブランチで実行してください");
    if (output("git", ["status", "--porcelain"]).trim()) throw new Error("コミットしていない変更があります");
    run("git", ["pull", "--ff-only", "origin", "main"]);
  }

  // 訂正なしで公開しないように、最初に取得する。取れなければここで止まる。
  const corrections = path.join(temp, "corrections.json");
  writeFileSync(corrections, output("npx", [...wrangler, "d1", "execute", "giin-karte", "--remote", "--json", "-c", "../admin/wrangler.jsonc",
    "--command", "SELECT qid, field, action, value, kind, diet, url FROM correction WHERE revoked_at IS NULL ORDER BY id"], web));

  run("npm", ["ci", "--silent"], web);
  run("npm", ["test", "--silent"], web);
  const data = path.join(temp, "data");
  run(process.execPath, ["scripts/apply-corrections.ts", "public-data", data, corrections]);
  try {
    run(process.execPath, ["scripts/cabinet.ts", "--refetch", "--data", data]);
  } catch (error) {
    console.warn(`閣僚名簿を取得できないので、コミット済みの値を使います: ${(error as Error).message}`);
  }
  run("npm", ["run", "build"], web, { DATA_DIR: data });
  run("npx", ["tsc", "--noEmit"], web);

  if (dryRun) return console.log("\n確認が終わりました(push も公開もしていません)");
  run("git", ["push", "origin", "main"]);
  run("npx", [...wrangler, "deploy"], web);
  console.log("\n公開しました: https://giinkarte.com");
}

const temp = mkdtempSync(path.join(tmpdir(), "giin-deploy-"));
try {
  deploy(temp);
} catch (error) {
  console.error(`\n${(error as Error).message}\n公開は完了していません。`);
  process.exitCode = 1;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
