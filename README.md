# 議員カルテ

国会議員の公開情報を集め、議員どうしの関係や活動の記録を調べられる Web アプリの試作です。

**試作の段階で、内容は未検証の情報を含みます。** 画面は https://giinkarte.com で公開しています。運営は議員カルテ製作委員会です。誤りは [報告フォーム](https://github.com/djkatman/member/issues/new?template=correction.yml)(GitHub の Issues)か djkatman@gmail.com で受け付けます。

## 確認に協力する

内容が正しいかを確かめる作業を手伝ってくれる方を募っています。公開中の画面を見て、誤りがあれば根拠となる出典を添えて [Issues](https://github.com/djkatman/member/issues) で知らせてください(GitHub アカウントが必要で、内容は公開されます)。公人でない家族の個人情報は書かないでください。

分担して確認するときの根拠の基準と進め方は [`docs/kakunin.md`](docs/kakunin.md) にまとめています。

## 訂正

議員の情報は、管理画面(招待した人だけが使える)から追加・修正・非表示にできます。設定と使い方は [`docs/admin.md`](docs/admin.md) にあります。

## できること

現職の国会議員(衆議院・参議院)が対象です。地方議員は未対応です。

- **一覧**: 氏名・かな・選挙区の検索、院・政党・会派などの絞り込み、世襲と同地盤の表示
- **詳細**: 基本情報、顔写真、公式サイト・SNS、選挙の得票、地盤の重なり、親族、国会での発言、質問主意書、議員立法、参議院の投票、政治資金
- **活動の記録**: 同じ院・同じ会派で、政府答弁や議事運営の発言がない議員の中央値などと並べて表示
- **公約**: 都道府県の選挙管理委員会が掲載する選挙公報へのリンク(見つけられた分だけ)
- **所属などの記録**: 院・選挙区・会派・政党・委員会の変化を、確認した日とともに蓄積
- **関係図**: 親族・政党・地域のつながり
- **トップ**: サイトの説明と、政党ごとの人数・世襲の割合
- **都道府県**: 選挙区の都道府県ごとの一覧
- **集計**: 院・政党・都道府県ごとの世襲と同地盤の人数
- **このサイトについて**: 考え方、指標の定義、出典、更新日、限界

**議員に点数や順位は付けません。** 公約の内容の抜き出しや、達成状況の判定もしていません。分析の結果は [`docs/analysis.md`](docs/analysis.md)、「議員カルテ」の設計は [`docs/karte.md`](docs/karte.md) にあります。

## 考え方

- 指標と計算方法を公開し、全議員・全政党に同じ基準を適用する。
- 世襲かどうかは事実として表示し、活動の評価には含めない。
- 記録がないことを、活動していないことと同じに扱わない。大臣や議長は質問の機会が少なく、地元活動などは記録に残りにくい。
- 出典を確認できない値には「未確認」を付ける。
- 親族は政治家である人だけを扱い、姓や出身地の一致から推定しない。

## 用語

| 用語 | このアプリでの意味 |
|---|---|
| 世襲 | 父母か祖父母が国会議員だった。義理の関係、伯父叔父は含まない |
| 同地盤 | 先代の親族(父母、祖父母、伯父叔父、義父など)の国会議員と、同じ都道府県の選挙区。後継指名や後援会の引き継ぎを確認したものではない |
| 会派 | 国会内の活動の単位。政党と同じではない |

どちらも登録漏れがあるため、表示がないことは「該当しない」ことを意味しません。

## 動かし方

必要なもの:

- Node.js 26(TypeScript を直接実行し、`node:sqlite` を使う)
- macOS と `swiftc`(政治資金、選挙結果、選挙公報の読み取りに、PDFKit と Vision を使う)
- `unzip`、`python3`(確認用のサーバー)

収集したデータ(`data/`)はリポジトリに含まれません。最初に収集が必要です。

```sh
cd web && npm install && cd ..
node scripts/update.ts            # 収集から画面の生成まで(初回は2時間ほどの見込み)
cd web && npm run preview         # http://127.0.0.1:4173
```

テストは `cd web && npm test` で実行します。データの更新は「メンテナンス」を参照してください。

## メンテナンス

### データの更新

```sh
node scripts/update.ts --refetch   # 公式サイト、Wikidata、Wikipedia、会議録を取り直す(1時間ほど)
node scripts/update.ts             # 手元の原本(data/raw/)から作り直す
```

テスト、収集、画面の生成の順に実行します。途中で失敗や中断があると、`data/member.db` は実行前の状態に戻ります。政治資金、選挙結果、選挙公報の場所は公表済みの固定ファイルを読むので、`--refetch` でも取り直しません。

更新のあとは、次の順に確認して反映します。

1. 画面に表示される「件数の変化」で、減っている表がないか確認する。
2. `git diff docs/` で、取り込み結果の記録を確認する。
3. 公開用データベースを作り直す。
   ```sh
   node scripts/export-public.ts   # data/ から public-data/ を作る
   ```
4. ブランチを作って `docs/` と `public-data/` をコミットし、プルリクエストを出す。main に入ると CI が公開します。
5. 管理画面を使っている場合は、表示する現在の値も更新する。
   ```sh
   node scripts/admin-data.ts
   cd admin && npx wrangler deploy
   ```

個別のスクリプトは、実行順に決まりがあります。`roster.ts` はほかの表をすべて消すので、単独では実行せず、`update.ts` を使ってください。

| コマンド | 内容 |
|---|---|
| `node scripts/committee.ts` | 衆議院の委員会の所属を取り込む(`update.ts` に含まれる) |
| `node scripts/cabinet.ts` | 首相官邸の閣僚等名簿から内閣の役職を取り込む(`update.ts` に含まれる。CI でも毎日取り直す) |
| `node scripts/history.ts` | 所属などの記録を積み上げ、控えを取る(`update.ts` に含まれる) |
| `node scripts/archive.ts` | 現職の名簿にいない人を一覧にする |
| `node scripts/koho.ts` | 選挙公報の場所を探し直す |
| `node scripts/report.ts` | 充足率と分析のまとめを作り直す |
| `node scripts/check-list.ts` | 人が確認する項目の一覧表を作る |

### 定期的な自動更新

更新用の Mac で毎月1日の 3:00 に取り直し、更新のプルリクエストを作ります。内容を確認してマージすると公開されます。**2026-12-27 から、開発にも使っている Mac を更新用にしています。**

**データの取り込みは更新用の Mac だけで行います。** 2台で取り込むと、履歴が食い違います。

更新用の Mac を移すときの手順:

1. いまの Mac で `node scripts/auto-update.ts --uninstall` を実行する。
2. 移す先に Node.js 26、`swiftc`(`xcode-select --install`)、`git`、`gh` を入れ、`gh auth login` を済ませる。
3. リポジトリを clone し、`cd web && npm install` を実行する。
4. いまの Mac の `data/` をフォルダごとコピーする。`history.db` と `archive/` は作り直せません。`data/` には本名などが含まれるので、公開の場所を経由せずに移してください。
5. 下の `--dry-run` で動くことを確かめてから、`--install` で登録する。

```sh
node scripts/auto-update.ts --dry-run    # 試す(取り直さず、push もしない)
node scripts/auto-update.ts --install    # 登録する
node scripts/auto-update.ts --uninstall  # 解除する
```

- `origin/main` を別の作業フォルダ(`../member-auto-update`)に展開して実行するので、作業中のファイルは変わりません。`data/` は共通です。
- Mac がスリープ中だった場合は、起きたときに実行します。電源が切れていた場合は実行しません。
- 結果は画面に通知し、記録は `data/auto-update.log` に残します。失敗した場合、`data/member.db` は実行前の状態に戻ります。

### 更新する時期

| 時期 | 作業 |
|---|---|
| 月に1回ほど(目安) | `update.ts --refetch` |
| 衆議院の解散の前 | `update.ts --refetch` を実行し、解散前の状態を控えに残す |
| 選挙のあと | `scripts/election.ts` の対象ファイルと、`scripts/koho.ts` の対象の選挙を直す |
| 国会の回次が変わったとき | `scripts/roster.ts` の参議院の URL、`scripts/activity.ts` と `scripts/diet.ts` の `SESSIONS` を直す |
| 収支報告書の公表後 | `scripts/finance.ts` の `YEAR` と、対象の URL・説明文を直す |

衆議院の解散後は、対象の人数が大きく減るため `history.ts` が取り込みの失敗とみなして止まり、`update.ts` 全体が失敗するはずです。

### 履歴のバックアップ

`data/history.db` は、取り込みのたびに所属などの記録を積み上げるファイルです。**失うと作り直せない**ので、バックアップしてください。記録は取り込みを始めた日からで、日付は確認した日です(異動した日ではありません)。

`history.ts` は、`data/member.db` の控えを名簿の取得日ごとに `data/archive/` に残します。落選・辞職などで名簿から消えた議員の生年月日、親族、活動記録などは、この控えにだけ残ります。`history.db` と一緒にバックアップしてください。`node scripts/archive.ts` で、現職の名簿にいない人を一覧にできます(理由は分かりません)。控えには照合用の本名が含まれるので公開しません。

### 確認用の一覧表

```sh
node scripts/check-list.ts        # data/check/check-list.csv を作る
```

人が確認する項目(親族、顔写真、政治資金)を優先度順に書き出します。記入した結果を上書きしないように、ファイルがすでにある場合は中止します。

### CI と公開用データベース

GitHub Actions(`.github/workflows/ci.yml`)が、プルリクエストと main への push でテスト、ビルド、型の検査を実行します。ビルドには `public-data/` の公開用データベースを使います。データを取り込み直したら、作り直してコミットしてください。

```sh
node scripts/export-public.ts     # data/ から public-data/ を作る(本名の列と画面で使わない値を除く)
```

main に入ると Cloudflare にも公開します。リポジトリの Secrets に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を登録するまでは、公開の手順は飛ばします。

### 公開中の画面の更新

Cloudflare Workers で静的ファイルを配信しています(設定は `web/wrangler.jsonc`)。GitHub Actions が使えないときは、手元から公開します。変更を main にコミットしてから実行してください。

```sh
cd web && npx wrangler login && cd ..   # 初回と、ログインが切れたとき
node scripts/deploy.ts --dry-run        # 手元の状態でビルドまで
node scripts/deploy.ts                  # main を GitHub に送り、Cloudflare に公開する
```

管理画面の訂正も反映します。取得に失敗したら公開しません。

## 構成

| 場所 | 内容 |
|---|---|
| `scripts/` | 収集と読み取り(依存パッケージなし) |
| `web/` | 画面(Next.js の静的出力) |
| `admin/` | 訂正を入力する管理画面(Cloudflare Workers と D1) |
| `docs/` | 計画、情報源の利用条件、分析、取り込み結果の記録 |
| `data/` | データベース、履歴、取得した原本(Git の対象外) |
| `public-data/` | 公開用に絞ったデータベース(CI のビルドに使う) |

## 出典

| 情報源 | 使う内容 |
|---|---|
| [衆議院](https://www.shugiin.go.jp/)・[参議院](https://www.sangiin.go.jp/) | 名簿、プロフィール、質問主意書、議案、投票 |
| [首相官邸](https://www.kantei.go.jp/) | 閣僚等名簿(公共データ利用規約。加工して作成) |
| [国会会議録検索システム](https://kokkai.ndl.go.jp/) | 発言の集計 |
| [Wikidata](https://www.wikidata.org/) | 生年月日、出生地、親族、公式サイト・SNS |
| [Wikimedia Commons](https://commons.wikimedia.org/) | 顔写真(撮影者とライセンスは各議員のページに表示) |
| [日本語版 Wikipedia](https://ja.wikipedia.org/) | 政党、親族、親族の選挙区(CC BY-SA) |
| [総務省](https://www.soumu.go.jp/senkyo/) | 選挙結果、政治資金収支報告書を加工して作成 |
| 都道府県の選挙管理委員会 | 選挙公報へのリンク |

利用条件は [`docs/sources.md`](docs/sources.md) にまとめています。衆参のデータの再掲載や CC BY-SA の扱いの確認は、まだ済んでいません。両院へのリンクは 2026-12-22 に連絡し、2026-12-23 に両院から確認完了の返信を受け取りました。

## 限界

- **政治資金**: 総務大臣に届け出た関係政治団体だけです。都道府県の選挙管理委員会に届け出た団体は含みません。報告書は画像のため文字認識で読み取っており、読めない値や誤読があり得ます。必ず原本で確認してください。
- **親族**: Wikidata と Wikipedia に基づきます。出典のないものや漏れがあります。
- **活動の記録**: 質問の機会は会派や役職で大きく異なります。役職の有無は発言の種類からの推定です。出欠、地元活動、党内の仕事は含みません。
- **選挙公報**: 自動の巡回で探しているため、見つかっていない都道府県があります([`docs/koho.md`](docs/koho.md))。リンクがないことは、公報がないことを示しません。衆議院の比例だけの当選者には、個人の公報がありません。
- **顔写真・SNS**: 写真がない議員がいて、政党によって掲載率に差があります。写真の人物と、SNS が本人の公式かは確認していません。
- **選挙結果**: 補欠選挙と繰上当選は取り込んでいません。
