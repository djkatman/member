import type { MetadataRoute } from "next";
import { members } from "../lib/db.ts";
import { PREFECTURES } from "../lib/jiban.ts";
import { prefectureCode } from "../lib/summary.ts";
import { SITE_URL } from "../lib/site.ts";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["/", "/members/", "/areas/", "/hereditary/", "/about/", "/contact/", "/former/", ...PREFECTURES.map((p) => `/areas/${prefectureCode(p)}/`), ...members().map((m) => `/members/${m.qid}/`)];
  return pages.map((page) => ({ url: `${SITE_URL}${page}` }));
}
