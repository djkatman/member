import assert from "node:assert/strict";
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { cachedOcr } from "../../scripts/ocr-cache.ts";

test("文字認識は、PDF か読み取りプログラムの内容が変わるまで読み直さない", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ocr-"));
  const [pdf, source] = [path.join(dir, "a.pdf"), path.join(dir, "ocr.swift")];
  writeFileSync(pdf, "pdf");
  writeFileSync(source, "v1");
  let n = 0;
  const read = () => String(++n);
  assert.equal(await cachedOcr(pdf, source, read), "1");
  utimesSync(source, new Date(), new Date(Date.now() + 60_000)); // 展開し直して日時だけ変わった場合
  assert.equal(await cachedOcr(pdf, source, read), "1");
  writeFileSync(source, "v2");
  assert.equal(await cachedOcr(pdf, source, read), "2");
  writeFileSync(pdf, "new pdf");
  assert.equal(await cachedOcr(pdf, source, read), "3");
  rmSync(dir, { recursive: true });
});
