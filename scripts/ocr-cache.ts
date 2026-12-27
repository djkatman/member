// PDF の文字認識の結果を保存して使い回す。
// 文字認識は実行した環境によって結果が変わることがあるので、
// PDF と読み取りプログラム(.swift)の内容が同じ間は読み直さない。
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const hash = (file: string | URL) => createHash("sha256").update(readFileSync(file)).digest("hex");

export async function cachedOcr(pdf: string, source: string | URL, read: () => string | Promise<string>): Promise<string> {
  const file = `${pdf}.ocr.json`;
  const key = `${hash(source)} ${hash(pdf)}`;
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, "utf8"));
    if (saved.key === key) return saved.output;
  }
  const output = await read();
  writeFileSync(file, JSON.stringify({ key, output }));
  return output;
}
