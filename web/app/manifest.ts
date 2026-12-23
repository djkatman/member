import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION, SITE_NAME } from "../lib/site.ts";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: "議員カルテ",
    description: SITE_DESCRIPTION,
    lang: "ja",
    start_url: "/",
    display: "browser",
    background_color: "#ffffff",
    theme_color: "#101828",
    icons: [192, 512].map((n) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png" })),
  };
}
