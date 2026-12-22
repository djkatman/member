// 訂正の形式。管理画面の Worker と scripts/apply-corrections.ts で同じ検査を使う。
export const ACTIONS: Record<string, readonly string[]> = {
  birth_date: ["set"],
  birthplace: ["set"],
  party: ["set"],
  relative: ["add", "hide"],
  link: ["add", "hide"],
  photo: ["hide"],
};
export const LINK_KINDS = ["公式サイト", "X", "Instagram", "Facebook", "YouTube"];

export type Correction = {
  qid: string; field: string; action: string;
  value: string; // 値。親族は氏名、リンクは URL
  kind: string; // 親族の続柄、リンクの種類
  diet: number; // 親族が国会議員経験者なら 1
  url: string; // 根拠の URL
  note: string; // 管理用のメモ(公開しない)
};

const isWeb = (s: string) => {
  try {
    return ["http:", "https:"].includes(new URL(s).protocol);
  } catch {
    return false;
  }
};

export function validate(input: unknown): Correction {
  const x = (input ?? {}) as Record<string, unknown>;
  const text = (key: string, max = 300) => {
    const v = x[key] ?? "";
    if (typeof v !== "string" || v.length > max) throw new Error(`${key} の形式が正しくありません`);
    return v.trim();
  };
  const c: Correction = {
    qid: text("qid"), field: text("field"), action: text("action"), value: text("value"), kind: text("kind"),
    diet: x.diet ? 1 : 0, url: text("url", 1000), note: text("note", 1000),
  };
  if (!/^Q\d+$/.test(c.qid)) throw new Error("議員を選んでください");
  if (!Object.hasOwn(ACTIONS, c.field) || !ACTIONS[c.field].includes(c.action)) throw new Error("項目と操作の組み合わせが正しくありません");
  if (!isWeb(c.url)) throw new Error("根拠の URL(http または https)が必要です");
  if (c.field !== "photo" && !c.value) throw new Error("値が必要です");
  if (c.field === "birth_date" && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(c.value)) throw new Error("生年月日は 1970、1970-01、1970-01-31 の形で入力してください");
  if (c.field === "relative" && !c.kind) throw new Error("続柄が必要です");
  if (c.field === "link") {
    if (!isWeb(c.value)) throw new Error("リンクは http または https の URL にしてください");
    if (c.action === "add" && !LINK_KINDS.includes(c.kind)) throw new Error("リンクの種類を選んでください");
  }
  return c;
}
