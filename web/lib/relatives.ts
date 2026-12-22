// Wikidata と Wikipedia の親族情報を、同じ相手・同じ続柄ごとにまとめる。
export type Entry = {
  name: string;
  kind: string;
  qid: string | null;
  note: string;
  origin: "Wikidata" | "Wikipedia" | "訂正"; // 訂正は管理画面で人が直した値
  diet: boolean; // 国会議員の経験がある
  backed: boolean; // Wikidata の出典、または Wikipedia の欄の脚注がある
  url: string;
};
export type Relative = {
  name: string;
  kind: string;
  qid: string | null;
  note: string;
  diet: boolean;
  backed: boolean;
  sources: { origin: Entry["origin"]; url: string }[];
};

const compact = (s: string) => s.replace(/[\s　]/g, "");
export const sameKind = (a: string, b: string) =>
  a === b ||
  (a === "祖父母" && /^(父方|母方|外)?の?祖(父|母)$/.test(b)) ||
  (a === "親" && /^(父|母)$/.test(b)) ||
  a === "親族";

export function mergeRelatives(entries: Entry[]): Relative[] {
  const merged: Relative[] = [];
  // 続柄が具体的な Wikipedia を先に置く。
  const ordered = [...entries].sort((a, b) => Number(a.origin === "Wikidata") - Number(b.origin === "Wikidata"));
  for (const e of ordered) {
    const samePerson = merged.filter(
      (m) => (e.qid && m.qid === e.qid) || ((!e.qid || !m.qid) && compact(m.name) === compact(e.name)),
    );
    // 同名の親子などを混ぜないよう、相手が複数の続柄を持つ場合は続柄が合うものだけにまとめる。
    const target =
      samePerson.find((m) => sameKind(e.kind, m.kind)) ??
      (e.origin === "Wikidata" && samePerson.length === 1 ? samePerson[0] : undefined);
    const source = { origin: e.origin, url: e.url };
    if (!target) {
      merged.push({ name: e.name, kind: e.kind, qid: e.qid, note: e.note, diet: e.diet, backed: e.backed, sources: [source] });
      continue;
    }
    target.qid ??= e.qid;
    target.backed ||= e.backed;
    target.diet ||= e.diet;
    if (!target.sources.some((s) => s.url === e.url)) target.sources.push(source);
  }
  return merged;
}
