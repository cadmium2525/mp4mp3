# つなぐ：AI エージェント向けの動画の作り方

このツールは、AI エージェント（Claude など）が **JSON を書いて、コマンド 1 つで動画を書き出す** ことを前提にしています。
人が画面を操作しなくても、次の流れで完成まで進められます。開発・利用のコストは 0 円です（有料 API は使いません）。

```
JSON を書く → validate で確かめる → コマ一覧（sheet）で見た目を確かめる → mp4 に書き出す → 確かめて渡す
```

形式の細かい説明は [PROJECT_FORMAT.md](PROJECT_FORMAT.md)、作例は [examples/](examples/)。

## 0. 準備（セッションごとに 1 回）

```sh
node --version                     # Node 18 以上
node -e "require('playwright')"    # Playwright（なければ npm i playwright && npx playwright install chromium）
ffmpeg -version | head -1          # あると H.264/AAC の mp4 に変換される（なくても書き出せる）
```

セリフ（VOICEVOX の声）を使うときだけ：

```sh
bash editor/tools/voicevox/setup.sh --accept-terms     # VOICEVOX CORE を ~/.cache/tsunagu/voicevox に入れる（約 200MB・数秒）
node editor/tools/voice.mjs --list                     # 使える声（キャラクター・スタイル・ID）
```

- 既定で入る声は 0.vvm（四国めたん・ずんだもん・春日部つむぎ・雨晴はう）。ほかの声は `--models "0 5"`（ささやき声など）、`--models all`（全部・約 1.5GB）
- `--accept-terms` は VOICEVOX の利用規約への同意です。規約は `~/.cache/tsunagu/voicevox/TERMS.txt`。要点：**商用・非商用とも無料、ただしクレジット表記「VOICEVOX:キャラ名」が必要**。一部のキャラは商用利用などに制限がある（書き出し時に △ で警告が出る）
- VOICEVOX アプリが `http://127.0.0.1:50021` で動いていれば、そちらが優先して使われる（`--voicevox URL` で場所を指定）
- 合成した音声は `~/.cache/tsunagu/voice` にキャッシュされる。同じセリフ・同じ声なら再合成しないので、何度書き出し直しても速い

## 1. JSON を書く

素材なしで作れるもの：セリフの声（VOICEVOX）、組み込みキャラの立ち絵、字幕・テロップ、図形、背景やグラフ（gens）、エフェクト、BGM（`compose` で自動作曲）、効果音（`sfx`）。
素材（動画・写真・音声・立ち絵の画像）を使うときは、1 つのフォルダに入れて `media` にファイル名を書きます。

### 掛け合い解説動画のひな形

```jsonc
{
  "width": 1920, "height": 1080, "fps": 30,           // ショートなら 1080 × 1920
  "speakers": {
    "zunda": { "voicevox": { "character": "ずんだもん", "style": "ノーマル", "speed": 1.08 }, "color": "#3a9d2f" },
    "metan": { "voicevox": { "character": "四国めたん", "style": "ノーマル" }, "color": "#d63384" }
  },
  "dialogue": {
    "start": 0.8, "gap": 0.3, "tail": 1.2,
    "lines": [
      { "id": "hello", "speaker": "zunda", "text": "ずんだもんなのだ。今日は〇〇を解説するのだ！" },
      { "id": "q", "speaker": "metan", "text": "〇〇って何なの？" },
      { "id": "a1", "speaker": "zunda", "text": "ひとことで言うと……なのだ。" }
    ]
  },
  "gens": [ { "type": "aurora", "start": 0, "end": "@end", "z": "back", "opacity": 0.7 } ],
  "portraits": [
    { "speaker": "zunda", "builtin": { "color": "#8fd16a", "accessory": "leaf" }, "x": 0.86, "h": 0.52 },
    { "speaker": "metan", "builtin": { "color": "#f08bb4", "accessory": "ribbon" }, "x": 0.14, "h": 0.52, "flip": true }
  ],
  "texts": [ { "text": "〇〇とは？", "start": "@hello", "end": "@q.end", "style": "label", "y": 0.12, "size": 0.06 } ],
  "audios": [ { "compose": { "style": "kawaii", "seconds": "@end", "seed": 1, "energy": 0.45 }, "start": 0, "volume": 0.3, "duck": 0.45 } ]
}
```

ポイント：

- **時刻はセリフに結びつける**。`"@q"`（話し始め）・`"@q.end"`（話し終わり）・`"@q+0.5"`・`"@end"`（全体の終わり）。セリフを直しても、テロップや画像の出るタイミングが自動でついてくる
- 字幕は自動（話者の `color` でふちの色が変わる）。読み間違いは `read` で直す：`{ "text": "AIで動画", "read": "エーアイで動画" }`
- BGM は `compose`（`seconds: "@end"` で動画の長さぴったり）。`duck` でセリフの間だけ自動で小さくなる
- 画像を出す：`"overlays": [{ "media": "photo", "start": "@a1", "end": "@a1.end", "x": 0.5, "y": 0.42, "h": 0.5 }]`
- 立ち絵の位置：横長なら左右の端（x 0.14 / 0.86、h 0.5 くらい）、縦長（ショート）なら下に並べて（x 0.25 / 0.75、h 0.3 くらい）。縦長では字幕が自動で立ち絵の頭の上に出る（`"subtitles": { "y": 0.6 }` で変えられる）
- クレジットは既定で右上に小さく入る（`"credit": "end"` で最後に、`false` なら動画内に出さない → 投稿文に必ず書く）

### 立ち絵の画像を使うとき

```jsonc
"media": {
  "z_base":  { "name": "zunda_closed.png", "kind": "image" },   // 口を閉じた全身
  "z_open":  { "name": "zunda_open.png",   "kind": "image" },   // 口を開けた全身
  "z_half":  { "name": "zunda_half.png",   "kind": "image" },   // 半開き（なくてもよい）
  "z_blink": { "name": "zunda_blink.png",  "kind": "image" }    // 目を閉じた全身（なくてもよい）
},
"portraits": [
  { "speaker": "zunda", "image": "z_base", "mouth": { "open": "z_open", "half": "z_half" }, "blink": "z_blink", "x": 0.85, "h": 0.8 }
]
```

体と口が別のパーツ画像（同じ大きさの透過 PNG）なら `"layered": true` にして、`mouth.closed` に閉じた口を入れます。
母音ごとの口（`a` `i` `u` `e` `o`）があれば自動で使い分けます。
ずんだもんなどの立ち絵画像には作者ごとの利用規約があります。規約を確かめてから使い、**リポジトリにはコミットしない** でください。

## 2. 確かめる

```sh
node editor/tools/validate.mjs talk.json                                  # 書き間違いを日本語で指摘（参照先のセリフ ID も確かめる）
node editor/tools/voice.mjs talk.json                                      # セリフを合成して、何秒から何秒に誰が話すかの表を出す
node editor/tools/render.mjs talk.json 素材フォルダ sheet.png --sheet 12     # 全体を 12 コマに並べた画像（字幕の位置・立ち絵・はみ出しを確認）
node editor/tools/render.mjs talk.json 素材フォルダ still.png --still 8.5    # 8.5 秒地点の 1 枚
```

素材を使わないときも、素材フォルダには空のフォルダを渡します。
コマ一覧は画像として読んで確認できます。確認すること：字幕が立ち絵やテロップと重なりすぎていないか、文字がはみ出していないか、話していない人が暗くなっているか。

## 3. 書き出す

```sh
node editor/tools/render.mjs talk.json 素材フォルダ out.mp4               # 1080p
node editor/tools/render.mjs talk.json 素材フォルダ out.mp4 --short 720   # 速く確認したいとき
```

- 書き出しの前に JSON を自動でチェックし、セリフを合成し、時刻の参照を数字にしてから描画します
- 書き出し時間の目安：1 分の動画で数分（解像度・エフェクトによる）
- `--bake baked.json` で、セリフを展開した JSON と音声 WAV（素材フォルダにコピー）を保存できます。ブラウザのアプリで開いて人が微調整するときに使います

書き出したら `ffprobe` で長さ・音声の有無を確かめ、必要なら `ffmpeg -ss 秒 -i out.mp4 -frames:v 1 f.png` で数コマ抜き出して見ます。

## 4. 渡すとき

- 動画ファイルは大きいので **リポジトリにコミットしない**（作業用のフォルダに置いて渡す）
- VOICEVOX の声を使ったら、投稿文にもクレジットを書くよう伝える（書き出し時の表に出る：例「VOICEVOX:ずんだもん / VOICEVOX:四国めたん」）
- 既存のアニメ・ゲームのキャラクターや作品を再現した素材は作らない

## よくあるつまずき

| 症状 | 対処 |
| --- | --- |
| `VOICEVOX が見つかりません` | `bash editor/tools/voicevox/setup.sh --accept-terms` を実行（新しいセッションでは毎回必要） |
| `声「…」がありません` | `node editor/tools/voice.mjs --list` で名前を確認。入っていなければ `setup.sh --models all` |
| `時刻の参照「@x」…セリフ「x」がありません` | `id` の書き間違い。id を書いていない行は `"@3"` のように番号で |
| 字幕が 2 行になって読みにくい | セリフを短く区切る（1 文 25 文字くらいまで）か、`"subtitles": { "size": 0.05 }` |
| 読み方がおかしい | `read` にひらがな・カタカナで書く |
| 口が動かない | 立ち絵の `speaker` と、セリフの `speaker` が同じ ID か確認 |
| 書き出しが遅い | `--short 720` で確認してから本番を書き出す。`motionBlur` や重い gens を減らす |

## ほかに使える道具

```sh
node editor/tools/motion-catalog.mjs search 文字 登場       # Motion Prompt の動き（#001〜）を探す
node editor/tools/autosfx.mjs project.json out.json         # 文字や図形の出現に合わせて効果音を自動で付ける
node daw/tools/compose.mjs --style corporate --seconds 45 out.json   # BGM の曲 JSON を作る（かなでる）
```
