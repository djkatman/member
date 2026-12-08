// Wikipedia の「親族(政治家)」欄の読み取り。
const KIN = /父|母|おじ|おば|兄|弟|姉|妹|夫|妻|子|男|女|甥|姪|孫|従|いとこ|はとこ|義|養|婿|嫁|舅|姑|親戚|遠縁|配偶者/;
export type Entry = { kind: string; name: string; note: string; link: string | null; footnote: number };

export function entries(value: string): { parsed: Entry[]; unparsed: string[] } {
  // 同じ名前の別人を取り違えないよう、リンク先は名前ではなく出現した位置に結び付ける(\x01番号\x01 の印)。
  const links: { shown: string; target: string }[] = [];
  const flat = value
    .replace(/\{\{仮リンク\|([^|}]+)[^}]*\}\}/g, "$1")
    .replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, target, label) => {
      const shown = (label || target).replace(/ \(.*\)$/, "").replace(/（(?:先代|初代|[0-9一二三四五]+代目)）$/, "");
      links.push({ shown: shown.replace(/[\s　]/g, ""), target: target.split("#")[0] });
      return `${shown}\x01${links.length - 1}\x01`;
    })
    .replace(/\{\{(?:nowrap|small|smaller)\|([^{}]*)\}\}/gi, "$1")
    .replace(/\{\{(?:plainlist|flatlist|ubl|unbulleted list|hlist)\s*\|/gi, "\n")
    .replace(/<br[^>]*>|<\/?li>|\|/gi, "\n")
    .replace(/\{\{|\}\}|<[^>]+>|'''?|&nbsp;/g, "");
  const parsed: Entry[] = [];
  const unparsed: string[] = [];
  for (const raw of flat.split("\n")) {
    const footnote = Number(raw.includes("※"));
    const marked = [...raw.matchAll(/\x01(\d+)\x01/g)].map((m) => links[Number(m[1])]);
    const line = raw
      .replace(/※|\x01\d+\x01/g, "")
      .replace(/^[\s*#:;・]+/, "")
      .replace(/^([^（(・：:]+)[（(](父方|母方)[）)]/, "$2$1") // 「祖父（母方）・氏名」の形式
      .trim();
    if (!line) continue;
    const paren = line.match(/^(.*?)[（(](.*)[）)]/);
    const head = (paren ? paren[1] : line).trim();
    const inside = paren ? paren[2] : "";
    let kind = "", name = "", note = inside;
    // 空白区切りは姓名の区切りと紛らわしいため、続柄の語と完全に一致する場合だけ認める。
    const before =
      head.match(/^([^・：:]{1,15})[・：:]\s*(.+)$/) ??
      head.match(/^((?:父方|母方)?の?(?:高|曾|曽|大|義)?(?:祖父|祖母|伯父|叔父|伯母|叔母|父|母|兄|弟|姉|妹))[\s　]+(.+)$/);
    const first = inside.split(/[、,・]/)[0];
    if (before && KIN.test(before[1])) [, kind, name] = before;
    else if (paren && first.length <= 12 && KIN.test(first) && !/大臣|議員|知事|長$/.test(first)) {
      kind = first; name = head; note = inside.slice(first.length + 1);
    }
    name = name.replace(/[\s　]/g, "");
    if (!kind || !name || name.length > 15) { unparsed.push(line); continue; }
    parsed.push({ kind: kind.trim(), name, note, link: marked.find((l) => l.shown === name)?.target ?? null, footnote });
  }
  return { parsed, unparsed };
}
