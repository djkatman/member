// 衆議院の委員名簿のページから、委員会名と委員を取り出す。
export type Committee = { name: string; asOf: string | null; members: { name: string; kana: string; role: string }[] };

const text = (cell: string) => cell.replace(/<[^>]+>|&nbsp;/g, " ").replace(/[\s　]+/g, " ").trim();

export function committee(html: string): Committee {
  const name = html.match(/<title>\s*委員名簿\s*([^<]+?)\s*<\/title>/i)?.[1];
  if (!name) throw new Error("委員会名を読み取れません");
  const members = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/gis)]
    .map((r) => [...r[1].matchAll(/<td[^>]*>(.*?)<\/td>/gis)].map((c) => text(c[1])))
    .filter((c) => c.length === 4 && /君$/.test(c[1]))
    .map(([role, member, kana]) => ({ name: member.replace(/君$/, "").trim(), kana, role: role === "委員" ? "" : role }));
  if (!members.length) throw new Error(`委員がいません: ${name}`);
  return { name, asOf: html.match(/(令和[\s\d０-９元年月]+日)現在/)?.[1].replace(/\s/g, "") ?? null, members };
}
