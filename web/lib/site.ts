// 検索と共有に使う、サイトの正式な URL と名称。
export const SITE_URL = "https://giinkarte.com";
// 運営者。連絡はお問い合わせフォーム(/contact/)で受ける。
export const OPERATOR = "議員カルテ製作委員会";
// Google アナリティクスの測定 ID。手元の確認では送らないよう、正式なドメインだけで読み込む。
export const GA_ID = "G-3ZCN9KEB10";
export const gaScript = `if (location.hostname === "${new URL(SITE_URL).hostname}") {
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=${GA_ID}";
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  gtag("js", new Date());
  gtag("config", "${GA_ID}");
}`;
export const SITE_NAME = "議員カルテ(試作)";
export const SITE_DESCRIPTION = "国会議員の経歴、政治家の親族、所属政党、国会での活動記録を、出典付きでまとめた試作サイトです。未確認の情報を含みます。";

// パンくず。[名前, パス] をトップから順に渡す。
export const breadcrumb = (...items: [name: string, path: string][]) =>
  jsonLd({ "@type": "BreadcrumbList", itemListElement: [["議員カルテ", "/"], ...items].map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE_URL}${path}` })) });

// ページごとの openGraph は親の値を引き継がないため、共通の値ごと組み立てる。
export const share = (title: string, description: string, path: string) => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { title, description, url: path, siteName: SITE_NAME, locale: "ja_JP", type: "website" as const, images: [{ url: "/og.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image" as const, title, description, images: ["/og.png"] },
});

// <script> の中に置くので、< はエスケープする。
export const jsonLd = (data: object) => JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");

// Cloudflare Turnstile のサイトキー(公開してよい値)。空なら使わない。設定の手順は docs/admin.md。
export const TURNSTILE_SITE_KEY = "";
