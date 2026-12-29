// 取り込む国会の回次と、原本の置き場所。
// 終わってから時間がたった国会の原本は、--refetch でも取り直さない(内容が変わらず、取得先の負担になるため)。
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { FIRST_SESSION, parseSessions, type Session } from "../web/lib/sessions.ts";
import { ROOT } from "./lib.ts";

const URL_KAIKI = "https://www.shugiin.go.jp/internet/itdb_annai.nsf/html/statics/shiryo/kaiki.htm";
const RECENT_DAYS = 90; // 閉会後もしばらくは会議録や答弁が追加される

export async function sessions(refetch: boolean): Promise<Session[]> {
  const file = new URL("data/raw/sessions/kaiki.htm", ROOT);
  if (refetch || !existsSync(file)) {
    mkdirSync(new URL(".", file), { recursive: true });
    const res = await fetch(URL_KAIKI, { headers: { "User-Agent": "research-script/0.1" } });
    if (!res.ok) throw new Error(`会期一覧 ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const today = new Date().toISOString().slice(0, 10);
  const list = parseSessions(new TextDecoder("shift_jis").decode(readFileSync(file)))
    .filter((s) => s.session >= FIRST_SESSION && s.start <= today);
  // 読み落としがあると回が抜けるので、連番であることを確かめる。
  if (!list.length || list.length !== list.at(-1)!.session - FIRST_SESSION + 1) {
    throw new Error(`会期一覧を読み落としています: ${list.map((s) => s.session).join(",")}`);
  }
  return list;
}

// 回ごとの原本のフォルダ。取り直すときは、開会中か閉会して間もない回と、最新の回だけを消す。
export function rawDir(kind: "diet" | "kokkai", s: Session, latest: number, refetch: boolean): URL {
  const dir = new URL(`data/raw/${kind}/${s.session}/`, ROOT);
  const recent = s.session === latest || Date.now() - Date.parse(s.end) < RECENT_DAYS * 86_400_000;
  if (refetch && recent) rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}
