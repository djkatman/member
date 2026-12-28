import Link from "next/link";
import { PREFECTURES } from "../../lib/jiban.ts";
import { memberRows } from "../../lib/rows.ts";
import { share, SITE_NAME } from "../../lib/site.ts";
import { inPrefecture, prefectureCode, prefectureName } from "../../lib/summary.ts";

export const metadata = share(`都道府県から国会議員を探す | ${SITE_NAME}`, "都道府県の選挙区から選ばれた国会議員を一覧できます。世襲・地盤の表示と、出典付きの活動記録があります。", "/areas/");

export default function Page() {
  const rows = memberRows();
  return (
    <>
      <h1>都道府県から探す</h1>
      <ul className="tiles areas">
        {PREFECTURES.map((p) => (
          <li key={p}><Link href={`/areas/${prefectureCode(p)}/`} prefetch={false}><strong>{prefectureName(p)}</strong><small>{inPrefecture(rows, p).length}人</small></Link></li>
        ))}
      </ul>
      <p className="note">名簿の選挙区で分けています。参議院の合区の議員は両方の県に表示します。比例代表の議員は含みません(<Link href="/members/">全議員の一覧</Link>にあります)。</p>
    </>
  );
}
