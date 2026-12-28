import Link from "next/link";

export const metadata = { title: "送信しました", robots: { index: false } };

export default function Page() {
  return (
    <>
      <h1>送信しました</h1>
      <p>ご連絡ありがとうございます。内容を確認します。</p>
      <p><Link href="/">トップへ</Link></p>
    </>
  );
}
