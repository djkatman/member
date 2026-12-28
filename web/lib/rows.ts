// 一覧と集計で使う、議員1人分の行。
import { jiban, kaihaName, members, party, photo, relatives } from "./db.ts";
import { hereditary } from "./hereditary.ts";

export const memberRows = () =>
  members().map((m) => ({
    qid: m.qid, name: m.name, kana: m.kana, house: m.house, party: party(m.id)?.name ?? "", kaiha: kaihaName(m.house, m.kaiha), district: m.district,
    relatives: relatives(m.id).length,
    photo: photo(m.id)?.thumb.split("?utm_")[0] ?? "", // 計測用の引数は一覧に不要
    hereditary: hereditary(relatives(m.id)),
    ground: jiban(m).map((g) => `${g.kind}: ${g.name}(${g.prefectures.join("・")})`).join("、"),
  }));
