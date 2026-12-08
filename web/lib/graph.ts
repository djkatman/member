// 議員を中心にした関係図のデータを作る。
export type Person = {
  qid: string; name: string; house?: string; district: string; birthplace: string | null; party: string | null;
  relatives: { name: string; kind: string; qid: string | null; backed: boolean }[];
};
export type Node = { id: string; label: string; type: "center" | "member" | "other" | "hub"; href: string | null };
export type Edge = { source: string; target: string; label: string; unverified: boolean };
export type View = { key: "family" | "party" | "region"; title: string; nodes: Node[]; edges: Edge[]; notes: string[] };

const PREFECTURES = ("北海道 青森 岩手 宮城 秋田 山形 福島 茨城 栃木 群馬 埼玉 千葉 東京 神奈川 新潟 富山 石川 福井 山梨 長野 岐阜 " +
  "静岡 愛知 三重 滋賀 京都 大阪 兵庫 奈良 和歌山 鳥取 島根 岡山 広島 山口 徳島 香川 愛媛 高知 福岡 佐賀 長崎 熊本 大分 宮崎 鹿児島 沖縄").split(" ");

// 「福岡8」「鳥取・島根」→ 都道府県名。比例代表は都道府県を持たない。
export function districtPrefectures(district: string): string[] {
  return district.replace(/\d+$/, "").split("・").filter((p) => PREFECTURES.includes(p));
}

export function birthPrefecture(birthplace: string | null): string | null {
  return PREFECTURES.find((p) => birthplace?.match(new RegExp(`^${p}(都|府|県|$)`)) || (p === "北海道" && birthplace?.startsWith(p))) ?? null;
}

const LIMIT = 60; // これより多い集まりは図に描かず、人数だけ示す
// 図の中に同じ名前の人が複数いる場合は、院を添えて区別する。
function distinct(nodes: Node[], members: Person[]): Node[] {
  const houses = new Map(members.map((p) => [p.qid, p.house]));
  const count = new Map<string, number>();
  for (const n of nodes) count.set(n.label, (count.get(n.label) ?? 0) + 1);
  return nodes.map((n) => (count.get(n.label)! > 1 && houses.get(n.id) ? { ...n, label: `${n.label}(${houses.get(n.id)![0]})` } : n));
}

const node = (p: Person, type: Node["type"] = "member"): Node => ({ id: p.qid, label: p.name, type, href: type === "center" ? null : `/members/${p.qid}/` });

export function familyView(center: Person, everyone: Person[]): View {
  const members = new Map(everyone.map((p) => [p.qid, p]));
  const nodes = new Map<string, Node>([[center.qid, node(center, "center")]]);
  const edges: Edge[] = [];
  const add = (from: Person, r: Person["relatives"][number], id: string) => {
    const member = members.get(id);
    if (!nodes.has(id)) nodes.set(id, member ? node(member) : { id, label: r.name, type: "other", href: null });
    if (!nodes.has(from.qid)) nodes.set(from.qid, node(from));
    // 同じ2人の間の線は1本にする(中心の議員から見た続柄を優先する)。
    if (!edges.some((e) => (e.source === from.qid && e.target === id) || (e.source === id && e.target === from.qid))) {
      edges.push({ source: from.qid, target: id, label: r.kind, unverified: !r.backed });
    }
  };
  center.relatives.forEach((r, i) => add(center, r, r.qid ?? `unlinked-${i}`));
  // 同じ人物を親族に持つ別の議員。取り違えを避けるため、ID が一致する場合だけつなぐ。
  const shared = new Set([center.qid, ...center.relatives.flatMap((r) => (r.qid ? [r.qid] : []))]);
  for (const other of everyone) {
    if (other.qid === center.qid) continue;
    for (const r of other.relatives) if (r.qid && shared.has(r.qid)) add(other, r, r.qid);
  }
  return {
    key: "family", title: "親族", nodes: distinct([...nodes.values()], everyone), edges,
    notes: edges.length
      ? ["矢印の先の人物が、矢印の元の議員から見た続柄です。点線は出典・脚注を確認できていない関係です。"]
      : ["政治家の親族の登録はありません。親族がいないことを示すものではありません。"],
  };
}

type Group = { id: string; title: string; members: Person[] };

function hubs(key: View["key"], title: string, center: Person, groups: Group[], notes: string[]): View {
  const nodes = new Map<string, Node>([[center.qid, node(center, "center")]]);
  const edges: Edge[] = [];
  for (const g of groups) {
    const others = g.members.filter((p) => p.qid !== center.qid);
    if (others.length > LIMIT) { notes.push(`${g.title}の現職はほかに${others.length}人います(多いため図には描いていません)。`); continue; }
    nodes.set(g.id, { id: g.id, label: `${g.title}\n(ほかに${others.length}人)`, type: "hub", href: null });
    for (const p of [center, ...others]) {
      if (!nodes.has(p.qid)) nodes.set(p.qid, node(p));
      edges.push({ source: p.qid, target: g.id, label: "", unverified: false });
    }
  }
  return { key, title, nodes: distinct([...nodes.values()], groups.flatMap((g) => g.members)), edges, notes };
}

export function regionView(center: Person, everyone: Person[]): View {
  const groups: Group[] = districtPrefectures(center.district).map((pref) => ({
    id: `district-${pref}`, title: `選挙区: ${pref}`,
    members: everyone.filter((p) => districtPrefectures(p.district).includes(pref)),
  }));
  const born = birthPrefecture(center.birthplace);
  if (born) groups.push({ id: `birth-${born}`, title: `出生地: ${born}`, members: everyone.filter((p) => birthPrefecture(p.birthplace) === born) });
  const notes = ["出生地は、公式プロフィールに都道府県の記載がある議員だけを比べています。"];
  if (!groups.length) notes.push("選挙区が比例代表で、出生地の記載もないため、図はありません。");
  return hubs("region", "地域", center, groups, notes);
}

export function partyView(center: Person, everyone: Person[]): View {
  if (!center.party || center.party === "無所属" || center.party === "その他の政治団体") {
    return hubs("party", "政党", center, [], [center.party ? "国政政党に所属していないため、図はありません。" : "政党が登録されていません。"]);
  }
  const same = everyone.filter((p) => p.party === center.party);
  if (same.length - 1 <= LIMIT) return hubs("party", "政党", center, [{ id: "party", title: center.party, members: same }], []);
  const mine = new Set([...districtPrefectures(center.district), birthPrefecture(center.birthplace)].filter(Boolean));
  const near = same.filter((p) => [...districtPrefectures(p.district), birthPrefecture(p.birthplace)].some((x) => x && mine.has(x)));
  const notes = [`${center.party}の現職は${same.length}人です。`];
  if (!mine.size) return hubs("party", "政党", center, [], [...notes, "人数が多く、地域でも絞れないため、図はありません。一覧の政党の絞り込みを使ってください。"]);
  notes.push(`選挙区か出生地の都道府県(${[...mine].join("・")})が重なる人だけを描いています。`);
  return hubs("party", "政党", center, [{ id: "party", title: `${center.party}・${[...mine].join("・")}`, members: near }], notes);
}
