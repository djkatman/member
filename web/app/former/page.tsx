import Link from "next/link";
import { former, resigned } from "../../lib/db.ts";
import { share, SITE_NAME } from "../../lib/site.ts";

export const metadata = share(`退任の記録 | ${SITE_NAME}`, "現職の名簿から消えた国会議員と、内閣の役職を退任した議員の記録です。理由は出典を確認できたものだけを載せます。", "/former/");

export default function Page() {
  const gone = former();
  const offices = resigned();
  return (
    <>
      <h1>退任の記録</h1>
      <section className="card">
        <h2>議員でなくなった人(公式の名簿から消えた人)</h2>
        {gone.length === 0 ? (
          <p>2026-12-08 に記録を始めてから、名簿から消えた議員はいません。</p>
        ) : (
          <table>
            <thead><tr><th>氏名</th><th>院</th><th>政党</th><th>選挙区</th><th>名簿で最後に確認した日</th><th>理由</th></tr></thead>
            <tbody>
              {gone.map((r) => (
                <tr key={r.key}>
                  <td>{r.name}</td><td>{r.house}</td><td>{r.party || "未登録"}</td><td>{r.district}</td><td>{r.lastSeen}</td>
                  <td>{r.reason ? <>{r.reason.reason}({r.reason.date}) <a href={r.reason.url}>出典</a></> : "未確認"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="note">確認した日は、辞職などの日ではありません。名簿から消えた理由(辞職、落選、死去など)は、出典を確認できたものだけを載せます。</p>
      </section>
      <section className="card">
        <h2>内閣の役職を退任した現職議員</h2>
        {offices.length === 0 ? (
          <p>いまの内閣の名簿に、退任の記載はありません。</p>
        ) : (
          <table>
            <thead><tr><th>氏名</th><th>役職</th><th>在任期間</th><th>出典</th></tr></thead>
            <tbody>
              {offices.map((o) => (
                <tr key={o.qid + o.title}>
                  <td><Link href={`/members/${o.qid}/`} prefetch={false}>{o.name}</Link></td>
                  <td>{o.title}</td><td>{o.period}</td><td><a href={o.url}>首相官邸</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="note">首相官邸の閣僚等名簿を加工して作成。官邸が名簿を更新するまで反映されません。いまの内閣より前の退任は含みません。</p>
      </section>
    </>
  );
}
