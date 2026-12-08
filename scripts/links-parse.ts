// 写真の利用条件と、公式サイト・SNS の URL の組み立て。
export const KINDS = [
  { prop: "P856", kind: "公式サイト", url: (v: string) => v },
  { prop: "P2002", kind: "X", url: (v: string) => `https://x.com/${encodeURIComponent(v)}` },
  { prop: "P2003", kind: "Instagram", url: (v: string) => `https://www.instagram.com/${encodeURIComponent(v)}/` },
  { prop: "P2013", kind: "Facebook", url: (v: string) => `https://www.facebook.com/${encodeURIComponent(v)}` },
  { prop: "P2397", kind: "YouTube", url: (v: string) => `https://www.youtube.com/channel/${encodeURIComponent(v)}` },
] as const;

export const safeUrl = (url: string) => /^https?:\/\/[^\s"'<>]+$/.test(url);

// 再利用できると明示されたライセンスだけを使う。非営利限定・改変禁止は使わない。
export const isFree = (license: string) =>
  !/\b(NC|ND)\b/i.test(license) && /^(CC0|CC[ -]BY|Public domain|PDM|GFDL|GJSTU|Attribution|政府標準利用規約)/i.test(license.trim());

export const plain = (html: string) =>
  html.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim().slice(0, 120);
