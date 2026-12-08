// 選挙公報のページから、どの選挙のどの選挙区の PDF かを読み取る。確かでないものは返さない。
export type Link = { url: string; text: string; heading: string; row: string };
export type Page = { title: string; links: Link[] };

export const ELECTIONS = [
  { key: "shu51", house: "衆", date: [8, 2, 8], test: /第51回衆|(令和8年|R8|2026)[^参]{0,15}衆(議院|院選)|衆(議院|院選)[^参]{0,20}(令和8年|R8|2026)|令和8年2月8日|R8\.2\.8/ },
  { key: "san27", house: "参", date: [7, 7, 20], test: /第27回参|(令和7年|R7|2025)[^衆]{0,15}参(議院|院選)|参(議院|院選)[^衆]{0,20}(令和7年|R7|2025)|令和7年7月20日|R7\.7\.20/ },
  { key: "san26", house: "参", date: [4, 7, 10], test: /第26回参|(令和4年|R4|2022)[^衆]{0,15}参(議院|院選)|参(議院|院選)[^衆]{0,20}(令和4年|R4|2022)|令和4年7月10日|R4\.7\.10/ },
] as const;

// 過去の選挙のページは、開いたリンクの文字がどうであれ読まない。
const OLD = /平成|第(4\d|50)回衆|第(1\d|2[0-5])回参|令和(1|2|3|5|6)年[^区]{0,12}(衆|参)/;

export const flat = (s: string) =>
  s.replace(/<img[^>]*alt="([^"]*)"[^>]*>/gi, "$1").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&")
    .normalize("NFKC").replace(/\s+/g, "").replace(/令和元年/g, "令和1年");

export function parsePage(html: string, base: string): Page {
  const body = html.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "");
  const title = flat(body.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") + " " + flat(body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
  const links: Link[] = [];
  let heading = "";
  const token = /<(h[2-6]|caption)\b[^>]*>([\s\S]*?)<\/\1>|<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of body.matchAll(token)) {
    const inner = m[1] ? [...m[2].matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)] : [];
    if (m[1]) heading = flat(m[2]);
    for (const [href, label] of m[1] ? inner.map((a) => [a[1], a[2]]) : [[m[3], m[4]]]) {
      const start = body.lastIndexOf("<tr", m.index);
      const inRow = start >= 0 && body.lastIndexOf("</tr>", m.index) < start;
      let url: string;
      try { url = new URL(href.replace(/&amp;/g, "&"), base).href.split("#")[0]; } catch { continue; }
      links.push({ url, text: flat(label), heading, row: inRow ? flat(body.slice(start, body.indexOf("</tr>", m.index))) : "" });
    }
  }
  return { title, links };
}

// 区の番号。「第1区」「岐阜県第1区」と、まとめた「第1区から第5区」。
export function wardsOf(text: string): number[] {
  const range = text.match(/(\d{1,2})区?(?:から|~|〜|-)第?(\d{1,2})区/);
  if (range) {
    const [from, to] = [Number(range[1]), Number(range[2])];
    return from < to && to - from < 30 ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [];
  }
  return [...new Set([...text.matchAll(/(\d{1,2})区/g)].map((m) => Number(m[1])))];
}

export type Bulletin = { election: string; wards: number[]; kind: "選挙区" | "比例代表"; url: string };

// trail は、このページを開くまでに辿ったリンクの文字(近い順)。題名で選挙が分からないページに使う。
export function bulletins(page: Page, trail: string[] = []): Bulletin[] {
  const result: Bulletin[] = [];
  for (const link of page.links) {
    if (!/\.pdf($|\?)/i.test(link.url)) continue;
    const near = `${link.text} ${link.row}`;
    const all = `${page.title} ${link.heading} ${near}`;
    if (!/公報/.test(all) || /点字|音声|読み上げ|テキスト版|審査公報|氏名等掲示|候補者の氏名|届出政党の名称|結果|速報|調書|事務所|一覧表|名称及び略称/.test(link.text) || /onsei|yomiage|tenji/i.test(link.url)) continue;
    if ((/審査/.test(near) && !/選挙公報/.test(near)) || /補欠|再選挙|知事|市長|議会議員/.test(near) || OLD.test(all)) continue;
    // 近くの記述を優先して、どの選挙かを決める。2つ以上当てはまるときは読まない。
    const hit = [near, link.heading, page.title, ...trail].map((t) => ELECTIONS.filter((e) => e.test.test(t))).find((h) => h.length > 0);
    if (hit?.length !== 1) continue;
    const { key, house } = hit[0];
    const proportional = /比例/.test(near) || (/比例/.test(link.heading) && !/\d区|選挙区(選出)?/.test(near.replace(/比例代表選挙区/g, "")));
    if (proportional) { result.push({ election: key, wards: [], kind: "比例代表", url: link.url }); continue; }
    if (house === "衆") {
      const wards = [link.text, link.row, link.heading].map(wardsOf).find((w) => w.length > 0);
      // 区の指定が複数あるのは「まとめ」の指定だけを認める。
      if (wards && (wards.length === 1 || /から|~|〜|-/.test(`${near} ${link.heading}`))) result.push({ election: key, wards, kind: "選挙区", url: link.url });
    } else if (/選挙区/.test(`${near} ${link.heading}`)) {
      result.push({ election: key, wards: [], kind: "選挙区", url: link.url });
    }
  }
  return result;
}

// PDF の題字の文字認識と照合する。公報でないものや、違う投票日・区が読めたら false。
// 「公報」の題字と投票日を確かめられなければ null。
export function confirm(head: string, election: string, wards: number[]): boolean | null {
  const text = head.normalize("NFKC").replace(/\s+/g, "");
  const [year, month, day] = ELECTIONS.find((e) => e.key === election)!.date;
  if (/平成\d+年|事務所一覧|名称及び略称|音声/.test(text)) return false;
  const titled = /公報|公[觀極幸]|選[挙拳举車]公/.test(text); // 文字認識の誤りを含めて「公報」
  const dated = text.match(/令和(\d+)年(\d+)月(\d+)日/);
  if (dated && (Number(dated[1]) !== year || Number(dated[2]) !== month || Number(dated[3]) !== day)) return false;
  const read = wardsOf(text);
  if (wards.length === 1 && read.length === 1 && read[0] !== wards[0]) return false;
  return titled && dated && (wards.length !== 1 || read.length === 1) ? true : null;
}
