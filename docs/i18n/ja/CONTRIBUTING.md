# 投稿前の確認

AI エージェント向けのスキル、MCP サーバー、CLI、API、ライブラリ、プラグイン、ワークフロー、harness の公開ディレクトリです。各項目はソースへ直接リンクし、設定、ライセンスまたは利用規約、審査範囲を説明します。

## ツールを追加する方法

1. **プルリクエストを送る**（おすすめ）
2. **ウェブサイトから送る**
3. **エージェント経由で送る**（MCP または CLI）
4. **issue を作る**（予備の手段）

## 1. プルリクエストを送る

プルリクエストで追加するのは `data/listings/<id>.json` の一ファイルだけです。すべて GitHub のウェブサイト上ででき、コントリビューターになれます。

1. **[新規ファイルのページ](https://github.com/OpenRootdev/toolindex/new/main/data/listings)を開きます。** GitHub が自動でコピー（フォーク）を作ります。
2. **ファイル名を `<id>.json` にします。** id は小文字・数字・ハイフンで、`my-tool` のようにし、既存のものと重ならないようにします。
3. **[サンプルファイル](https://github.com/OpenRootdev/toolindex/blob/main/docs/listing.example.json)を貼り付けて**記入します。各項目は [AGENTS.md](../../../AGENTS.md) で説明しています。
4. **変更を提案し**、**Create pull request** を押して、チェックリストにチェックを入れます。
5. **レビューを待ちます。** まず自動チェックが走り、その後メンテナーがレビューしてマージします。掲載は次のデプロイで公開されます。

### 画像と GIF

ロゴ、スクリーンショット、デモ GIF は任意ですが**強く推奨**しています。視覚的なプレビューがあるとツールの内容が一目で伝わります。スクリーンショットやデモ GIF を追加するには、ファイルをプルリクエストの説明欄にドラッグします。GitHub が各ファイルをアップロードし、`https://github.com/user-attachments/assets/` で始まるリンクを挿入します。そのリンクをファイルの `media` にコピーし、それぞれに短い `alt` テキストを付けて、同じプルリクエストに変更をコミットします。自分のリポジトリや release にある画像へのリンクも使えます。最大 6 件です。

```json
"media": [
  {"url": "https://github.com/user-attachments/assets/…", "alt": "The tool answering a question in the terminal"}
]
```

## 2. ウェブサイトから送る

アカウントを作成し、メールを確認して、クリエイター名を選びます。名前、自己紹介、ウェブサイト、任意のアバターを設定できます。プロフィールを公開して検索対象にするかどうかは自分で決められます。

非公開の下書きを保存してから、レビューを依頼します。ロゴ、スクリーンショット、デモ GIF は任意ですが強く推奨しています。状況とフィードバックはアカウントで確認できます。公開されるのは承認された版だけで、変更には再レビューが必要です。その間は前に承認された版が表示されたままです。

[アカウント](https://toolindex.org/account/) · [ガイド](https://toolindex.org/submit/)

## 3. エージェント経由で送る

エージェントを MCP エンドポイントに接続するか、CLI（`npx toolindex`）を使います。初回はブラウザでログインまたはアカウント作成と、明示的な許可画面が開きます。エージェントはプロフィール、下書き、レビュー依頼を管理できますが、承認や公開はできません。

[MCP と CLI](https://toolindex.org/developers/)

## 4. issue を作る

上のどれも使えないときだけ、提出フォームで issue を作ってください。

## 投稿前の確認

具体的な用途、ソースまたは公式文書、種類、カテゴリ、版、ライセンスまたは規約、導入や接続方法、認証要件、費用を説明します。秘密情報は含めないでください。

[JSON example](../../listing.example.json)

## 審査と所有権

編集と取り下げは所有者だけが行えます。公開できるのは明示的に設定された確認済みの審査担当者だけです。公開される審査証拠は限定された範囲に適用され、すべてのモデルや環境を保証しません。却下の理由と審査待ち内容は非公開です。

## ソースへの貢献

ソースへの貢献も歓迎します。既存項目、審査記録、バッジ記録はバージョン管理を維持し、投稿時に管理者の記録を変更しないでください。

```sh
python scripts/catalog.py validate
python -m unittest discover -s tests -v
python scripts/validate_i18n.py
npm ci --prefix backend
python scripts/catalog.py build
npm test --prefix backend
```

[README.md](README.md) · [Backend](../../../backend/README.md) · [Badge program](docs/badge-program.md)
