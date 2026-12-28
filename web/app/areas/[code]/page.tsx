import Link from "next/link";
import { notFound } from "next/navigation";
import { PREFECTURES } from "../../../lib/jiban.ts";
import { memberRows } from "../../../lib/rows.ts";
import { breadcrumb, share, SITE_NAME } from "../../../lib/site.ts";
import { inPrefecture, prefectureByCode, prefectureCode, prefectureName } from "../../../lib/summary.ts";
import List from "../../list.tsx";

export const dynamicParams = false;
export const generateStaticParams = () => PREFECTURES.map((p) => ({ code: prefectureCode(p) }));

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const p = prefectureByCode(code);
  if (!p) return {};
  const name = prefectureName(p);
  return share(`${name}の国会議員 | ${SITE_NAME}`, `${name}の選挙区から選ばれた衆議院・参議院の議員を、世襲・地盤の表示と出典付きの活動記録でまとめています。`, `/areas/${code}/`);
}

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const p = prefectureByCode(code);
  if (!p) notFound();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumb(["都道府県", "/areas/"], [prefectureName(p), `/areas/${code}/`]) }} />
      <Link href="/areas/" className="back">← 都道府県の一覧へ</Link>
      <List rows={inPrefecture(memberRows(), p)} title={`${prefectureName(p)}の国会議員`}>
        <p className="note">名簿の選挙区が{prefectureName(p)}の議員です。比例代表の議員は含みません。</p>
      </List>
    </>
  );
}
