import type { MetadataRoute } from "next";
import { members } from "../lib/db.ts";
import { SITE_URL } from "../lib/site.ts";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/` }, ...members().map((m) => ({ url: `${SITE_URL}/members/${m.qid}/` }))];
}
