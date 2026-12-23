import { kaihaName, members, party, jiban, relatives, photo } from "../lib/db.ts";
import { hereditary } from "../lib/hereditary.ts";
import { jsonLd, share, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "../lib/site.ts";
import List from "./list.tsx";

export const metadata = share(`国会議員一覧 | ${SITE_NAME}`, SITE_DESCRIPTION, "/");

export default function Page() {
  const rows = members().map((m) => ({
    qid: m.qid, name: m.name, kana: m.kana, house: m.house, party: party(m.id)?.name ?? "", kaiha: kaihaName(m.house, m.kaiha), district: m.district,
    relatives: relatives(m.id).length,
    photo: photo(m.id)?.thumb ?? "",
    hereditary: hereditary(relatives(m.id)),
    ground: jiban(m).map((g) => `${g.kind}: ${g.name}(${g.prefectures.join("・")})`).join("、"),
  }));
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ "@type": "WebSite", name: SITE_NAME, url: `${SITE_URL}/`, inLanguage: "ja" }) }} />
      <List rows={rows} />
    </>
  );
}
