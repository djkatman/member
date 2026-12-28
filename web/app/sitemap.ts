import type { MetadataRoute } from "next";
import { freshness, members } from "../lib/db.ts";
import { partySlug } from "../lib/party-slug.ts";
import { memberRows } from "../lib/rows.ts";
import { PREFECTURES } from "../lib/jiban.ts";
import { prefectureCode } from "../lib/summary.ts";
import { SITE_URL } from "../lib/site.ts";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/members/", "/areas/", "/hereditary/", "/about/", "/contact/", "/former/", "/parties/", ...[...new Set(memberRows().flatMap((r) => (r.party ? [partySlug(r.party)] : [])))].map((slug) => `/parties/${slug}/`), ...PREFECTURES.map((p) => `/areas/${prefectureCode(p)}/`), ...members().map((m) => `/members/${m.qid}/`)];
  const lastModified = freshness().fetched;
  return pages.map((page) => ({ url: `${SITE_URL}${page}`, lastModified }));
}
