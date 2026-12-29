import Link from "next/link";
import { notFound } from "next/navigation";
import { activity, bills, corrected, elections, facts, funds, jiban, kaihaName, members, official, party, people, committeeAsOf, offices, positions, bulletins, links, photo, history, karteEntries, period, questions, recentMeetings, sessionRange, sessionRecords, relatives, votes, type Fact } from "../../../lib/db.ts";
import { karte, MIN_PEERS } from "../../../lib/karte.ts";
import { familyView, partyView, regionView } from "../../../lib/graph.ts";
import { breadcrumb, jsonLd, share, SITE_NAME, SITE_URL } from "../../../lib/site.ts";
import Graph from "./graph.tsx";

import { BASE_SESSION } from "../../../lib/sessions.ts";
import { rosterPrefectures } from "../../../lib/jiban.ts";
import { partySlug } from "../../../lib/party-slug.ts";
import { prefectureCode, prefectureName } from "../../../lib/summary.ts";
export const dynamicParams = false;
export const generateStaticParams = () => members().map((m) => ({ id: m.qid }));

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = members().find((x) => x.qid === id);
  if (!m) return {};
  // 検索結果に出る文章には、公式の名簿にある値だけを使う(未確認の値は入れない)。
  const description = `${m.name}(${m.kana})${m.house}議員(${m.district})の経歴、選挙の得票、政治資金、国会での発言・質問、政治家の親族と地盤を、出典付きでまとめています。`;
  return share(`${m.name}(${m.house}・${m.district})の経歴・選挙・政治資金・家系 | ${SITE_NAME}`, description, `/members/${m.qid}/`);
}

const yen = (value: number | null) => (value === null ? "読み取れず" : `${value.toLocaleString("ja-JP")}円`);

const Unverified = () => <span className="unverified">未確認</span>;

const COMMITTEE_LIST = "https://www.shugiin.go.jp/internet/itdb_iinkai.nsf/html/iinkai/list.htm";
const ROLE: Record<string, string> = { 長: "委員長・会長", 会長: "会長", 理: "理事", 理事: "理事", 幹: "幹事", 幹事: "幹事" };

// 公式の値を優先する。公式が年月までのときは、一致する Wikidata の日付を区別して添える。
function BirthDate({ value, url, fact }: { value: string | null; url: string; fact?: Fact }) {
  if (!value) return <FactValue fact={fact} />;
  const finer = fact && fact.value.length > value.length && fact.value.startsWith(value);
  return (
    <>
      {value} <a href={url}>公式</a>
      {finer && <> / {fact.value} <a href={fact.url}>Wikidata</a>(日は公式に記載なし){!fact.referenced && <Unverified />}</>}
      {fact && !finer && !value.startsWith(fact.value) && !fact.value.startsWith(value) && (
        <span className="note"> Wikidata は {fact.value}</span>
      )}
    </>
  );
}

function FactValue({ fact }: { fact?: Fact }) {
  if (!fact) return <>未登録</>;
  return (
    <>
      {fact.value} <a href={fact.url}>{corrected(fact.url) ? "訂正の根拠" : "Wikidata"}</a> {!fact.referenced && <Unverified />}
    </>
  );
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const everyone = members();
  const m = everyone.find((x) => x.qid === id);
  if (!m) notFound();
  const found = facts(m.id);
  const belongs = party(m.id);
  const all = people();
  const center = all.find((x) => x.qid === m.qid)!;
  const views = [familyView(center, all), partyView(center, all), regionView(center, all)];
  const profile = official(m.id);
  const held = positions(m.id);
  const cabinetPosts = offices(m.id);
  const committees = held.filter((x) => x.kind === "委員会");
  const posts = held.filter((x) => x.kind === "政府の役職");
  const birthFact = found.find((f) => f.field === "birth_date");
  const family = relatives(m.id);
  const speeches = activity(m.id);
  const meetings = recentMeetings(m.id);
  const { first, last } = period();
  const campaign = bulletins(m.id);
  const portrait = photo(m.id);
  const accounts = links(m.id);
  const everyEntry = karteEntries();
  // 委員会は多いので、いまは外れたものだけを出す(現在のものは上の欄にある)。
  const past = history(m.qid).filter((s) => s.field !== "委員会・役職" || !s.current);
  const card = karte(everyEntry.find((e) => e.id === m.id)!, everyEntry);
  const written = questions(m.id);
  const range = sessionRange();
  const records = sessionRecords(m.id);
  const allRange = `第${range.first}〜${range.latest}回国会`;
  const baseRange = `第${BASE_SESSION}〜${range.latest}回国会`;
  const proposed = bills(m.id);
  const ballots = votes(m.id);
  const money = funds(m.id);
  const results = elections(m.id);
  const ground = jiban(m);
  const ballotCount = (choice: string) => ballots.find((b) => b.choice === choice)?.n ?? 0;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd({
          "@type": "ProfilePage",
          url: `${SITE_URL}/members/${m.qid}/`,
          mainEntity: { "@type": "Person", name: m.name, alternateName: m.kana, jobTitle: `${m.house}議員`, sameAs: [`https://www.wikidata.org/wiki/${m.qid}`, ...(m.profileUrl ? [m.profileUrl] : [])] },
        }) }}
      />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: breadcrumb(["議員一覧", "/members/"], [m.name, `/members/${m.qid}/`]) }} />
      <Link href="/members/" className="back">← 一覧へ</Link>
      {belongs && <> <Link href={`/parties/${partySlug(belongs.name)}/`} className="back" prefetch={false}>{belongs.name}の議員</Link></>}
      {rosterPrefectures(m.district).map((p) => (
        <Link key={p} href={`/areas/${prefectureCode(p)}/`} className="back" prefetch={false}>{prefectureName(p)}の議員</Link>
      ))}
      <section className="card hero">
        <div className="profile-head">
          <figure className="portrait">
            {portrait ? (
              <>
                <img src={portrait.thumb} alt={`${m.name}の顔写真`} referrerPolicy="no-referrer" />
                <figcaption>
                  <a href={portrait.page}>写真</a>: {portrait.author} /{" "}
                  {portrait.licenseUrl ? <a href={portrait.licenseUrl}>{portrait.license}</a> : portrait.license}
                </figcaption>
              </>
            ) : (
              <span className="no-photo">写真なし</span>
            )}
          </figure>
          <div>
            <h1>{m.name}<small>{m.kana}</small></h1>
            {accounts.length > 0 && (
              <>
                <ul className="accounts">
                  {accounts.map((a) => <li key={a.url}><a href={a.url} rel="noreferrer noopener" target="_blank">{a.kind}</a></li>)}
                </ul>
                <p className="note">
                  リンクは <a href={`https://www.wikidata.org/wiki/${m.qid}`}>Wikidata</a> の登録です。本人の公式かは確認していません。<Unverified />
                </p>
              </>
            )}
          </div>
        </div>
        <dl>
          <dt>院</dt><dd>{m.house}</dd>
          <dt>政党</dt>
          <dd>
            {belongs ? (
              <>
                {belongs.name} <a href={belongs.url}>{corrected(belongs.url) ? "訂正の根拠" : "Wikipedia"}</a>
                {belongs.matches === 0 && <span className="note"> 会派と異なります</span>}
                {!belongs.footnote && belongs.matches !== 1 && <Unverified />}
              </>
            ) : "未登録"}
          </dd>
          {belongs?.organizations && <><dt>政治団体</dt><dd>{belongs.organizations}</dd></>}
          <dt>会派</dt><dd>{kaihaName(m.house, m.kaiha)}</dd>
          <dt>選挙区</dt><dd>{m.district}</dd>
          <dt>当選回数</dt>
          <dd>
            {profile?.terms ?? m.terms ?? "未登録"}{(profile?.terms ?? m.terms) ? "回" : ""}
            {profile?.otherTerms ? `(ほかに参議院${profile.otherTerms}回)` : ""}
            {profile?.electionYears && <small>当選年: {profile.electionYears}</small>}
          </dd>
          {m.termEnd && <><dt>任期満了</dt><dd>{m.termEnd}</dd></>}
          <dt>生年月日</dt><dd><BirthDate value={profile?.birthDate ?? null} url={profile?.url ?? ""} fact={birthFact} /></dd>
          <dt>出生地</dt>
          <dd>
            {profile?.birthplace ? (
              <>{profile.birthplace} <a href={profile.url}>公式</a></>
            ) : <FactValue fact={found.find((f) => f.field === "birthplace")} />}
          </dd>
          <dt>委員会</dt>
          <dd>
            {committees.length === 0 ? "記載なし" :
              committees.map((c) => <div key={c.name}>{c.name}{c.role && `(${ROLE[c.role] ?? c.role})`}</div>)}
            {m.house === "衆議院" && <div className="note"><a href={COMMITTEE_LIST}>衆議院の委員名簿</a>{committeeAsOf() && `(${committeeAsOf()}現在)`}</div>}
          </dd>
          {cabinetPosts.length > 0 && (
            <div className="pair">
              <dt>内閣の役職</dt>
              <dd>
                {cabinetPosts.map((o) => (
                  <div key={o.title + o.period}>{o.title}{o.period && <span className="note">(退任。{o.period})</span>}</div>
                ))}
                <div className="note">
                  <a href={cabinetPosts[0].url}>首相官邸の閣僚等名簿</a>{cabinetPosts[0].asOf && `(${cabinetPosts[0].asOf}現在)`}を加工して作成
                </div>
              </dd>
            </div>
          )}
          <dt>政府の役職歴</dt>
          <dd>
            {posts.length === 0 ? "公式プロフィールから抜き出せる記載なし" : posts.map((x) => <div key={x.name}>{x.name}</div>)}
          </dd>
          <dt>公約</dt>
          <dd className={campaign.length ? undefined : "empty"}>
            {campaign.length === 0
              ? "選挙公報の掲載ページを確認できていません(衆院の比例だけの当選者は、個人の公報がありません)"
              : campaign.map((c) => (
                  <div key={c.url}>
                    <a href={c.url} rel="noreferrer">{c.label}</a>
                    <span className="note">{c.direct ? "(PDF)" : "(掲載ページ)"}</span>
                    {!c.confirmed && <span className="unverified">未確認</span>}
                  </div>
                ))}
            {campaign.length > 0 && <div className="note">都道府県の選挙管理委員会が掲載する原文です。内容の抜き出しや評価はしていません。</div>}
          </dd>
          <div className="pair"><dt>公約達成状況</dt><dd className="empty">判定していません</dd></div>
        </dl>
        <p className="note">
          出典: <a href={m.sourceUrl}>{m.house}の議員一覧</a>{m.asOf && `(${m.asOf}現在)`}
          {m.profileUrl && <> / <a href={m.profileUrl}>公式プロフィール(経歴の全文)</a></>}
        </p>
      </section>

      <section className="card">
        <h2>所属などの記録</h2>
        {past.length === 0 ? (
          <p>まだ記録がありません。</p>
        ) : (
          <ul>
            {past.map((s) => (
              <li key={s.field + s.value + s.first}>
                {s.field}: {s.field === "会派" ? kaihaName(m.house, s.value) : s.value}
                <span className="note">({s.current ? `${s.first}から` : `${s.first}〜${s.last}`}確認)</span>
              </li>
            ))}
          </ul>
        )}
        <p className="note">
          日付は、このサイトが公式サイトなどで確認した日です。就任や異動の日ではありません。記録を始める前の経歴は含みません。
        </p>
      </section>

      <section className="card">
        <h2>活動の記録</h2>
        <p className="note">
          {baseRange}({first} 〜 {last})。点数や順位は付けません。比べる相手は、同じ院・同じ会派({kaihaName(m.house, m.kaiha)})で、
          政府答弁や議事運営の発言がない人です({MIN_PEERS}人未満のときは比べません)。
        </p>
        {card.reason && <p>{card.reason}</p>}
        <ul className="karte">
          {card.indicators.map((i) => (
            <li key={i.label}>
              <span className="karte-label">{i.label}</span>
              <strong>{i.value.toLocaleString("ja-JP")}<small>{i.unit}</small></strong>
              {i.peers && (
                <>
                  <span className="range" aria-hidden="true">
                    <span className="band" style={{ left: `${(i.peers.low / (i.peers.max || 1)) * 100}%`, width: `${((i.peers.high - i.peers.low) / (i.peers.max || 1)) * 100}%` }} />
                    <span className="median" style={{ left: `${(i.peers.median / (i.peers.max || 1)) * 100}%` }} />
                    <span className="dot" style={{ left: `${(i.value / (i.peers.max || 1)) * 100}%` }} />
                  </span>
                  <span className="note">
                    同じ立場の{i.peers.size}人: 中央値 {+i.peers.median.toFixed(1)}{i.unit}、中ほど半分は {+i.peers.low.toFixed(1)}〜{+i.peers.high.toFixed(1)}{i.unit}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="note">
          図の丸が本人、帯が中ほど半分の範囲、縦線が中央値です。記録は活動の一部で、内容の質、地元活動、党内の仕事は表せません。
          役職の有無は発言の種類からの推定です。期間の途中で就任した人は機会が少なくなります。
          {m.house === "参議院" ? "参議院の議員立法は筆頭の発議者だけです。投票しなかった理由は分かりません。" : "衆議院は議員ごとの賛否が公開されていないため、投票の指標はありません。"}
        </p>
      </section>

      <section className="card">
        <h2>選挙の得票</h2>
        {results.length === 0 ? (
          <p>{m.house === "衆議院" ? "比例代表のみの当選で、個人の得票はありません。" : "該当する結果がありません。"}</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr><th>選挙(原本)</th><th>区分</th><th>得票数</th><th>得票率</th><th>順位 / 候補者</th><th>当落</th></tr>
              </thead>
              <tbody>
                {results.map((e) => (
                  <tr key={e.election + e.kind}>
                    <td><a href={e.url} rel="noreferrer">{e.election}</a><small> {e.date.slice(0, 4)}年</small></td>
                    <td>{e.kind === "比例代表" ? e.kind : e.district}</td>
                    <td>{e.votes === null ? "特定枠(個人の得票なし)" : `${Math.floor(e.votes).toLocaleString("ja-JP")}票`}</td>
                    <td>{e.votes !== null && e.total ? `${((e.votes / e.total) * 100).toFixed(1)}%` : "—"}</td>
                    <td>{e.rank ? `${e.rank}位 / ${e.candidates}人(定数${e.seats})` : "—"}</td>
                    <td>{e.won ? "当選" : m.house === "衆議院" ? "小選挙区で落選(比例で当選)" : "落選(のちに繰上当選)"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>地盤の重なり</h2>
        {ground.length === 0 ? (
          <p>確認できた重なりはありません。ないことを示すものではありません。</p>
        ) : (
          <ul>
            {ground.map((g) => (
              <li key={g.kind + g.name}>
                {g.kind}の{g.name}さんも{g.prefectures.join("・")}の選挙区の国会議員でした。{!g.backed && <Unverified />}
              </li>
            ))}
          </ul>
        )}
        <p className="note">先代の親族と同じ都道府県の選挙区かどうかだけを見ています。区割りは時代で変わり、後継指名や後援会の引き継ぎは確認していません。</p>
      </section>

      <section className="card">
        <h2>関係図</h2>
        {/* 別の議員のページへ移ったとき、選択を親族に戻す */}
        <Graph key={m.qid} views={views} />
      </section>

      <section className="card">
        <h2>国会ごとの記録</h2>
        {records.length === 0 ? <p>{allRange}の記録はありません。</p> : (
          <div className="scroll">
            <table>
              <thead><tr><th>国会</th><th>質疑などで発言した会議数</th><th>質問主意書</th><th>議員立法</th>{m.house === "参議院" && <th>本会議で賛否を投じた件数</th>}</tr></thead>
              <tbody>
                {records.map((r) => (
                  <tr key={r.session}>
                    <td>第{r.session}回({r.kind})<span className="note"> {r.start.slice(0, 7)}</span></td>
                    <td>{r.asked}</td>
                    <td>{r.written}</td>
                    <td>{r.proposed}</td>
                    {m.house === "参議院" && <td>{r.ballots}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note">
          記録が見つからない国会は表に出していません。当時は議員でなかった場合や、院を移る前の記録は含まれないことがあります。
          会期の長さが違うため、件数を回どうしで単純には比べられません。
        </p>
      </section>

      <section className="card">
        <h2>国会での発言</h2>
        <p>{baseRange}({first} 〜 {last})の会議録を集計。</p>
        <table>
          <thead><tr><th>立場</th><th>発言した会議数</th><th>発言回数</th><th>文字数</th></tr></thead>
          <tbody>
            {["質疑・討論など", "政府答弁", "議事運営"].map((category) => {
              const a = speeches.find((x) => x.category === category);
              return (
                <tr key={category}>
                  <td>{category}</td>
                  <td>{a?.meetings ?? 0}</td>
                  <td>{a?.speeches ?? 0}</td>
                  <td>{(a?.chars ?? 0).toLocaleString("ja-JP")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="note">
          同じ立場の人との比較は、上の「活動の記録」にあります。質問の機会は会派や役職で大きく異なります。出欠と国会外の活動は含みません。
          記録がないことは、活動していないことを意味しません。
        </p>
        {meetings.length > 0 && (
          <>
            <h3>発言した会議(新しい順、10件まで)</h3>
            <ul>
              {meetings.map((x) => (
                <li key={x.url + x.category}>{x.date} <a href={x.url}>{x.house} {x.name}</a>({x.category})</li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <h2>質問主意書({allRange})</h2>
        {written.length === 0 ? <p>提出の記録はありません。</p> : (
          <>
            <p>{written.length}件</p>
            <ul>
              {written.map((q) => <li key={q.url}><a href={q.url}>第{q.session}回 {q.number}号 {q.title}</a></li>)}
            </ul>
          </>
        )}
      </section>

      <section className="card">
        <h2>議員立法({allRange})</h2>
        {proposed.length === 0 ? <p>提出者としての記録はありません。</p> : (
          <ul>
            {proposed.map((b) => (
              <li key={b.url}><a href={b.url}>第{b.session}回 {b.number}号 {b.title}</a>({b.lead ? "筆頭提出者" : "提出者"})</li>
            ))}
          </ul>
        )}
        {m.house === "参議院" && <p className="note">参議院は公式ページに筆頭の発議者しか載らないため、共同発議は含みません。</p>}
      </section>

      <section className="card">
        <h2>本会議の投票({baseRange})</h2>
        {m.house === "衆議院" ? (
          <p>衆議院は、議員ごとの賛否の記録を原則公開していません。</p>
        ) : (
          <>
            <p>賛成 {ballotCount("賛成")}件 / 反対 {ballotCount("反対")}件 / 投票なし {ballotCount("投票なし")}件</p>
            <p className="note">
              参議院の押しボタン投票のみ。「投票なし」の理由は分かりません(欠席、棄権、病気、公務など。議長は原則として採決に加わりません)。
            </p>
          </>
        )}
      </section>

      <section className="card">
        <h2>政治資金(令和7年分)</h2>
        <p className="note">
          総務大臣に届け出た関係政治団体の収支報告書だけです。都道府県の選挙管理委員会に届け出た団体は含みません。
          団体間で資金を移すことがあるため、合計は出しません。金額は画像を文字認識して読み取り、検算が合うものを表示しています。原本で確認してください。
        </p>
        {money === null ? (
          <p>未収集です。</p>
        ) : money.length === 0 ? (
          <p>該当する団体の報告書はありません。政治資金がないことを示すものではありません。</p>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr><th>団体(原本のPDF)</th><th>本年の収入</th><th>支出</th><th>個人の寄附</th><th>法人などの寄附</th><th>政治団体の寄附</th></tr>
              </thead>
              <tbody>
                {money.map((f) => (
                  <tr key={f.url}>
                    <td>
                      <a href={f.url} rel="noreferrer">{f.name}</a>
                      {f.members > 1 && <small> ほかの議員も関係する団体</small>}
                    </td>
                    <td>{yen(f.income)}</td><td>{yen(f.spending)}</td>
                    <td>{yen(f.individual)}</td><td>{yen(f.corporate)}</td><td>{yen(f.political)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="note">出典: 総務省「政治資金収支報告書」(令和8年11月27日公表)を加工して作成</p>
      </section>

      <section className="card">
        <h2>政治家の親族</h2>
        {family.length === 0 ? (
          <p>登録はありません。親族がいないことを示すものではありません。</p>
        ) : (
          <table>
            <thead><tr><th>続柄</th><th>氏名</th><th>肩書き</th><th>出典</th></tr></thead>
            <tbody>
              {family.map((r, i) => {
                const current = everyone.find((x) => x.qid === r.qid);
                return (
                  <tr key={i}>
                    <td>{r.kind}</td>
                    <td>{current ? <Link href={`/members/${current.qid}/`} prefetch={false}>{r.name}</Link> : r.name}</td>
                    <td>{r.note || "—"}</td>
                    <td>
                      {r.sources.map((s) => <a key={s.url} href={s.url}>{s.origin}</a>)}
                      {!r.backed && <Unverified />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
