// 問い合わせフォームの入力の検査。
export type Message = { body: string; reply: string; page: string };

export function message(input: Record<string, unknown>): Message {
  const value = (key: string) => (typeof input[key] === "string" ? (input[key] as string).trim() : "");
  const [body, reply, page] = [value("body"), value("reply"), value("page")];
  if (!body) throw new Error("内容を入力してください");
  if (body.length > 4000) throw new Error("内容は4000文字までです");
  if (reply && (reply.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reply))) throw new Error("返信先のメールアドレスの形式が違います");
  if (page.length > 500) throw new Error("ページの URL が長すぎます");
  return { body, reply, page };
}
