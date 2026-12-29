# 管理画面

議員の情報を、ブラウザから追加・修正・非表示にする。元のデータは書き換えず、訂正として Cloudflare D1 に保存し、公開サイトのビルド時に反映する。

| 項目 | できること |
|---|---|
| 生年月日、出生地、政党 | 直す |
| 親族、公式サイト・SNS | 追加する、非表示にする |
| 顔写真 | 非表示にする |

- 根拠の URL は必須で、公開サイトに表示することがある。メモとログインした人のメールアドレスは公開しない。
- 訂正は消さずに「取り消し」にする(変更の記録が残る)。
- 親族の続柄を直すときは、非表示にしてから追加する。

## 初回の設定

```sh
node scripts/admin-data.ts                  # 画面に出す現在の値を作る
cd admin
npx wrangler d1 create giin-karte           # 表示された database_id を wrangler.jsonc に書く
npx wrangler d1 execute giin-karte --remote --file schema.sql
npx wrangler deploy                         # この時点では誰もログインできない
```

管理画面の URL は https://admin.giinkarte.com 。

次に Cloudflare の管理画面で設定する。

1. Workers & Pages → `giin-karte-admin` → Settings → Domains & Routes → workers.dev の「Enable Cloudflare Access」を有効にする。
2. Access のポリシーに、使う人のメールアドレスを登録する(無料は50人まで)。
3. 表示される AUD とチームのドメイン(`○○.cloudflareaccess.com`)を、`wrangler.jsonc` の `POLICY_AUD` と `TEAM_DOMAIN` に書いて、もう一度 `npx wrangler deploy` を実行する。

## 公開サイトへの反映

GitHub の `djkatman/member` の Settings → Secrets and variables → Actions に登録する。

- Secrets: `CLOUDFLARE_API_TOKEN`(Workers の編集と D1 の編集の権限)、`CLOUDFLARE_ACCOUNT_ID`
- Variables: `CORRECTIONS` = `on`

毎日4時ごろに反映する。すぐに反映するときは、Actions の「CI」で「Run workflow」を実行する。
手元から `npx wrangler deploy` で公開すると、訂正は反映されないので注意する。

## 手元で試す

`admin/.dev.vars` に `DEV_USER=dev@example.com` を書くと、localhost ではログインなしで使える。

```sh
cd admin
npx wrangler d1 execute giin-karte --local --file schema.sql
npx wrangler dev
```

`public-data/` を作り直したら、`node scripts/admin-data.ts` と `npx wrangler deploy` で管理画面の値も更新する。

## 問い合わせ

公開サイトの `/contact/` から届いた内容は、管理画面の下の「届いた問い合わせ」で読む。メールの通知はないので、定期的に確認する。
この欄を表示するには、`cd admin && npx wrangler deploy` で管理画面を更新する。
氏名とメールアドレスは個人情報なので、管理画面の外に書き写さない。

### スパム対策

次は設定なしで有効。

- 人には見えない欄が埋まった送信と、24時間以内の同じ内容は捨てる。
- 送信元ごとに60秒で3回まで、全体で1時間30件まで(`web/wrangler.jsonc`、`web/worker.ts`)。
- リンクが6件以上の内容と、URL を含む氏名は受け付けない。

それでもスパムが届く場合は、Cloudflare Turnstile を有効にする。

1. Cloudflare の管理画面で Turnstile のウィジェットを作る(ドメインは `giinkarte.com`)。
2. サイトキーを `web/lib/site.ts` の `TURNSTILE_SITE_KEY` に書き、マージして公開する。
3. 公開の後で `cd web && npx wrangler secret put TURNSTILE_SECRET` を実行し、シークレットキーを入力する。順番を逆にすると、すべての送信が拒否される。
