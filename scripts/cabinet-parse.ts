// 首相官邸の閣僚等名簿のページから、役職と氏名を取り出す。退任した人は期間付きで残る。
export type Office = { title: string; name: string; kana: string; house: string | null; period: string | null };

const plain = (s: string) => s.replace(/<[^>]+>|&nbsp;/g, "").replace(/[\s　]+/g, " ").trim();

export function cabinet(html: string): { asOf: string | null; offices: Office[] } {
  const offices = [...html.matchAll(/<li class="list-profile__item[^"]*">(.*?)<\/li>/gs)].map(([, item]) => {
    const title = item.match(/class="list-profile__title">(.*?)<\/div>/s)?.[1] ?? "";
    const lines = title.split(/<br\s*\/?>/i).map(plain).filter(Boolean);
    const body = item.match(/class="list-profile__name">(.*?)<\/p>/s)?.[1] ?? "";
    // 外字の氏名は画像になっていて空になる。読みで照合する。
    const name = plain(body.replace(/<span class="list-profile__name--ruby">.*?<\/span>/s, ""));
    const kana = plain(body.match(/--ruby">(.*?)<\/span>/s)?.[1] ?? "").replace(/[()（）]/g, "").trim();
    const house = item.match(/class="label[^"]*">\s*(衆議院|参議院)/)?.[1] ?? null;
    const period = lines.find((l) => /～/.test(l)) ?? null;
    return { title: lines.filter((l) => l !== period).join("、"), name, kana, house, period };
  });
  return { asOf: html.match(/(令和[０-９\d元]+年[０-９\d]+月[０-９\d]+日)現在/)?.[1].normalize("NFKC") ?? null, offices };
}
