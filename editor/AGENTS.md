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

ずんだもん・四国めたんの立ち絵（PSD）を使うときだけ：

```sh
node editor/tools/tachie.mjs --accept-terms     # 坂本アヒルさんの無料の立ち絵 PSD を ~/.cache/tsunagu/tachie に入れる（約 10MB）
```

- 配布元は [TACHIE](https://tachie.net/)（ログイン不要・無料）。ネットワークに制限があるなら `tachie.net` と `dl.tachie.net` を許可する
- `--accept-terms` は作品の利用規約への同意。要点：**良識の範囲で自由に利用可・公式ガイドライン（https://zunko.jp/guideline.html）に準じて商用利用や改変も可・クレジット表記は任意**。PSD を再配布しない（リポジトリにも入れない）
- 入手したあとは JSON に `"media": { "zunda": { "name": "zundamon.psd" } }` と書くだけで使える（素材フォルダになければ自動でそこを探す）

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
- クレジットは既定で **最後のセリフのあとに 3 秒だけ** 出る（`"credit": "corner"` で最初から最後まで右上に小さく、`false` なら動画内に出さない → 投稿文に必ず書く）。ほかのクレジットは `"credits": ["立ち絵：〇〇"]` で一緒に出せる
- VOICEVOX の規約が求めるのは「クレジットを記載すること」で、ずっと表示しておく必要はない（最後に出す・説明欄に書く、のどちらでもよい。両方書くとより丁寧）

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

### ずんだもん・四国めたんの PSD 立ち絵

```jsonc
"media": { "zunda": { "name": "zundamon.psd" }, "metan": { "name": "metan.psd" } },
"portraits": [
  { "speaker": "a", "psd": "zunda", "crop": "bust", "x": 0.15, "h": 0.6 },   // crop "bust" で胸から上（実況向き）。全身なら crop を書かない
  { "speaker": "b", "psd": "metan", "crop": "bust", "x": 0.86, "h": 0.6 }
]
```

- 2 人とも絵が少し画面の左を向いているので、**画面の左側に置いた方は自動で左右反転して真ん中を向く**（`flip` を書かない場合。`"flip": false` で反転しない）
- 立ち絵のクレジットは任意だが、`"dialogue": { "credits": ["立ち絵：坂本アヒル"] }` で最後のクレジットに一緒に出すとよい
- 口パク・まばたきは自動。**表情・ポーズ・動きはセリフに書く**：
  `{ "speaker": "a", "text": "抜き返したのだ！", "face": "happy", "pose": "banzai", "action": "jump", "react": { "b": "troubled" } }`
- 表情 `face`：normal smile happy surprise shock angry sad cry troubled panic smug shy doubt
- ポーズ `pose`：normal point point_up raise banzai think mouth fold hips mic hush chop palm hold（ずんだもんは mic hush hold なし、めたんは banzai fold hips chop なし → ふつうの腕になる）
- 動き `action`：jump shake nod tremble zoom lean。`react` は聞いている人の反応（表情・ポーズ・動き）
- face・pose は、その人が次に話すまで続く。セリフに書かなければふつうに戻る
- どんな顔になるかは見本で確かめられる：`node editor/tools/psd.mjs sheet zundamon.psd 見本.png --zoom face`
- ほかの PSD（PSDTool 形式）も使える。`psd.mjs auto` で自動の割り当てを見て、合わないところだけ立ち絵の `mouth` `blink` `faces` `poses` `parts` に書く（PROJECT_FORMAT.md の「PSD の立ち絵」）

### 実況動画（2 人の掛け合い）

作例：[examples/jikkyou_race.json](examples/jikkyou_race.json)（素材なし・ビー玉レース）、[examples/jikkyou_game.json](examples/jikkyou_game.json)（ゲームの録画を使う）。

**A. ゲームの録画がないとき：ビー玉レース（gens の `race`）**。結果はシードで決まり、毎回同じになる。

```sh
node editor/tools/race.mjs --n 2 --seeds 1-80 --names ずんだもん,めたん --max 40   # 盛り上がるシードを探す（先頭交代が多く、着差が小さいもの）
node editor/tools/race.mjs jikkyou.json                                          # JSON の中のレースの出来事を、動画の時刻で表示
```

1. `gens` に `{ "type": "race", "seed": 10, "start": 0, "end": "@end", "params": { "n": 2, "hold": 17.5, "names": [...], "colors": [...] } }`
2. `hold` は前置きのトークの長さ ＋ 2 秒くらい（その間はスタート前の画面で待ち、最後の 2 秒に「よーい…」が出る）
3. `race.mjs jikkyou.json` で出来事（先頭交代・区間・ゴール）の時刻を見て、セリフに `"at": 秒` を付ける。前のセリフが長くて間に合わないと △ が出て後ろにずれるので、セリフを短くするか `at` を早める
4. スタートの合図に `{ "sfx": { "preset": "kaan" }, "start": hold }`、ゴールに `tettere` などを足すと締まる

**B. ゲームの録画を使うとき**

```sh
node editor/tools/look.mjs game.mp4 look.png --n 24          # 時刻つきのコマ一覧＋音が大きくなった所・場面が切り替わった所の時刻
node editor/tools/look.mjs game.mp4 look.png --from 60 --to 90   # 気になる所を細かく
```

- 録画は `clips` に `{ "media": "game", "fit": "contain", "duck": 0.3 }`。`duck` でセリフの間だけゲーム音が下がる
- 立ち絵は左右の下（`crop: "bust"`、h 0.45 くらい）、字幕は真ん中の下（`"subtitles": { "y": 0.92, "maxWidth": 0.56 }`）
- 見どころ（音が大きい所・場面の切り替わり）の少し後に、リアクションのセリフを置く
- 他人が作ったゲームの映像を使うときは、そのゲームの配信・動画のガイドラインを確かめる

**C. ゲームの紹介動画（PV）：映像を枠に入れて、上に見出しの帯**

場面ごとに録画を切り替えるなら、`clips` は空にして録画を `overlays` に並べる（`start` / `end` はセリフの参照、`in` は録画の中の時刻、`"anim": "none"` でカット）。1920×1080 で見やすかった割り付け：

```jsonc
"background": "#1c130b",
"shapes":   [ { "kind": "rect", "start": 0, "end": "@end", "x": 0.5, "y": 0.047, "w": 1.78, "h": 0.094, "fill": "#0c0805", "anim": "none" } ],   // 上の帯
"overlays": [ { "media": "play1", "start": 0, "end": "@hook.end+0.3", "in": 0, "x": 0.5, "y": 0.446, "w": 1.244,       // 1344×756 の枠
                "radius": 0.012, "border": 0.004, "borderColor": "#ffd23f", "anim": "none", "duck": 0.4 } ],
"texts":    [ { "text": "見どころの見出し", "start": "@rule", "end": "@zone", "style": "label", "x": 0.5, "y": 0.047, "size": 0.04 } ],
"dialogue": { "subtitles": { "y": 0.905, "maxWidth": 0.56, "size": 0.046 }, ... },
"portraits":[ { "speaker": "a", "psd": "zunda", "crop": "bust", "x": 0.085, "h": 0.48 }, { "speaker": "b", "psd": "metan", "crop": "bust", "x": 0.915, "h": 0.48 } ]
```

- 図形（shapes）は重ねた映像（overlays）より **手前** に描かれる。全画面の図形を背景にすると映像も立ち絵も隠れる → 背景は `background` の色か、gens の `"z": "back"`
- 場面ごとに BGM を替えるなら、`audios` を場面の数だけ並べて `start` / `end` を映像と同じ参照にし、`fadeIn` 0.25・`fadeOut` 0.4 くらいでつなぐ
- 最後は遊べる場所（URL）を大きく出す。映像の上に出すなら、後ろに半透明の帯（rect）を敷くと読みやすい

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
| `立ち絵「zundamon.psd」がありません` | `node editor/tools/tachie.mjs --accept-terms` を実行（新しいセッションでは毎回必要） |
| `PSD に「…」がありません` | `node editor/tools/psd.mjs list 立ち絵.psd` で名前を確認して、`mouth` `faces` などを直す |
| `△ セリフ「x」は at … ずらしました` | 前のセリフが長い。セリフを短くするか `at` を早める（重ねて話すなら `"overlap": true`） |
| 表情が思った顔と違う | `psd.mjs sheet … --zoom face` で見本を見て、別の表情を選ぶか `faces` で作る |

## ほかに使える道具

```sh
node editor/tools/psd.mjs list|auto|sheet 立ち絵.psd         # PSD の立ち絵のレイヤー・自動の割り当て・見本画像
node editor/tools/race.mjs jikkyou.json                      # ビー玉レースの出来事（実況のセリフの時刻合わせ）
node editor/tools/look.mjs game.mp4 look.png                 # 動画のコマ一覧と、盛り上がり・場面の切り替わりの時刻
node editor/tools/tachie.mjs --list                          # 入手できる立ち絵 PSD と、入手済みか
node editor/tools/motion-catalog.mjs search 文字 登場       # Motion Prompt の動き（#001〜）を探す
node editor/tools/autosfx.mjs project.json out.json         # 文字や図形の出現に合わせて効果音を自動で付ける
node daw/tools/compose.mjs --style corporate --seconds 45 out.json   # BGM の曲 JSON を作る（かなでる）
```
