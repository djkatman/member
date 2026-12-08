import { kaihaName, members, party, relatives } from "../lib/db.ts";
import List from "./list.tsx";

export default function Page() {
  const rows = members().map((m) => ({
    qid: m.qid, name: m.name, kana: m.kana, house: m.house, party: party(m.id)?.name ?? "", kaiha: kaihaName(m.house, m.kaiha), district: m.district,
    relatives: relatives(m.id).length,
  }));
  return <List rows={rows} />;
}
