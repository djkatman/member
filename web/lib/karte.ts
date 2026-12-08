// 議員カルテ: 指標ごとに、本人の値と同じ立場の人の分布を並べる。点数、順位、良し悪しの判定は付けない。
// 同じ立場 = 同じ院・同じ会派で、役職の発言(政府答弁、議事運営)がない人。
import { quantile } from "./stats.ts";

export const MIN_PEERS = 10;

export type Entry = {
  id: number; house: string; kaiha: string;
  officer: boolean; // 期間中に政府答弁か議事運営の発言がある
  questions: number; // 質疑・討論などで発言した会議数
  written: number; // 質問主意書
  bills: number; // 議員立法の提出者
  voted: number | null; // 本会議の投票で、賛否を投じた割合(%)。衆議院は記録がない
};

export const INDICATORS = [
  { key: "questions", label: "質疑・討論などで発言した会議数", unit: "回" },
  { key: "written", label: "質問主意書", unit: "件" },
  { key: "bills", label: "議員立法の提出者", unit: "件" },
  { key: "voted", label: "本会議で賛否を投じた割合", unit: "%" },
] as const;

export type Indicator = {
  label: string; unit: string; value: number;
  peers: { size: number; low: number; median: number; high: number; max: number } | null;
};

export function karte(me: Entry, everyone: Entry[]): { reason: string | null; indicators: Indicator[] } {
  const peers = everyone.filter((e) => e.house === me.house && e.kaiha === me.kaiha && !e.officer);
  const reason = me.officer
    ? "期間中に政府答弁か議事運営の発言があり、質問の機会が違うため、比較の対象外です。"
    : peers.length < MIN_PEERS ? `同じ立場の人が${peers.length}人と少ないため、比較しません。` : null;
  const indicators = INDICATORS.flatMap(({ key, label, unit }) => {
    const value = me[key];
    if (value === null) return [];
    const values = peers.map((p) => p[key]).filter((v): v is number => v !== null);
    const spread = reason ? null : {
      size: values.length, low: quantile(values, 0.25), median: quantile(values, 0.5), high: quantile(values, 0.75),
      max: Math.max(value, ...values),
    };
    return [{ label, unit, value, peers: spread }];
  });
  return { reason, indicators };
}
