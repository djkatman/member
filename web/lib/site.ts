// 検索と共有に使う、サイトの正式な URL と名称。
export const SITE_URL = "https://giinkarte.com";
// 運営者と、GitHub アカウントがない人の連絡先。
export const OPERATOR = "議員カルテ製作委員会";
export const CONTACT = "djkatman@gmail.com";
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

// ページごとの openGraph は親の値を引き継がないため、共通の値ごと組み立てる。
export const share = (title: string, description: string, path: string) => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { title, description, url: path, siteName: SITE_NAME, locale: "ja_JP", type: "website" as const },
  twitter: { card: "summary" as const, title, description },
});

// <script> の中に置くので、< はエスケープする。
export const jsonLd = (data: object) => JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
