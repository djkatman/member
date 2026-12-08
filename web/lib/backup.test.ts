import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { withBackup } from "../../scripts/backup.ts";

const setup = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "backup-"));
  const file = path.join(dir, "db");
  writeFileSync(file, "old");
  return { dir, file, read: () => readFileSync(file, "utf8") };
};

test("成功すれば新しい内容が残り、控えは消える", () => {
  const { dir, file, read } = setup();
  withBackup(file, () => writeFileSync(file, "new"));
  assert.equal(read(), "new");
  assert.ok(!existsSync(`${file}.before-update`) && !existsSync(`${file}.lock`));
  rmSync(dir, { recursive: true });
});

test("失敗したら実行前に戻る", () => {
  const { dir, file, read } = setup();
  assert.throws(() => withBackup(file, () => { writeFileSync(file, "broken"); throw new Error("x"); }), /x/);
  assert.equal(read(), "old");
  rmSync(dir, { recursive: true });
});

test("前回が強制終了されていたら、控えから戻してから始める", () => {
  const { dir, file } = setup();
  writeFileSync(file, "broken");
  writeFileSync(`${file}.before-update`, "good");
  withBackup(file, () => assert.equal(readFileSync(file, "utf8"), "good"));
  rmSync(dir, { recursive: true });
});

test("実行中の更新があれば始めない", () => {
  const { dir, file } = setup();
  writeFileSync(`${file}.lock`, String(process.pid));
  assert.throws(() => withBackup(file, () => assert.fail()), /実行中/);
  rmSync(dir, { recursive: true });
});
