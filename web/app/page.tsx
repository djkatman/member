import Link from "next/link";
import { memberRows } from "../lib/rows.ts";
import { jsonLd, share, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "../lib/site.ts";
import List from "./list.tsx";

export const metadata = share(`国会議員一覧 | ${SITE_NAME}`, SITE_DESCRIPTION, "/");

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ "@type": "WebSite", name: SITE_NAME, url: `${SITE_URL}/`, inLanguage: "ja" }) }} />
      <List rows={memberRows()}>
        <p>
          国会での活動に加えて、政治家の家系と地盤まで、出典をたどって確かめられます。
          <Link href="/hereditary/">世襲・同地盤の集計</Link> / <Link href="/areas/">地元の議員を探す</Link>
        </p>
      </List>
    </>
  );
}
