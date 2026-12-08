// 世襲: 父母か祖父母が国会議員だった人。義理の関係、養親、伯父叔父、曽祖父より上は含めない。
// scripts/wikipedia-family.ts の集計と同じ定義。
const DIRECT = /^(?:(?:(?:父方|母方)の?|外)?(?:実)?(?:父|母|祖父|祖母)|親|祖父母)$/;

export type Hereditary = { backed: boolean; basis: string };

export function hereditary(relatives: { name: string; kind: string; diet: boolean; backed: boolean }[]): Hereditary | null {
  const found = relatives.filter((r) => r.diet && DIRECT.test(r.kind));
  if (!found.length) return null;
  return { backed: found.some((r) => r.backed), basis: found.map((r) => `${r.kind}: ${r.name}`).join("、") };
}
