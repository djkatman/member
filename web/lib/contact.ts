// 問い合わせフォームの入力の検査。
export const KINDS = ["誤りの報告", "お問い合わせ", "取材・掲載について", "その他"];
export type Message = { kind: string; name: string; body: string; reply: string; page: string };

// 広告の書き込みはリンクを並べることが多い。誤りの報告の出典は載せられる数にする。
const MAX_LINKS = 5;
const links = (s: string) => s.match(/https?:\/\/|www\./gi)?.length ?? 0;

export function message(input: Record<string, unknown>): Message {
  const value = (key: string) => (typeof input[key] === "string" ? (input[key] as string).trim() : "");
  const [kind, name, body, reply, page] = ["kind", "name", "body", "reply", "page"].map(value);
  if (kind && !KINDS.includes(kind)) throw new Error("種類を選び直してください");
  if (name.length > 100 || links(name)) throw new Error("氏名は100文字までで、URL は書けません");
  if (!body) throw new Error("内容を入力してください");
  if (body.length > 4000) throw new Error("内容は4000文字までです");
  if (links(body) > MAX_LINKS) throw new Error(`内容に書けるリンクは${MAX_LINKS}件までです`);
  if (reply && (reply.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reply))) throw new Error("メールアドレスの形式が違います");
  if (page.length > 500) throw new Error("ページの URL が長すぎます");
  return { kind: kind || "お問い合わせ", name, body, reply, page };
}
