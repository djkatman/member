import Link from "next/link";
import { PREFECTURES } from "../../lib/jiban.ts";
import { memberRows } from "../../lib/rows.ts";
import { share, SITE_NAME } from "../../lib/site.ts";
import { type Count, count, inPrefecture, percent, prefectureCode, prefectureName } from "../../lib/summary.ts";

export const metadata = share(`世襲・同地盤の集計(政党別・都道府県別) | ${SITE_NAME}`, "現職の国会議員の世襲と同地盤の人数を、院・政党・都道府県ごとに同じ基準で集計しています。定義と限界も示します。", "/hereditary/");

function Table({ head, rows }: { head: string; rows: (Count & { href?: string })[] }) {
  return (
    <div className="card scroll">
      <table>
        <thead><tr><th>{head}</th><th>人数</th><th>世襲</th><th>世襲の割合</th><th>うち出典未確認</th><th>同地盤</th><th>同地盤の割合</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.href ? <Link href={r.href} prefetch={false}>{r.label}</Link> : r.label}</td>
              <td>{r.total}</td><td>{r.hereditary}</td><td>{percent(r.hereditary, r.total)}</td><td>{r.unbacked}</td>
              <td>{r.ground}</td><td>{percent(r.ground, r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Page() {
  const rows = memberRows();
  const houses = ["衆議院", "参議院"].map((h) => count(h, rows.filter((r) => r.house === h)));
  const parties = [...Map.groupBy(rows, (r) => r.party || "未登録")]
    .map(([name, members]) => count(name, members))
    .sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "ja"));
  const areas = PREFECTURES.map((p) => ({ ...count(prefectureName(p), inPrefecture(rows, p)), href: `/areas/${prefectureCode(p)}/` }));
  return (
    <>
      <h1>世襲・同地盤の集計</h1>
      <p>
        <strong>世襲</strong>は、父母か祖父母が国会議員だった人です(義理の関係、伯父叔父は含みません)。
        <strong>同地盤</strong>は、先代の親族の国会議員と同じ都道府県の選挙区から出ている人です(後継指名や後援会の引き継ぎは確認していません)。
      </p>
      <p className="note">
        親族の登録には漏れがあるため、実際の人数はこれより多い可能性があります。世襲かどうかは事実として示すもので、議員の活動の評価ではありません。
        10人未満の区分は割合を出しません。詳しくは<Link href="/about/">このサイトについて</Link>。
      </p>
      <h2>院ごと</h2>
      <Table head="院" rows={[...houses, count("全体", rows)]} />
      <h2>政党ごと(人数の多い順)</h2>
      <Table head="政党" rows={parties} />
      <h2>都道府県ごと(比例代表の議員を除く)</h2>
      <Table head="都道府県" rows={areas} />
    </>
  );
}
