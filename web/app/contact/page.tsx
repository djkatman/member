import { share, SITE_NAME } from "../../lib/site.ts";

export const metadata = share(`お問い合わせ・誤りの報告 | ${SITE_NAME}`, "議員カルテへのお問い合わせと、誤りの報告のフォームです。", "/contact/");

export default function Page() {
  return (
    <>
      <h1>お問い合わせ・誤りの報告</h1>
      <form className="card form" method="post" action="/api/contact">
        <label>内容(必須)。誤りの報告は、議員名と根拠の出典を書いてください。
          <textarea name="body" rows={8} maxLength={4000} required />
        </label>
        <label>該当するページの URL(任意)<input name="page" type="url" maxLength={500} /></label>
        <label>返信先のメールアドレス(返信が必要な場合だけ)<input name="reply" type="email" maxLength={200} autoComplete="email" /></label>
        <label className="trap" aria-hidden="true">この欄は空のままにしてください<input name="website" tabIndex={-1} autoComplete="off" /></label>
        <p className="note">
          送った内容は公開しません。内容の確認と返信、サイトの修正にだけ使います。送信元の IP アドレスは保存しません。公人でない家族の個人情報は書かないでください。
        </p>
        <button type="submit" className="more">送信する</button>
      </form>
    </>
  );
}
