# 番組

許可した YouTube 番組だけを見るための iPhone 用ページです。
おすすめ動画・検索・コメントはありません。リストにある番組の新着だけが並びます。

- 公開先: https://caffeyne.github.io/bangumi/
- 2時間ごとに GitHub Actions が新着を確認します(番組ごとの本数は `max`、ショート動画は除外)
- 動画は横画面で再生(縦持ちのまま iPhone を左に倒して見る)。YouTube アプリと同じく、最初は動画全体を表示し、ピンチで広げると画面いっぱい(上下が少し切れる)。「戻る」「設定」などはタップしたときだけ上に出る
- 設定で再生速度を変えられる(画質は YouTube が自動で選ぶ。埋め込みでは選べない)
- YouTube 側の操作画面は出さない(controls=0)。字幕も出さないよう指示する
- 再生前は YouTube の赤い ▶ で再生。再生が始まったらタップはすべてアプリ側で受け取る(YouTube の画面はタップで一時停止し、「その他の動画」等にも飛べるため)
- 1回タップで真ん中に一時停止ボタンと下に赤い時間バー。左半分/右半分のダブルタップで15秒戻す/送る(続けてタップでさらに15秒)
- 操作バーが出ていないときは右下の角(広告のスキップボタンの場所)だけ YouTube を直接押せる
- 見終わったあとはおすすめ動画が出ないよう全体を覆う

## 番組を追加する

`channels.json` に1行足すだけです(GitHub のアプリやブラウザから編集できます)。

```json
[
  { "name": "毎週キングコング", "id": "UC..." },
  { "name": "追加したい番組", "search": "番組名" }
]
```

書き方はどれでも OK:

| 書き方 | 例 |
| --- | --- |
| 検索ワード | `{ "name": "表示名", "search": "チャンネル名" }` |
| URL | `{ "name": "表示名", "url": "https://www.youtube.com/@xxxx" }` |
| 再生リストだけ | `{ "name": "表示名", "url": "https://www.youtube.com/playlist?list=PL..." }` |
| チャンネル ID | `{ "name": "表示名", "id": "UC..." }` |

`search` や `url` は初回の更新で ID に置き換わり、`title` に実際のチャンネル名が入ります。
違うチャンネルが入っていたら、`url` か `id` で指定し直してください。
ショート動画も見たい番組は `"shorts": true` を付けます。
見られる本数は `"max": 1` のように番組ごとに決められます(書かなければ5本)。
タイトルで絞りたい番組は `"match": ["ポケモンスリープ", "ポケスリ"]` のように書くと、どれかを含む回だけになります。

保存すると数分でページに反映されます。

## 最初の設定(1回だけ)

1. このリポジトリを公開にする: Settings → General → 一番下の Change visibility → Public
2. Settings → Pages → Source を「GitHub Actions」にする
3. Actions → 「番組を更新して公開」→ Run workflow
4. iPhone の Safari で公開先を開き、共有 → 「ホーム画面に追加」

## NextDNS の設定

YouTube 全体のブロックをやめて、**入口だけ**止めます。

1. Parental Control → Apps の YouTube を外す(Denylist に YouTube 関連を入れている場合はそれも外す)
2. Denylist に `youtube.com` と `youtu.be` を追加
3. 次のドメインはブロックしない: `youtube-nocookie.com`(プレーヤー)、`googlevideo.com`(動画)、`ytimg.com`(サムネイル)
4. iPhone の YouTube アプリは削除

これで youtube.com は開けず、このページに埋め込んだ動画だけが再生できます。
