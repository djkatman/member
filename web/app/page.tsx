import Link from "next/link";
import { freshness } from "../lib/db.ts";
import { memberRows } from "../lib/rows.ts";
import { jsonLd, share, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "../lib/site.ts";
import { count, percent } from "../lib/summary.ts";

export const metadata = share(`国会議員の経歴・政治資金・家系と地盤を出典で確かめる | ${SITE_NAME}`, SITE_DESCRIPTION, "/");

const MENU = [
  ["/members/", "議員一覧", "氏名・政党・選挙区で探す"],
  ["/areas/", "都道府県から探す", "地元の選挙区の議員を見る"],
  ["/parties/", "政党から探す", "政党ごとの議員と世襲の人数"],
  ["/hereditary/", "世襲・同地盤の集計", "院・政党・都道府県ごとの人数"],
  ["/former/", "退任の記録", "名簿から消えた議員、内閣の役職の退任"],
  ["/about/", "このサイトについて", "考え方、指標の定義、出典、限界"],
];

// 1系列の横棒。値は文字でも示すので、色だけに意味を持たせない。
function Bars({ items, max }: { items: { label: string; value: number; text: string }[]; max: number }) {
  return (
    <ul className="bars">
      {items.map((x) => (
        <li key={x.label} title={`${x.label}: ${x.text}`}>
          <span>{x.label}</span>
          <span className="track"><span style={{ width: `${(x.value / max) * 100}%` }} /></span>
          <span className="value">{x.text}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Page() {
  const rows = memberRows();
  const all = count("全体", rows);
  const houses = ["衆議院", "参議院"].map((h) => count(h, rows.filter((r) => r.house === h)));
  const parties = [...Map.groupBy(rows, (r) => r.party || "未登録")]
    .map(([name, members]) => count(name, members))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "ja"));
  const large = parties.filter((p) => p.total >= 10);
  const rate = (p: { hereditary: number; total: number }) => (p.hereditary / p.total) * 100;
  const { fetched } = freshness();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ "@type": "WebSite", name: SITE_NAME, url: `${SITE_URL}/`, inLanguage: "ja" }) }} />
      <h1>国会議員の活動と家系・地盤を、出典から確かめる</h1>
      <p>
        議員カルテは、衆議院と参議院の現職議員の公開情報を集めたサイトです。経歴、政治家の親族、国会での活動、政治資金、選挙結果を、出典を付けてまとめています。
        議員に点数や順位は付けません。
      </p>
      <ul className="tiles">
        {MENU.map(([href, title, text]) => <li key={href}><Link href={href}><strong>{title}</strong><small>{text}</small></Link></li>)}
      </ul>

      <ul className="stats">
        <li><span>現職の国会議員</span><strong>{all.total}</strong> 人<small>{houses.map((h) => `${h.label} ${h.total}人`).join(" / ")}</small></li>
        <li><span>世襲</span><strong>{all.hereditary}</strong> 人<small>{percent(all.hereditary, all.total)}・うち出典未確認 {all.unbacked}人</small></li>
        <li><span>同地盤</span><strong>{all.ground}</strong> 人<small>{percent(all.ground, all.total)}</small></li>
      </ul>

      <section className="card">
        <h2>政党ごとの議員数</h2>
        <Bars max={parties[0].total} items={parties.map((p) => ({ label: p.label, value: p.total, text: `${p.total}人` }))} />
      </section>
      <section className="card">
        <h2>政党ごとの世襲の割合</h2>
        <Bars max={Math.max(...large.map(rate), 1)} items={large.map((p) => ({ label: p.label, value: rate(p), text: `${percent(p.hereditary, p.total)}(${p.hereditary}/${p.total}人)` }))} />
        <p className="note">議員が10人以上の政党を、人数の多い順に並べています。親族の登録には漏れがあり、出典を確認できていないものを含みます。世襲かどうかは活動の評価ではありません。</p>
        <p><Link href="/hereditary/">定義と全政党の表を見る</Link></p>
      </section>
      <p className="note">情報を取得した最後の日: {fetched}</p>
    </>
  );
}
