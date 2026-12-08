// 衆参の公式プロフィールから事実の項目だけを取り出す。経歴の文章は保存しない。
export type Profile = {
  birthDate: string | null; // YYYY-MM-DD または YYYY-MM
  birthplace: string | null;
  terms: number | null; // 現在の院での当選回数
  otherTerms: number | null; // もう一方の院での当選回数
  electionYears: string | null;
  committees: { name: string; role: string }[];
  posts: string[]; // 経歴に記載された政府の役職
  asOf: string | null;
};

const KANJI = "〇一二三四五六七八九";
// 「五十四」「十六」「元」「54」を数にする。
export function number(value: string): number {
  const s = value.normalize("NFKC");
  if (s === "元") return 1;
  if (/^\d+$/.test(s)) return Number(s);
  const [tens, ones] = s.includes("十") ? s.split("十") : ["〇", s];
  const digit = (c: string, empty: number) => (c ? KANJI.indexOf(c) : empty);
  return s.includes("十") ? digit(tens, 1) * 10 + digit(ones, 0) : [...ones].reduce((n, c) => n * 10 + KANJI.indexOf(c), 0);
}

const ERA: Record<string, number> = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 };
const NUM = "[0-9０-９元〇一二三四五六七八九十]+";

export function birth(bio: string): { date: string | null; place: string | null } {
  // 月日は省略される場合がある。「生まれ」「生」「出身」の手前の日付を生年月日とする。
  const m = bio.match(new RegExp(
    `(?:(明治|大正|昭和|平成)(${NUM})|([12１２一二][0-9０-９〇一二三四五六七八九]{3}))年(?:（[^）]*）)?` +
    `(?:(${NUM})月(?:(${NUM})日)?)?[、，]?\\s*([^。○]{0,40}?)(生まれ|出身|生(?=[、，。\\s]|$))`));
  if (!m) return { date: null, place: null };
  const [, era, eraYear, western, month, day, rest, ending] = m;
  const year = era ? ERA[era] + number(eraYear) : number(western);
  const date = [year, ...(month ? [number(month)] : []), ...(day ? [number(day)] : [])]
    .map((n) => String(n).padStart(2, "0")).join("-");
  // 出身地は出生地と同じとは限らないので使わない。
  const place = ending === "出身" ? undefined : rest.replace(/^[\s、，]+/, "").match(
    /^(?:北海道|東京都|京都府|大阪府|[一-龠]{2,3}県)(?:[一-龠ぁ-んァ-ヶ]{1,7}?郡)?(?:[一-龠ぁ-んァ-ヶ]{1,7}?市)?(?:[一-龠ぁ-んァ-ヶ]{1,7}?[区町村])?/,
  )?.[0];
  return { date, place: place ?? null };
}

export function posts(bio: string): string[] {
  const found = bio.matchAll(
    /(?:内閣総理大臣|副総理|内閣官房(?:副)?長官|[一-龠・]{0,16}(?:大臣政務官|副大臣|大臣|政務次官|政務官)(?:（[^）]{1,30}）)?)(?!秘書|補佐|官房|官秘)/g,
  );
  const names = [...found].map((m) =>
    m[0].replace(/^.*?(?:内閣で|内閣の|後に|歴任し|就任し)/, "")
      .replace(/^(?:(?:平成|令和|昭和)?[0-9０-９一二三四五六七八九十元]*[年月日])+/, "").replace(/^[・、]+/, "").replace(/^(?:元|前|現|兼|第[一二三四五六七八九十]+次)+/, ""),
  );
  // 「大臣」だけの一致は役職名ではない。
  return [...new Set(names.filter((n) => n.length > 3 || n === "副総理"))].filter((n) => !/^(大臣|政務官)$/.test(n));
}

const plain = (html: string) =>
  html.replace(/<!--.*?-->|<(script|style)[^>]*>.*?<\/\1>/gis, "").replace(/<br[^>]*>/gi, "\n")
    .replace(/<[^>]+>|&nbsp;/g, " ").replace(/[ \t\r　]+/g, " ");

export function lower(html: string): Profile {
  const text = plain(html).replace(/\n/g, "");
  const start = text.indexOf("選出");
  const bio = text.slice(start, text.indexOf("ホームページについて", start));
  // 地方議会の当選回数が先に出ることがあるので、最後の記載を使う。
  const term = [...bio.matchAll(new RegExp(`当選\\s*(${NUM})回`, "g"))].at(-1);
  const other = bio.match(new RegExp(`参\\s*(${NUM})回`));
  return {
    ...(({ date, place }) => ({ birthDate: date, birthplace: place }))(birth(bio)),
    terms: term ? number(term[1]) : null,
    otherTerms: other ? number(other[1]) : null,
    electionYears: null,
    committees: [],
    posts: posts(bio),
    asOf: bio.match(/（(令和[^（）]*?)現在）/)?.[1].replace(/\s/g, "") ?? null,
  };
}

export function upper(html: string): Profile {
  const value = (label: string) =>
    html.match(new RegExp(`<dt>[^<]*${label}[^<]*</dt>\\s*<dd>(.*?)</dd>`, "s"))?.[1] ?? "";
  const election = plain(value("当選回数")).replace(/\n/g, "").split("／").map((s) => s.trim());
  const roles = plain(value("役職等一覧")).split("\n").map((s) => s.trim()).filter(Boolean);
  const bio = plain(html.match(/<p class="profile2">(.*?)<\/p>/s)?.[1] ?? "").replace(/\n/g, "");
  const terms = election.join("／").match(/当選\s*(\d+)\s*回/)?.[1];
  return {
    ...(({ date, place }) => ({ birthDate: date, birthplace: place }))(birth(bio)),
    terms: terms ? Number(terms) : null,
    otherTerms: null,
    electionYears: election.find((s) => /年/.test(s) && !/任期|日$/.test(s)) ?? null,
    committees: roles
      .filter((r) => !/現在$/.test(r))
      .map((r) => {
        const [, name, role = ""] = r.match(/^(.*?)(?:（(長|理|幹|会長|理事|幹事)）)?$/)!;
        return { name, role };
      }),
    posts: posts(bio),
    asOf: roles.find((r) => /現在$/.test(r))?.replace(/現在$/, "") ?? null,
  };
}
