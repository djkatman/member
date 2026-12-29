// 充足率と分析結果を docs/analysis.md にまとめる(段階8)。
// 使い方: node scripts/report.ts  (すべての取り込みの後に実行する)
// 判定は画面と同じ関数(web/lib/)を使う。個人名は出さない。
import { BASE_SESSION } from "../web/lib/sessions.ts";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { activity, elections, facts, funds, jiban, members, official, party, relatives } from "../web/lib/db.ts";
import { hereditary } from "../web/lib/hereditary.ts";
import { ROOT } from "./lib.ts";
import { quantile, wilson } from "../web/lib/stats.ts";

process.chdir(fileURLToPath(new URL("web/", ROOT))); // db.ts は web/ からの相対でデータベースを開く

const all = members().map((m) => {
  const family = relatives(m.id);
  const h = hereditary(family);
  const speeches = activity(m.id);
  const of = (category: string) => speeches.find((a) => a.category === category)?.meetings ?? 0;
  const results = elections(m.id);
  const money = funds(m.id) ?? [];
  const profile = official(m.id);
  return {
    house: m.house, kaiha: m.kaiha, district: m.district, profile, results, money, family,
    party: party(m.id)?.name ?? null,
    hereditary: h !== null, backed: h?.backed ?? false, ground: jiban(m).length > 0,
    terms: profile?.terms ?? (parseInt(m.terms ?? "") || null),
    birth: profile?.birthDate ?? facts(m.id).find((f) => f.field === "birth_date")?.value ?? null,
    questions: of("質疑・討論など"),
    officer: of("政府答弁") > 0 || of("議事運営") > 0,
  };
});
type Member = (typeof all)[number];

const HOUSES = ["衆議院", "参議院"];
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const share = (list: Member[], test: (m: Member) => boolean) =>
  list.length ? `${list.filter(test).length}/${list.length}(${pct(list.filter(test).length / list.length)})` : "—";
const spread = (values: number[], digits = 0) =>
  values.length ? `${quantile(values, 0.5).toFixed(digits)}(${quantile(values, 0.25).toFixed(digits)}〜${quantile(values, 0.75).toFixed(digits)}、${values.length}人)` : "—";
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
const byHouse = (test: (m: Member) => boolean, base: (m: Member) => boolean = () => true) =>
  HOUSES.map((h) => share(all.filter((m) => m.house === h && base(m)), test));

const coverage = table(["項目", ...HOUSES, "主な欠け方"], [
  ["生年月日(年月以上)", ...byHouse((m) => !!m.birth), ""],
  ["出身地(公式)", ...byHouse((m) => !!m.profile?.birthplace), ""],
  ["政党", ...byHouse((m) => !!m.party), "出典は Wikipedia"],
  ["政治家の親族の登録", ...byHouse((m) => m.family.length > 0), "登録がないことは、いないことを示さない"],
  ["選挙の個人得票", ...byHouse((m) => m.results.some((r) => r.votes !== null)), "衆院の比例のみは対象外"],
  ["政治資金の団体", ...byHouse((m) => m.money.length > 0), "総務大臣届出だけ"],
  ["政治資金の収入が読めた団体がある", ...byHouse((m) => m.money.some((f) => f.income !== null)), "文字認識の限界"],
  ["公約・達成状況", "0", "0", "未収集"],
]);

const heredityHouse = table(["院", "世襲", "うち裏付けあり", "地盤の重なり(判定できる人のうち)"], HOUSES.map((h) => {
  const list = all.filter((m) => m.house === h);
  const decidable = list.filter((m) => !m.district.includes("比") || m.results.some((r) => r.kind !== "比例代表"));
  return [h, share(list, (m) => m.hereditary), share(list, (m) => m.backed), share(decidable, (m) => m.ground)];
}));

const parties = [...Map.groupBy(all, (m) => m.party ?? "未登録")].sort((a, b) => b[1].length - a[1].length);
const heredityParty = table(["政党(衆参の合計)", "人数", "世襲", "割合の95%信頼区間"], parties.map(([name, list]) => {
  const hits = list.filter((m) => m.hereditary).length;
  const [low, high] = wilson(hits, list.length);
  return [name, `${list.length}`, `${hits}(${pct(hits / list.length)})`, list.length < 20 ? "人数が少なく比較しない" : `${pct(low)}〜${pct(high)}`];
}));
const total = all.filter((m) => m.hereditary).length;
const ldp = all.filter((m) => m.party === "自由民主党");

// 比較は、同じ院の自由民主党の中で行う(世襲の多くが属し、他党は人数が少ないため)。
const groups = (house: string) => [true, false].map((value) => ldp.filter((m) => m.house === house && m.hereditary === value));
const age = (m: Member) => (m.birth ? 2026 - Number(m.birth.slice(0, 4)) : null);
const numbers = (list: Member[], get: (m: Member) => number | null) => list.map(get).filter((v): v is number => v !== null);
const smd = (m: Member) => m.results.find((r) => r.kind === "小選挙区");
const profileRows = HOUSES.flatMap((h) => {
  const [yes, no] = groups(h);
  const compare = (label: string, f: (list: Member[]) => string) => [h, label, f(yes), f(no)];
  return [
    compare("当選回数", (l) => spread(numbers(l, (m) => m.terms))),
    compare("年齢(2026年)", (l) => spread(numbers(l, age))),
    ...(h === "衆議院" ? [
      compare("小選挙区の得票率(%)", (l) => spread(numbers(l, (m) => (smd(m)?.total ? (smd(m)!.votes! / smd(m)!.total!) * 100 : null)), 1)),
      compare("小選挙区で当選(立候補した人のうち)", (l) => share(l.filter(smd), (m) => smd(m)!.won === 1)),
    ] : []),
  ];
});

const bands: [string, (t: number) => boolean][] = [["1〜2回", (t) => t <= 2], ["3〜5回", (t) => t >= 3 && t <= 5], ["6回以上", (t) => t >= 6]];
const activityRows = HOUSES.flatMap((h) => bands.map(([label, inBand]) => {
  const cells = groups(h).map((list) => {
    // 政府答弁・議事運営の発言がある人(役職者)は、質問の機会が違うため除く。
    const target = list.filter((m) => !m.officer && m.terms !== null && inBand(m.terms));
    return target.length < 10 ? `${target.length}人(少なく比較しない)` : `${spread(target.map((m) => m.questions), 1)}、0回 ${pct(target.filter((m) => m.questions === 0).length / target.length)}`;
  });
  return [h, label, ...cells];
}));

const moneyRows = HOUSES.map((h) => {
  const [yes, no] = groups(h);
  return [h, share(yes, (m) => m.money.length > 0), share(no, (m) => m.money.length > 0),
    share(yes, (m) => m.money.some((f) => f.income !== null)), share(no, (m) => m.money.some((f) => f.income !== null))];
});

const median = (list: Member[], get: (m: Member) => number | null) => quantile(numbers(list, get), 0.5);
const voteShare = (m: Member) => (smd(m)?.total ? (smd(m)!.votes! / smd(m)!.total!) * 100 : null);
const [lowerYes, lowerNo] = groups("衆議院");
const veterans = groups("衆議院").map((list) => list.filter((m) => !m.officer && (m.terms ?? 0) >= 6));

const report = `# 分析のまとめ(段階8)

作成日: ${new Date().toISOString().slice(0, 10)}。\`node scripts/report.ts\` で作り直せる。
現職の国会議員 ${all.length}人が対象。公開前の裏付けが済んでいない値を含む。

## 結果の要点

- 世襲(父母か祖父母が国会議員)は ${total}人(${pct(total / all.length)})。登録漏れがあるため下限。
- 世襲の ${share(all.filter((m) => m.hereditary), (m) => m.party === "自由民主党")} が自由民主党。党内の割合は ${share(ldp, (m) => m.hereditary)}。
- 衆院の自由民主党では、小選挙区の得票率の中央値が、世襲 ${median(lowerYes, voteShare).toFixed(1)}%、世襲でない ${median(lowerNo, voteShare).toFixed(1)}%。原因が世襲かは分からない。
- 同じく当選6回以上で役職の発言がない人の、質疑などの会議数の中央値は、世襲 ${median(veterans[0], (m) => m.questions)}、世襲でない ${median(veterans[1], (m) => m.questions)}。当選回数が少ない層は、世襲の人数が少なく比較できない。
- 現職だけを調べているため、**世襲が当選に有利かどうかは分からない**(落選した人、立候補しなかった人が含まれない)。
- **利権との関係は、このデータでは検証できない。**

## 1. 充足率

${coverage}

## 2. 世襲の偏り

${heredityHouse}

${heredityParty}

信頼区間は、漏れ(登録されていない世襲)による偏りを含まない。政党によって Wikidata や Wikipedia の記述の厚さが違う可能性がある。

## 3. 世襲とそうでない議員の違い(自由民主党の中)

値は中央値(25%点〜75%点、人数)。

${table(["院", "項目", "世襲", "世襲でない(未確認を含む)"], profileRows)}

違いがあっても、世襲が原因とは言えない。年齢、地域、選挙区の事情などをそろえていない。
「世襲でない」には、登録漏れの世襲が混ざる。

## 4. 世襲と国会の活動(自由民主党、役職の発言がない人、当選回数をそろえる)

「質疑・討論など」で発言した会議数の中央値(25%点〜75%点、人数)。第${BASE_SESSION}回国会以降。

${table(["院", "当選回数", "世襲", "世襲でない"], activityRows)}

発言の数は活動の一部で、内容の質、地元活動、党内の仕事を表さない。役職の有無は、この期間の発言の種類から推定した。

## 5. 政治資金

${table(["院", "団体あり: 世襲", "団体あり: 世襲でない", "収入が読めた: 世襲", "収入が読めた: 世襲でない"], moneyRows)}

金額の比較はしない。理由は次の通り。

- 対象が総務大臣届出の団体だけで、都道府県に届け出た団体(政党支部の多くを含むと考えられる)がない。
- 団体間の資金の移し替えがあり、議員ごとに合計すると二重に数える。
- 読み取れたのが一部で、欠け方に偏りがあるかを確かめていない。

利権の有無を調べるには、少なくとも全届出先の報告書、寄附者の分類、公共事業や補助金との対応が必要になる。

## 6. 仮説ごとの状況

${table(["仮説", "このデータで言えること"], [
  ["世襲の議員は多い", "下限の割合は出せる。「多い」かの判断には、過去や他国との比較が必要(未収集)"],
  ["世襲は一部の政党に偏る", "偏りは見える。漏れの影響は残る"],
  ["世襲は選挙に有利", "検証できない(落選者のデータがない)"],
  ["世襲は活動が少ない", "上の表の範囲だけ。発言数は活動の一部"],
  ["一握りの人が利権のための政治をしている", "検証できない"],
])}
`;
writeFileSync(new URL("docs/analysis.md", ROOT), report);
console.log(report);
