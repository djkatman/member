// 管理画面の API。全体を Cloudflare Access の内側に置き、ここでもトークンを検証する。
import { type Correction, validate } from "./correction.ts";

type Env = {
  DB: any; // D1
  ASSETS: { fetch(request: Request): Promise<Response> };
  TEAM_DOMAIN?: string; // 例: example.cloudflareaccess.com
  POLICY_AUD?: string;
  DEV_USER?: string; // 手元の開発用(.dev.vars)。localhost でだけ有効
};

const decode = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (ch) => ch.charCodeAt(0));
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

// ログインした人のメールアドレス。確認できなければ null(設定がなければ全員を拒否する)。
async function user(request: Request, env: Env): Promise<string | null> {
  if (env.DEV_USER && ["localhost", "127.0.0.1"].includes(new URL(request.url).hostname)) return env.DEV_USER;
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || !env.TEAM_DOMAIN || !env.POLICY_AUD) return null;
  try {
    const [head, body, signature] = token.split(".");
    const { kid, alg } = JSON.parse(new TextDecoder().decode(decode(head)));
    const claims = JSON.parse(new TextDecoder().decode(decode(body)));
    if (alg !== "RS256") return null;
    const { keys } = (await (await fetch(`https://${env.TEAM_DOMAIN}/cdn-cgi/access/certs`)).json()) as { keys: any[] };
    const jwk = keys.find((k) => k.kid === kid);
    if (!jwk) return null;
    const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", jwk, algorithm, false, ["verify"]);
    const ok = await crypto.subtle.verify(algorithm, key, decode(signature), new TextEncoder().encode(`${head}.${body}`));
    const now = Date.now() / 1000;
    if (!ok || !(claims.exp > now) || claims.iss !== `https://${env.TEAM_DOMAIN}` || ![claims.aud].flat().includes(env.POLICY_AUD)) return null;
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}

const insert = (env: Env, c: Correction, by: string) =>
  env.DB.prepare("INSERT INTO correction (qid, field, action, value, kind, diet, url, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(c.qid, c.field, c.action, c.value, c.kind, c.diet, c.url, c.note, by);
const revoke = (env: Env, id: number, by: string) =>
  env.DB.prepare("UPDATE correction SET revoked_at = datetime('now'), revoked_by = ? WHERE id = ? AND revoked_at IS NULL").bind(by, id);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const who = await user(request, env);
    if (!who) return new Response("ログインが必要です", { status: 403 });
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    // 別のサイトからの書き込みを拒否する
    if (request.method !== "GET" && request.headers.get("origin") !== url.origin) return json({ error: "不正な送信元です" }, 403);

    // 公開サイトのフォームから届いた問い合わせ。表は最初の受信のときに作られる。
    if (request.method === "GET" && url.pathname === "/api/messages") {
      try {
        const { results } = await env.DB.prepare("SELECT * FROM message ORDER BY id DESC LIMIT 200").all();
        return json(results);
      } catch {
        return json([]);
      }
    }

    const found = url.pathname.match(/^\/api\/corrections(?:\/(\d+))?$/);
    if (!found) return json({ error: "ありません" }, 404);
    const id = found[1] ? Number(found[1]) : null;
    try {
      if (request.method === "GET" && id === null) {
        const { results } = await env.DB.prepare("SELECT * FROM correction ORDER BY id DESC").all();
        return json(results);
      }
      if (request.method === "POST" && id === null) {
        await insert(env, validate(await request.json()), who).run();
        return json({ ok: true }, 201);
      }
      if (request.method === "PUT" && id !== null) {
        const c = validate(await request.json());
        const current = await env.DB.prepare("SELECT id FROM correction WHERE id = ? AND revoked_at IS NULL").bind(id).first();
        if (!current) return json({ error: "取り消し済みか、存在しません" }, 409);
        await env.DB.batch([revoke(env, id, who), insert(env, c, who)]); // 旧い行は記録として残す
        return json({ ok: true });
      }
      if (request.method === "DELETE" && id !== null) {
        await revoke(env, id, who).run();
        return json({ ok: true });
      }
      return json({ error: "使えない操作です" }, 405);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "失敗しました" }, 400);
    }
  },
};
