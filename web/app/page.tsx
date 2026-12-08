import { kaihaName, members, party, jiban, relatives, photo } from "../lib/db.ts";
import { hereditary } from "../lib/hereditary.ts";
import List from "./list.tsx";

export default function Page() {
  const rows = members().map((m) => ({
    qid: m.qid, name: m.name, kana: m.kana, house: m.house, party: party(m.id)?.name ?? "", kaiha: kaihaName(m.house, m.kaiha), district: m.district,
    relatives: relatives(m.id).length,
    photo: photo(m.id)?.thumb ?? "",
    hereditary: hereditary(relatives(m.id)),
    ground: jiban(m).map((g) => `${g.kind}: ${g.name}(${g.prefectures.join("・")})`).join("、"),
  }));
  return <List rows={rows} />;
}
