// 作業が失敗したら、ファイルを作業前の状態に戻す。
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export function withBackup(file: string, work: () => void) {
  const backup = `${file}.before-update`;
  const lock = `${file}.lock`;
  if (existsSync(lock) && alive(Number(readFileSync(lock, "utf8")))) throw new Error("別の更新が実行中です");
  writeFileSync(lock, String(process.pid));
  try {
    // 控えが残っているのは、前回が強制終了されたとき。先に戻す。
    if (existsSync(backup)) copyFileSync(backup, file);
    else if (existsSync(file)) copyFileSync(file, backup);
    try {
      work();
    } catch (error) {
      if (existsSync(backup)) copyFileSync(backup, file);
      throw error;
    } finally {
      rmSync(backup, { force: true });
    }
  } finally {
    rmSync(lock, { force: true });
  }
}
