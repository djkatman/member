// 静的ファイルの配信に加えて、問い合わせフォームの送信だけを受け付ける。内容は D1 に保存し、管理画面で読む。
import { message } from "./lib/contact.ts";

type Env = {
  DB: any;
  ASSETS: { fetch(request: Request): Promise<Response> };
  CONTACT_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }; // wrangler.jsonc の ratelimits
  TURNSTILE_SECRET?: string; // 設定すると Cloudflare Turnstile の確認を必須にする(docs/admin.md)
};

async function human(secret: string, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || !token) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", body: new URLSearchParams({ secret, response: token }),
  });
  return ((await res.json()) as { success: boolean }).success;
}

// 自動の大量送信で埋まらないように、送信元ごとの回数と、全体の1時間の受付件数を制限する。
// 送信元の IP アドレスは回数の制限にだけ使い、保存しない。
const HOURLY_LIMIT = 30;

const page = (status: number, text: string) =>
  new Response(
    `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>送信できませんでした</title><body style="font-family:system-ui;max-width:36rem;margin:3rem auto;padding:0 1rem"><h1>送信できませんでした</h1><p>${text}</p><p>ブラウザの「戻る」で入力内容に戻れます。</p>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/api/contact") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return page(405, "フォームから送信してください。");
    if (request.headers.get("origin") !== url.origin) return page(403, "このサイトのフォームから送信してください。");
    const sender = request.headers.get("cf-connecting-ip") ?? "unknown";
    if (env.CONTACT_LIMIT && !(await env.CONTACT_LIMIT.limit({ key: sender })).success) return page(429, "続けて送られています。1分ほどおいて送ってください。");
    const form = Object.fromEntries(await request.formData());
    const done = Response.redirect(`${url.origin}/contact/thanks/`, 303);
    if (form.website) return done; // 人には見えない欄。埋まっていれば自動送信とみなして捨てる
    let input;
    try {
      input = message(form);
    } catch (error) {
      return page(400, (error as Error).message); // 決まった文章だけで、入力は含まない
    }
    if (env.TURNSTILE_SECRET && !(await human(env.TURNSTILE_SECRET, form["cf-turnstile-response"]))) {
      return page(403, "自動送信でないことを確認できませんでした。ページを読み込み直してください。");
    }
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS message (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, reply TEXT NOT NULL, page TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
    ).run();
    // 氏名と種類は後から足した列。ない表には追加する。
    const { results: columns } = await env.DB.prepare("PRAGMA table_info(message)").all();
    for (const column of ["kind", "name"]) {
      if (!columns.some((c: { name: string }) => c.name === column)) {
        await env.DB.prepare(`ALTER TABLE message ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`).run();
      }
    }
    // 同じ内容の繰り返しは保存しない(二重送信と、同じ文面の連投)。
    if (await env.DB.prepare("SELECT 1 FROM message WHERE body = ? AND created_at > datetime('now', '-1 day')").bind(input.body).first()) return done;
    const recent = await env.DB.prepare("SELECT count(*) n FROM message WHERE created_at > datetime('now', '-1 hour')").first();
    if (recent.n >= HOURLY_LIMIT) return page(429, "受付が混み合っています。時間をおいて送ってください。");
    await env.DB.prepare("INSERT INTO message (kind, name, body, reply, page) VALUES (?, ?, ?, ?, ?)").bind(input.kind, input.name, input.body, input.reply, input.page).run();
    return done;
  },
};
