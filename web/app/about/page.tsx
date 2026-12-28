import Link from "next/link";
import { freshness } from "../../lib/db.ts";
import { OPERATOR, share, SITE_NAME } from "../../lib/site.ts";

export const metadata = share(`このサイトについて | ${SITE_NAME}`, "議員カルテの考え方、指標の定義、出典、更新日、限界、誤りの報告方法を説明します。", "/about/");

const SOURCES = [
  ["https://www.shugiin.go.jp/", "衆議院", "名簿、プロフィール、質問主意書、議案"],
  ["https://www.sangiin.go.jp/", "参議院", "名簿、プロフィール、質問主意書、議案、投票"],
  ["https://www.kantei.go.jp/", "首相官邸", "閣僚等名簿を加工して、内閣の役職を作成"],
  ["https://kokkai.ndl.go.jp/", "国会会議録検索システム", "発言の集計"],
  ["https://www.wikidata.org/", "Wikidata", "生年月日、出生地、親族、公式サイト・SNS"],
  ["https://commons.wikimedia.org/", "Wikimedia Commons", "顔写真"],
  ["https://ja.wikipedia.org/", "日本語版 Wikipedia", "政党、親族(CC BY-SA)"],
  ["https://www.soumu.go.jp/senkyo/", "総務省", "選挙結果、政治資金収支報告書を加工して作成"],
];

export default function Page() {
  const { roster, fetched } = freshness();
  return (
    <>
      <h1>このサイトについて</h1>
      <section className="card">
        <p>国会議員の公開情報を集め、議員どうしの関係と活動の記録を調べられるサイトです。試作の段階で、未確認の情報を含みます。国や国会の公式サイトではありません。</p>
        <p>名簿の時点: {roster.join("、")} / 情報を取得した最後の日: {fetched}</p>
      </section>
      <section className="card">
        <h2>考え方</h2>
        <ul>
          <li>指標と計算方法を公開し、全議員・全政党に同じ基準を適用します。</li>
          <li>議員に点数や順位は付けません。</li>
          <li>世襲かどうかは事実として表示し、活動の評価には含めません。</li>
          <li>記録がないことを、活動していないことや該当しないことと同じに扱いません。</li>
          <li>出典を確認できない値には「未確認」を付けます。</li>
          <li>親族は政治家である人だけを扱い、姓や出身地の一致から推定しません。</li>
        </ul>
      </section>
      <section className="card">
        <h2>用語と指標</h2>
        <dl>
          <dt>世襲</dt><dd>父母か祖父母が国会議員だった。義理の関係、伯父叔父は含みません。</dd>
          <dt>同地盤</dt><dd>先代の親族(父母、祖父母、伯父叔父、義父など)の国会議員と、同じ都道府県の選挙区。後継指名や後援会の引き継ぎを確認したものではありません。</dd>
          <dt>会派</dt><dd>国会内の活動の単位。政党と同じではありません。</dd>
          <dt>活動の記録</dt><dd>発言した会議の数、質問主意書、議員立法、参議院の投票などを、同じ院・同じ会派で政府答弁や議事運営の発言がない議員の中央値と並べます。比べる相手が10人未満のときは比較しません。</dd>
        </dl>
      </section>
      <section className="card">
        <h2>出典</h2>
        <ul>{SOURCES.map(([url, name, use]) => <li key={url}><a href={url}>{name}</a>: {use}</li>)}</ul>
      </section>
      <section className="card">
        <h2>限界</h2>
        <ul>
          <li>親族の登録には、出典のないものや漏れがあります。</li>
          <li>政治資金は総務大臣に届け出た団体だけです。画像を文字認識しているため、誤読があり得ます。原本で確認してください。</li>
          <li>出欠、地元活動、党内の仕事は含みません。役職の有無は発言の種類からの推定です。</li>
          <li>顔写真の人物と、SNS が本人の公式かは確認していません。</li>
          <li>補欠選挙と繰上当選の結果は取り込んでいません。</li>
        </ul>
      </section>
      <section className="card">
        <h2>誤りの報告と運営</h2>
        <p>運営: {OPERATOR}<br />連絡先: <Link href="/contact/">お問い合わせフォーム</Link></p>
        <p>
          誤りは<a href="https://github.com/djkatman/member/issues/new?template=correction.yml">GitHub の Issues</a> へ、根拠の出典を添えて知らせてください(GitHub アカウントが必要で、内容は公開されます)。アカウントがない場合や、公開したくない場合は、お問い合わせフォームを使ってください。
          ソースコードと取り込みの記録は <a href="https://github.com/djkatman/member">GitHub</a> で公開しています。
        </p>
        <p className="note"><Link href="/members/">国会議員一覧へ</Link></p>
      </section>
    </>
  );
}
