import Link from "next/link";
import { notFound } from "next/navigation";
import { memberRows } from "../../../lib/rows.ts";
import { partySlug } from "../../../lib/party-slug.ts";
import { breadcrumb, share, SITE_NAME } from "../../../lib/site.ts";
import { count, percent } from "../../../lib/summary.ts";
import List from "../../list.tsx";

const find = (slug: string) => {
  const rows = memberRows().filter((r) => r.party && partySlug(r.party) === slug);
  return rows.length ? { name: rows[0].party, rows } : null;
};

export const dynamicParams = false;
export const generateStaticParams = () => [...new Set(memberRows().flatMap((r) => (r.party ? [partySlug(r.party)] : [])))].map((slug) => ({ slug }));

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const party = find(slug);
  if (!party) return {};
  return share(`${party.name}の国会議員一覧(${party.rows.length}人) | ${SITE_NAME}`, `${party.name}の衆議院・参議院の議員${party.rows.length}人を、選挙区、世襲・地盤の表示と出典付きの活動記録でまとめています。`, `/parties/${slug}/`);
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const party = find(slug);
  if (!party) notFound();
  const total = count(party.name, party.rows);
  const house = (h: string) => party.rows.filter((r) => r.house === h).length;
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumb(["政党", "/parties/"], [party.name, `/parties/${slug}/`]) }} />
      <Link href="/parties/" className="back">← 政党の一覧へ</Link>
      <List rows={party.rows} title={`${party.name}の国会議員`}>
        <p>
          衆議院{house("衆議院")}人、参議院{house("参議院")}人。世襲は{total.hereditary}人({percent(total.hereditary, total.total)})、同地盤は{total.ground}人です。
        </p>
        <p className="note">所属政党は日本語版 Wikipedia の記載をもとにしています。親族の登録には漏れがあります。</p>
      </List>
    </>
  );
}
