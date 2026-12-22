// 管理画面に出す現在の値を admin/public/members.json に書き出す(public-data/ を読む)。
import { writeFileSync } from "node:fs";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
process.env.DATA_DIR ??= path.join(root, "public-data");
process.chdir(path.join(root, "web"));
const { facts, links, members, official, party, photo, relatives } = await import("../web/lib/db.ts");

const list = members().map((m) => {
  const profile = official(m.id);
  const fact = (field: "birth_date" | "birthplace", own: string | null | undefined) => own ?? facts(m.id).find((f) => f.field === field)?.value;
  const values = [
    { field: "birth_date", value: fact("birth_date", profile?.birthDate) },
    { field: "birthplace", value: fact("birthplace", profile?.birthplace) },
    { field: "party", value: party(m.id)?.name },
    ...relatives(m.id).map((r) => ({ field: "relative", kind: r.kind, value: r.name, diet: r.diet })),
    ...links(m.id).map((l) => ({ field: "link", kind: l.kind, value: l.url })),
    ...(photo(m.id) ? [{ field: "photo", value: "登録あり" }] : []),
  ];
  return { qid: m.qid, name: m.name, kana: m.kana, house: m.house, district: m.district, values };
});
writeFileSync(path.join(root, "admin/public/members.json"), JSON.stringify(list));
console.log(`${list.length}人`);
