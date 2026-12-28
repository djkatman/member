import type { Metadata } from "next";
import Link from "next/link";
import { gaScript, OPERATOR, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "../lib/site.ts";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <header>
          <Link href="/" className="brand">議員カルテ</Link>
          <span>試作版。未確認の情報を含みます。</span>
          <nav>
            <Link href="/members/">議員一覧</Link>
            <Link href="/areas/">都道府県</Link>
            <Link href="/hereditary/">世襲の集計</Link>
            <Link href="/former/">退任</Link>
            <Link href="/about/">このサイトについて</Link>
          </nav>
        </header>
        <main>{children}</main>
        <footer className="note">
          <p>
            親族(政治家)と所属政党の一部は<a href="https://ja.wikipedia.org/">日本語版 Wikipedia</a> の記載を抽出・加工したもので、
            この部分は <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ja">CC BY-SA 4.0</a> で利用できます。出典の版は各議員のページのリンクから確認できます。
          </p>
          <p>運営: {OPERATOR}</p>
          <p>
            誤りの報告は <a href="https://github.com/djkatman/member/issues/new?template=correction.yml">GitHub の Issues</a> へ(GitHub アカウントが必要で、内容は公開されます)か、<Link href="/contact/">お問い合わせフォーム</Link>へお願いします。
          </p>
          <p>
            このサイトは利用状況の把握のため Google アナリティクスを使っています。閲覧したページや端末の情報が Cookie などを使って Google に送られます(
            <a href="https://policies.google.com/technologies/partner-sites?hl=ja">Google によるデータの使用</a>、
            <a href="https://tools.google.com/dlpage/gaoptout?hl=ja">無効にする方法</a>)。
          </p>
        </footer>
        <script dangerouslySetInnerHTML={{ __html: gaScript }} />
      </body>
    </html>
  );
}
