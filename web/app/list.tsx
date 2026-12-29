"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Hereditary } from "../lib/hereditary.ts";

type Row = { qid: string; name: string; kana: string; house: string; party: string; kaiha: string; district: string; relatives: number; hereditary: Hereditary | null; ground: string; photo: string };
const compact = (s: string) => s.replace(/[\s　]/g, "");

export default function List({ rows, title = "国会議員一覧", children }: { rows: Row[]; title?: string; children?: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [house, setHouse] = useState("");
  const [kaiha, setKaiha] = useState("");
  const [party, setParty] = useState("");
  const [onlyRelatives, setOnlyRelatives] = useState(false);
  // 全員を最初から描くとページが重いので、区切って表示する。
  const [limit, setLimit] = useState(50);
  // トップページの検索欄から来たときの語(?q=)を入れる。
  useEffect(() => setQuery(new URLSearchParams(window.location.search).get("q") ?? ""), []);

  const options = [...new Set(rows.filter((r) => !house || r.house === house).map((r) => r.kaiha))].sort();
  const parties = [...new Set(rows.filter((r) => !house || r.house === house).map((r) => r.party).filter(Boolean))].sort();
  const q = compact(query);
  const shown = rows.filter(
    (r) =>
      (!q || [r.name, r.kana, r.district].some((v) => compact(v).includes(q))) &&
      (!house || r.house === house) &&
      (!kaiha || r.kaiha === kaiha) &&
      (!party || r.party === party) &&
      (!onlyRelatives || r.relatives > 0),
  );

  return (
    <>
      <h1>{title}</h1>
      {children}
      <div className="card filters">
        <input type="search" aria-label="検索" placeholder="氏名・かな・選挙区" value={query}
          onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="院" value={house} onChange={(e) => { setHouse(e.target.value); setKaiha(""); setParty(""); }}>
          <option value="">衆参すべて</option>
          <option>衆議院</option>
          <option>参議院</option>
        </select>
        <select aria-label="政党" value={party} onChange={(e) => setParty(e.target.value)}>
          <option value="">政党すべて</option>
          {parties.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select aria-label="会派" value={kaiha} onChange={(e) => setKaiha(e.target.value)}>
          <option value="">会派すべて</option>
          {options.map((k) => <option key={k}>{k}</option>)}
        </select>
        <label>
          <input type="checkbox" checked={onlyRelatives} onChange={(e) => setOnlyRelatives(e.target.checked)} />
          政治家の親族の登録あり
        </label>
      </div>
      <ul className="stats">
        <li><span>表示 / 全体</span><strong>{shown.length}</strong> / {rows.length}人</li>
        <li><span>世襲</span><strong>{shown.filter((r) => r.hereditary).length}</strong> 人</li>
        <li><span>同地盤</span><strong>{shown.filter((r) => r.ground).length}</strong> 人</li>
      </ul>
      <p className="note legend">
        <span className="badge">世襲</span> 父母か祖父母が国会議員だった人。義理の関係や伯父叔父は含みません。
        <span className="badge unbacked">世襲</span> 点線は出典・脚注を確認できていないもの。
        <span className="badge">同地盤</span> 先代の親族の国会議員と同じ都道府県の選挙区。
        登録漏れがあるため、バッジがないことは世襲でないことを示しません。
      </p>
      <div className="card list">
      <table>
        <thead><tr><th>氏名</th><th>院</th><th>政党</th><th>会派</th><th>選挙区</th><th>親族の登録</th></tr></thead>
        <tbody>
          {shown.slice(0, limit).map((r) => (
            <tr key={r.qid}>
              <td>
                {r.photo ? <img className="avatar" src={r.photo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="avatar" aria-hidden="true" />}
                <Link href={`/members/${r.qid}/`} prefetch={false}>{r.name}</Link>
                {r.hereditary && (
                  <span className={r.hereditary.backed ? "badge" : "badge unbacked"} title={r.hereditary.basis}>世襲</span>
                )}
                {r.ground && <span className="badge" title={r.ground}>同地盤</span>}
                <small>{r.kana}</small></td>
              <td>{r.house}</td>
              <td>{r.party || "未登録"}</td>
              <td>{r.kaiha}</td>
              <td>{r.district}</td>
              <td>{r.relatives ? `${r.relatives}人` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {shown.length > limit && (
        <button type="button" className="more" onClick={() => setLimit(limit + 50)}>さらに表示(残り {shown.length - limit}人)</button>
      )}
      <p className="note">「—」は登録がないという意味で、親族がいないことを示すものではありません。顔写真は Wikimedia Commons のもので、撮影者とライセンスは各議員のページにあります。</p>
    </>
  );
}
