// 政党ページの URL。名前を変えるとページの URL が変わるので、一度決めたものは変えない。
import { createHash } from "node:crypto";

const SLUGS: Record<string, string> = {
  自由民主党: "ldp", 日本維新の会: "ishin", 国民民主党: "dpfp", 公明党: "komei", 立憲民主党: "cdp", 参政党: "sanseito",
  日本共産党: "jcp", チームみらい: "mirai", 社会民主党: "sdp", 日本保守党: "cpj", 中道改革連合: "chudo", 無所属: "independent",
};

// 表にない政党は、名前から作る。新しい政党が増えてもページが作れる。
export const partySlug = (name: string) => SLUGS[name] ?? `p-${createHash("sha1").update(name).digest("hex").slice(0, 8)}`;
