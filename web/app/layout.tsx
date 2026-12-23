import type { Metadata } from "next";
import Link from "next/link";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "../lib/site.ts";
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
          <Link href="/">議員カルテ</Link>
          <span>試作版。未確認の情報を含みます。</span>
        </header>
        <main>{children}</main>
        <footer className="note">
          <p>
            親族(政治家)と所属政党の一部は<a href="https://ja.wikipedia.org/">日本語版 Wikipedia</a> の記載を抽出・加工したもので、
            この部分は <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.ja">CC BY-SA 4.0</a> で利用できます。出典の版は各議員のページのリンクから確認できます。
          </p>
          <p>
            誤りの報告は <a href="https://github.com/djkatman/member/issues/new?template=correction.yml">GitHub の Issues</a> へ(GitHub アカウントが必要で、内容は公開されます)。
          </p>
        </footer>
      </body>
    </html>
  );
}
