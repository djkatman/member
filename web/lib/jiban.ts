// 地盤の重なり: 先代の親族の国会議員と、同じ都道府県の選挙区から出ていること。
// 区割りは時代で変わるため、区の番号は比べない。後継指名や後援会の引き継ぎを確認したものではない。
export const PREFECTURES = ("北海道 青森 岩手 宮城 秋田 山形 福島 茨城 栃木 群馬 埼玉 千葉 東京 神奈川 新潟 富山 石川 福井 山梨 長野 " +
  "岐阜 静岡 愛知 三重 滋賀 京都 大阪 兵庫 奈良 和歌山 鳥取 島根 岡山 広島 山口 徳島 香川 愛媛 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄").split(" ");

const NAMES = PREFECTURES.join("|");
const DISTRICT = new RegExp(`(${NAMES})[都府県]?(?:・(${NAMES})県?)?(?:第?\\d+区|選挙区|全県区|地方区)`, "g");

// 国政の選挙区の表記(例: 旧群馬3区、群馬県第4区、鳥取県・島根県選挙区)から都道府県を取り出す。
export function districtPrefectures(text: string): string[] {
  const found = [...text.normalize("NFKC").matchAll(DISTRICT)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
  return [...new Set(found)];
}

// 名簿の選挙区(例: 群馬4、鳥取・島根、東京)の都道府県。比例は空。
export const rosterPrefectures = (district: string) =>
  district.includes("比") ? [] : district.replace(/\d+$/, "").split("・").filter((p) => PREFECTURES.includes(p));

// 本人より上の世代の親族(兄弟姉妹、配偶者、子は含めない)。
export const isElder = (kind: string) => /(父|母|親|祖父母)$/.test(kind.replace(/[(（].*?[)）]/g, ""));

export type Overlap = { name: string; kind: string; prefectures: string[]; backed: boolean };

export function overlaps(
  own: string[],
  relatives: { name: string; kind: string; diet: boolean; backed: boolean; prefectures: string[] }[],
): Overlap[] {
  return relatives.flatMap((r) => {
    const shared = r.diet && isElder(r.kind) ? r.prefectures.filter((p) => own.includes(p)) : [];
    return shared.length ? [{ name: r.name, kind: r.kind, prefectures: shared, backed: r.backed }] : [];
  });
}
