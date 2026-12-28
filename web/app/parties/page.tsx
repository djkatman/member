import Link from "next/link";
import { memberRows } from "../../lib/rows.ts";
import { partySlug } from "../../lib/party-slug.ts";
import { share, SITE_NAME } from "../../lib/site.ts";

export const metadata = share(`政党から国会議員を探す | ${SITE_NAME}`, "自由民主党、日本維新の会、国民民主党など、政党ごとの衆議院・参議院の議員を一覧できます。", "/parties/");

export default function Page() {
  const parties = [...Map.groupBy(memberRows().filter((r) => r.party), (r) => r.party)].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], "ja"));
  return (
    <>
      <h1>政党から探す</h1>
      <ul className="tiles areas">
        {parties.map(([name, rows]) => (
          <li key={name}><Link href={`/parties/${partySlug(name)}/`} prefetch={false}><strong>{name}</strong><small>{rows.length}人</small></Link></li>
        ))}
      </ul>
      <p className="note">所属政党は日本語版 Wikipedia の記載をもとにしています。国会内の会派とは異なる場合があります。人数の多い順に並べています。</p>
    </>
  );
}
