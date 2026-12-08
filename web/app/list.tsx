"use client";
import Link from "next/link";
import { useState } from "react";

type Row = { qid: string; name: string; kana: string; house: string; party: string; kaiha: string; district: string; relatives: number };
const compact = (s: string) => s.replace(/[\s　]/g, "");

export default function List({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const [house, setHouse] = useState("");
  const [kaiha, setKaiha] = useState("");
  const [party, setParty] = useState("");
  const [onlyRelatives, setOnlyRelatives] = useState(false);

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
      <h1>国会議員一覧</h1>
      <div className="filters">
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
      <p>{shown.length}人 / {rows.length}人</p>
      <table>
        <thead><tr><th>氏名</th><th>院</th><th>政党</th><th>会派</th><th>選挙区</th><th>親族の登録</th></tr></thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.qid}>
              <td><Link href={`/members/${r.qid}/`} prefetch={false}>{r.name}</Link><small>{r.kana}</small></td>
              <td>{r.house}</td>
              <td>{r.party || "未登録"}</td>
              <td>{r.kaiha}</td>
              <td>{r.district}</td>
              <td>{r.relatives ? `${r.relatives}人` : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">「—」は登録がないという意味で、親族がいないことを示すものではありません。</p>
    </>
  );
}
