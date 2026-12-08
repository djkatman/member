// 表計算ファイルを「行ごとの、列番号 → 文字列」にする。xlsx は unzip コマンド、旧形式の xls は自前で読む。
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export type Sheet = Map<number, string>[];

const unescape = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[e as "lt"]);
const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

// breaks は改ページの位置(その番号の行の手前で次のページになる。0 始まり)。
export function xlsx(file: string): Sheet & { breaks: number[] } {
  const entry = (name: string) => execFileSync("unzip", ["-p", file, name], { maxBuffer: 1e8 }).toString();
  const strings = [...entry("xl/sharedStrings.xml").matchAll(/<si>(.*?)<\/si>/gs)].map(([, si]) =>
    unescape([...si.replace(/<rPh.*?<\/rPh>/gs, "").matchAll(/<t(?: [^>]*)?>(.*?)<\/t>/gs)].map((m) => m[1]).join("")));
  const xml = entry("xl/worksheets/sheet1.xml");
  const rows: Sheet = [];
  for (const [, number, row] of xml.matchAll(/<row r="(\d+)"[^>]*?(?<!\/)>(.*?)<\/row>/gs)) {
    const cells = new Map<number, string>();
    for (const [, ref, attributes, body] of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const value = body?.match(/<v>(.*?)<\/v>/s)?.[1];
      if (value !== undefined) cells.set(column(ref), attributes.includes('t="s"') ? strings[Number(value)] : unescape(value));
    }
    rows[Number(number) - 1] = cells;
  }
  const breaks = [...(xml.match(/<rowBreaks.*?<\/rowBreaks>/s)?.[0].matchAll(/<brk id="(\d+)"/g) ?? [])].map((m) => Number(m[1]));
  return Object.assign(Array.from(rows, (r) => r ?? new Map<number, string>()), { breaks });
}

// xls (BIFF8): 複合ファイルから Workbook を取り出し、最初のシートの文字列と数値を読む。
export function xls(file: string): Sheet {
  const data = readFileSync(file);
  const size = 1 << data.readUInt16LE(30);
  const sector = (n: number) => data.subarray((n + 1) * size, (n + 2) * size);
  const fatSectors = Array.from({ length: Math.min(data.readUInt32LE(44), 109) }, (_, i) => data.readUInt32LE(76 + i * 4));
  const fat = fatSectors.flatMap((s) => Array.from({ length: size / 4 }, (_, i) => sector(s).readUInt32LE(i * 4)));
  const chain = (start: number) => {
    const parts = [];
    for (let n = start; n < 0xfffffffa; n = fat[n]) parts.push(sector(n));
    return Buffer.concat(parts);
  };
  const directory = chain(data.readUInt32LE(48));
  let book: Buffer | undefined;
  for (let at = 0; at < directory.length; at += 128) {
    const name = directory.toString("utf16le", at, at + Math.max(0, directory.readUInt16LE(at + 64) - 2));
    if (name === "Workbook") book = chain(directory.readUInt32LE(at + 116)).subarray(0, directory.readUInt32LE(at + 120));
  }
  if (!book) throw new Error("Workbook がありません");

  const records: { type: number; body: Buffer }[] = [];
  for (let at = 0; at + 4 <= book.length; at += 4 + book.readUInt16LE(at + 2)) {
    records.push({ type: book.readUInt16LE(at), body: book.subarray(at + 4, at + 4 + book.readUInt16LE(at + 2)) });
  }

  // 共有文字列表。長いものは CONTINUE に分かれ、文字の途中で切れると先頭に文字幅の指定が付く。
  const start = records.findIndex((r) => r.type === 0x00fc);
  const chunks = [records[start].body];
  for (let i = start + 1; records[i]?.type === 0x003c; i++) chunks.push(records[i].body);
  let chunk = 0;
  let at = 8;
  const next = () => {
    if (at >= chunks[chunk].length) [chunk, at] = [chunk + 1, 0];
  };
  const skip = (n: number) => {
    while (n > 0) {
      next();
      const step = Math.min(n, chunks[chunk].length - at);
      at += step;
      n -= step;
    }
  };
  const strings: string[] = [];
  for (let i = 0; i < records[start].body.readUInt32LE(4); i++) {
    next();
    let length = chunks[chunk].readUInt16LE(at);
    let flags = chunks[chunk].readUInt8(at + 2);
    at += 3;
    let rich = 0;
    let extra = 0;
    if (flags & 8) { rich = chunks[chunk].readUInt16LE(at); at += 2; }
    if (flags & 4) { extra = chunks[chunk].readUInt32LE(at); at += 4; }
    let text = "";
    while (length > 0) {
      if (at >= chunks[chunk].length) { [chunk, at] = [chunk + 1, 1]; flags = chunks[chunk].readUInt8(0); }
      const width = flags & 1 ? 2 : 1;
      const count = Math.min(length, (chunks[chunk].length - at) / width);
      text += chunks[chunk].toString(width === 2 ? "utf16le" : "latin1", at, at + count * width);
      at += count * width;
      length -= count;
    }
    skip(rich * 4 + extra);
    strings.push(text);
  }

  const rows: Sheet = [];
  const set = (row: number, col: number, value: string) => (rows[row] ??= new Map()).set(col, value);
  const rk = (n: number) => {
    const b = Buffer.alloc(8);
    b.writeInt32LE(n & ~3, 4);
    const value = n & 2 ? n >> 2 : b.readDoubleLE(0);
    return String(n & 1 ? value / 100 : value);
  };
  let sheets = 0;
  for (const { type, body } of records) {
    if (type === 0x0809 && body.readUInt16LE(2) === 0x0010 && ++sheets > 1) break;
    if (!sheets) continue;
    if (type === 0x00fd) set(body.readUInt16LE(0), body.readUInt16LE(2), strings[body.readUInt32LE(6)]);
    if (type === 0x0203) set(body.readUInt16LE(0), body.readUInt16LE(2), String(body.readDoubleLE(6)));
    if (type === 0x027e) set(body.readUInt16LE(0), body.readUInt16LE(2), rk(body.readInt32LE(6)));
    if (type === 0x00bd) {
      for (let i = 4, col = body.readUInt16LE(2); i + 6 <= body.length - 2; i += 6, col++) set(body.readUInt16LE(0), col, rk(body.readInt32LE(i + 2)));
    }
  }
  return Array.from(rows, (r) => r ?? new Map());
}
