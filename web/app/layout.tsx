import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "議員リレーション(試作)",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <header>
          <Link href="/">議員リレーション</Link>
          <span>試作・非公開。内容は未検証の情報を含みます。</span>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
