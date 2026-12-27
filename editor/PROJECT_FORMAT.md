# つなぐ プロジェクト形式（JSON）

「つなぐ」の編集内容はすべて 1 つの JSON で表せます。アプリの「…」→「JSONをコピー」で取り出し、
「JSONを貼り付け」で反映できるので、Claude などの AI に「テロップを付けて」「無音部分をカットして」と頼み、
返ってきた JSON をそのまま貼り付ける、という使い方ができます。

素材ファイル（動画・写真・音声）そのものは JSON に含まれず、`media` のファイル名で対応付けます。

## 全体

```jsonc
{
  "version": 1,
  "name": "旅行vlog",
  "width": 1080, "height": 1920,   // 9:16（ショート）。16:9 なら 1920×1080
  "fps": 30,                        // 24 / 30 / 60
  "background": "#000000",          // 「全体を表示」のときの余白の色
  "fadeOut": 1,                     // 最後に黒へフェードアウトする秒数（0 でなし）
  "media":  { "<id>": Media, ... },
  "clips":  [ Clip, ... ],          // メイントラック。上から順に隙間なくつながる
  "overlays":[ Overlay, ... ],      // 画面に重ねる動画・写真（ワイプ / PiP / 切り抜き）
  "motions": [ Motion, ... ],       // Motion Prompt の要素（#001〜#120 の名前つきの動き）
  "texts":  [ Text, ... ],          // テロップ・字幕。時刻で自由に配置
  "shapes": [ Shape, ... ],         // 図形（四角・丸・矢印・吹き出し…）
  "effects":[ Effect, ... ],        // エフェクト（ぼかし・手ぶれ・紙吹雪…）
  "audios": [ Audio, ... ],         // BGM・効果音・ナレーション
  "speakers": { "<id>": Speaker },  // 話す人（VOICEVOX の声）
  "dialogue": { "lines": [...] },   // セリフ。書き出し前に音声・字幕・時刻に展開される
  "portraits":[ Portrait, ... ]     // 立ち絵（セリフに合わせて口が動く）
}
```

セリフ・立ち絵の書き方は下の「[セリフと立ち絵（VOICEVOX）](#セリフと立ち絵voicevox)」。AI エージェント向けの手順は [AGENTS.md](AGENTS.md)。

描画の重なり順は 下から「映像 → 映像系エフェクト → 重ねた映像 → Motion Prompt の要素 → 図形 → テキスト → 上乗せ系エフェクト」。
`overlays` / `motions` / `shapes` / `texts` は配列の後ろのものほど手前に描かれます。

`clips` が空でも、図形・テキスト・エフェクトだけで動画を作れます（長さは一番遅く終わるものまで）。

時間の単位はすべて **秒**、位置・大きさは **画面に対する割合（0〜1）** です。

## Media（素材）

```jsonc
"m1": { "name": "IMG_0123.MOV" }
```

`name` だけ書けば十分です（`kind`・`duration`・`width`・`height`・`hasAudio` は読み込み時に実ファイルから補われます）。
アプリから書き出した JSON にはそれらも入っています。

アプリの「JSONをコピー」では、音のある素材に **`silences`**（話していない・音がない区間、`[[開始, 終了], ...]` 秒、-40dB 未満が 0.6 秒以上）
も付きます。無音カットやテロップのタイミング合わせに使えます（読み込み時は無視されます）。

BGM の素材には **`beats`**（`{ "bpm": 120, "times": [拍の時刻（素材の中の秒）...], "bar": 4, "first": 最初の小節頭の番号 }`）が付きます。
アプリが自動で調べたもの（かなでるで作った曲は曲データから正確に）。切れ目や文字の出るタイミングを拍に合わせるときの目安に使えます。
タイムラインでの時刻は `audio.start + (拍の時刻 - audio.in)`。

## Clip（メイントラックの動画・写真）

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `media` | — | 素材の ID |
| `in` / `out` | 0 / 素材の長さ | 使う範囲（素材の中の時刻）。写真は `out - in` が表示秒数（既定 3 秒） |
| `speed` | 1 | 再生速度（0.25〜4）。タイムライン上の長さは `(out - in) / speed` |
| `volume` | 1 | このクリップの音量（0 でミュート、2 で 200%） |
| `voice` | false | true で声を聞きやすく（低いノイズを切る・こもりを減らす・声の輪郭を出す・大きさを一定に・話していない所の雑音を下げる）。ワイプ（overlays）にも使える |
| `duck` | なし | 0〜1。セリフ（dialogue）や声の間だけ、このクリップの音をこの倍率に下げる（ゲーム実況のゲーム音など。0.3 くらい）。ワイプ（overlays）にも使える |
| `fit` | `"cover"` | `cover` 画面いっぱい（はみ出しは切る）／ `contain` 全体を表示 |
| `fill` | なし | `contain` のときの余白：`"blur"` で同じ映像をぼかして埋める（横長の動画を縦長の画面に入れるときなど）。省略すると背景色 |
| `zoom` | 1 | 追加の拡大率 |
| `x` / `y` | 0 | 位置のずらし（画面幅・高さに対する割合、-0.5〜0.5 程度） |
| `kenburns` | 写真は true | ゆっくりズームイン |
| `filter` | `{brightness:1, contrast:1, saturation:1}` | 色調整（1 が元のまま、saturation 0 でモノクロ）。`temp`（-1〜1）で色温度（+ であたたかく、- でつめたく） |
| `look` / `lookAmount` | なし / 1 | ルック（フィルター）と強さ 0〜1：`vivid` あざやか / `cinematic` シネマ / `film` フィルム / `warm` あたたかい / `cool` クール / `pastel` パステル / `skin` 美肌 / `food` おいしそう / `retro` レトロ / `dream` ドリーミー / `night` 夜景 / `cyber` サイバー / `fade` 淡い / `sepia` セピア / `mono` モノクロ / `noir` 硬いモノクロ |
| `transition` | `{type:"none", duration:0.5}` | **このクリップの始まり**の切り替え効果 |
| `cutout` | なし | 切り抜き（下の「切り抜き」）。`"bg": "blur"` で背景を元映像のぼかしに、省略すると背景色 |

`transition.type`：

- `none` … なし（カット）
- `fade` … クロスフェード（前のクリップと duration 秒重なる）
- `black` / `white` … 黒・白を経由してフェード（重ならない）。先頭クリップなら黒/白からのフェードイン
- `slide` / `wipe` / `zoom` … スライド・ワイプ・ズーム（重なる）
- `flip` / `cube` … 3D フリップ（カードが裏返る）/ 3D キューブ（立方体が回る）（重なる）

重なる効果を使うと、そのぶん動画全体が短くなります。

## Text（テロップ・字幕）

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `text` | — | 文字。`\n` で改行。画面幅の 90% を超えると自動で折り返し（句読点・閉じかっこは行の頭に来ない） |
| `maxWidth` | 0.9 | 折り返す幅（画面の幅に対する割合） |
| `fit` | なし | はみ出すとき文字を小さくして 1 行に収める（`true` で 0.75 倍まで、数字で下限の倍率）。それでも入らなければ同じくらいの長さの行に分ける |
| `start` / `end` | — | 表示する時刻（動画全体の中での秒） |
| `style` | `"telop"` | 下の表のスタイル名。指定すると色・書体などの既定値がまとめて入る |
| `x` / `y` | 0.5 / 0.8 | 文字の中心の位置（左上が 0,0 / 右下が 1,1） |
| `size` | スタイルによる | 文字の高さ（画面の短い辺に対する割合。0.075 ≒ 1080px 幅で 81px） |
| `font` | `gothic` | `gothic`（太ゴシック）/ `rounded`（丸ゴシック）/ `mincho`（明朝） |
| `color` | `#ffffff` | 文字色 |
| `stroke` / `strokeWidth` | スタイルによる | ふちの色と太さ（文字サイズに対する割合、0.15〜0.25 が目安。`null` でなし） |
| `bg` | `null` | 背景の帯の色（例 `"rgba(0,0,0,0.6)"`） |
| `shadow` | false | ぼかし影 |
| `anim` | `pop` | 出かた：`none` / `fade` / `pop` / `slide` / `zoom` / `stamp`（ドン！）/ `drop`（落ちて弾む）/ `typewriter`、1 文字ずつ：`charpop` / `charzoom` / `charfade` / `charrise` / `chardrop` / `charspin` / `charflip` / `charslide` / `scramble`（解読） |
| `exit` | `fade`（anim がなしなら `none`） | 消えかた：`none` / `fade` / `pop`（縮む）/ `zoom`（広がる）/ `slide`（下へ）、1 文字ずつ：`charfade` / `charzoom` / `chardrop` / `charrise` |
| `loop` | `none` | ずっと続く動き：`pulse` / `float` / `swing` / `shake` / `blink`、1 文字ずつ：`wave` / `bounce` / `jitter` / `rainbow` |
| `charDelay` / `charDur` / `charOrder` | 自動 / 0.45 / `start` | 1 文字ずつの間隔（秒）・1 文字の動きの長さ（秒）・順番（`start` / `end` / `center` / `edges` / `random`） |
| `spacing` / `lineHeight` | 0 / 1.28 | 字間（文字の大きさに対する割合）・行間（倍率） |
| `karaoke` | なし | カラオケ風に色を塗り替える：`true` か `{ "color": "#ffe14d", "dur": 秒, "delay": 秒 }` |
| `opacity` / `rotation` / `scale` | 1 / 0 / 1 | 不透明度・回転（度）・拡大率 |
| `strokes` | なし | 追加のふち `[{ "color": "#111", "width": 0.24 }]`（二重・三重ふち。太い順に重なる） |
| `glow` | なし | 光彩 `{ "color": "#ff2bd6", "size": 0.5 }`（size は文字の大きさに対する割合） |
| `extrude` | なし | 立体文字 `{ "depth": 0.12, "color": "#333", "angle": 135 }`（angle は奥へ伸びる向き、度） |
| `rx` / `ry` / `perspective` | 0 / 0 / 1.2 | 3D 回転（下の「3D」） |
| `to` / `keys` / `ease` | なし | 動き（下の「動き」を参照） |
| `atEnd` | false | true なら、メインの映像（clips）の終わりに合わせて出す（長さ = end - start のまま。最後のクレジットなど）。セリフの字幕と重なるときは話し終わってから出し、時間が足りなければ画面の上に出す |

`color`・`bg`・図形の `fill` は単色のほか、グラデーションも使えます：
`"gradient:gold"`（`gold` / `silver` / `rainbow` / `sunset` / `ocean` / `sakura` / `neon`）、
または `{ "colors": ["#ff4f8b", "#ffb84f"], "angle": 0 }`（angle 0 で左→右、90 で上→下）。

スタイル：`telop`（白文字＋黒ふち）、`yellow`（黄色の強調）、`subtitle`（半透明の帯の字幕）、`title`（大きいタイトル）、
`pop`（丸ゴシック＋ピンクふち）、`elegant`（明朝＋影）、`label`（黄色い帯ラベル）、
`gold`（金色・立体）、`neon`（ネオン）、`rainbow`（虹色）、`pop3d`（黄色の立体）、`double`（二重ふち）。

## Shape（図形）

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `kind` | `round` | `rect` 四角 / `round` 角丸 / `circle` 丸 / `ring` 輪 / `triangle` / `star` / `heart` / `arrow` 右向き矢印 / `line` / `bubble` 吹き出し / `burst` ギザギザ / `check` |
| `start` / `end` | — | 表示する時刻 |
| `x` / `y` | 0.5 | 中心の位置（画面の割合） |
| `w` / `h` | 形による | 幅・高さ（**画面の短い辺**に対する割合。`w:0.3, h:0.3` はどの比率でも正円・正方形） |
| `rotation` | 0 | 回転（度）。矢印の向きはこれで変える（90 で下向き） |
| `fill` | `#ff7a3d` | 塗り（`null` で塗りなし） |
| `stroke` / `strokeWidth` | なし / 0.01 | ふちの色と太さ（短い辺に対する割合）。`ring`・`check` は線の色・太さ |
| `radius` | 0.3 | `round` の角の丸み（0〜0.5） |
| `opacity` | 1 | 不透明度 |
| `shadow` | false | 影 |
| `anim` | `pop` | 出かた：`none` / `fade` / `pop` / `slide` / `spin` / `wipe`（左から描かれる） |
| `loop` | `none` | 表示中ずっと続く動き：`pulse` 鼓動 / `float` ふわふわ / `spin` 回転 / `blink` 点滅 / `shake` ゆれる |
| `scale` / `rx` / `ry` | 1 / 0 / 0 | 拡大率・3D 回転 |
| `to` / `keys` / `ease` | なし | 動き（下を参照） |

## Overlay（重ねた映像・写真 / ワイプ・PiP）

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `media` | — | 素材の ID（動画・写真） |
| `start` | 0 | 表示し始める時刻（動画全体の中での秒） |
| `in` / `out` | 0 / 素材の長さ | 使う範囲（写真は `out - in` が表示秒数）。表示の終わり = `start + (out - in) / speed` |
| `speed` / `volume` | 1 / 1 | 再生速度・音量（動画の音も鳴る） |
| `duck` | なし | 0〜1。セリフの間だけ音をこの倍率に下げる（Clip と同じ） |
| `x` / `y` | 0.72 / 0.28 | 中心の位置 |
| `w` | 0.42 | 幅（画面の短い辺に対する割合）。高さは素材の縦横比から決まる |
| `h` | なし | 枠の高さ（短い辺に対する割合）。指定すると枠の形が決まり、素材は枠いっぱいに切り取られる（画面分割のマスなど） |
| `panX` / `panY` | 0 | `h` があるとき、枠からはみ出す素材のどこを見せるか（-0.5〜0.5。+ で右・下側） |
| `mask` | `round` | `none` 四角 / `round` 角丸 / `circle` 丸（丸は正円に切り取る） |
| `radius` | 0.08 | 角丸の丸み |
| `border` / `borderColor` | 0.006 / `#fff` | ふち（短い辺に対する割合）と色 |
| `shadow` | true | 影（切り抜き時は人物の輪郭に沿った影） |
| `rotation` / `opacity` / `scale` / `rx` / `ry` | | 回転・不透明度・拡大率・3D |
| `anim` / `loop` | `pop` / `none` | 出かた・続く動き（図形と同じ） |
| `keys` / `to` / `ease` | なし | 動き |
| `cutout` | なし | 切り抜き（下を参照） |

## Motion（Motion Prompt の要素）

[Motion Prompt](https://github.com/showheyohtaki/motion-prompt)（MIT License © 2026 Shohei Ohtaki）の 120 個の「名前つきの動き」を、
番号を書くだけでそのまま使えます（コードは `editor/lib/motion-prompt/` に同梱）。
各要素は「時刻 u だけで絵が決まる Canvas 2D の関数」なので、見本と同じ動き・同じタイミングで描かれます。

| 番号 | パック | 内容 |
| --- | --- | --- |
| #001–024 | `motion` | モーショングラフィックスの動き（ポップイン、タイプライター、カウントアップ、モーフィング、グリッチ…） |
| #025–048 | `camera` | カメラワークと切り替え（ドリー、オービット、ホイップパン、スマッシュカット…） |
| #049–072 | `ui` | UI パーツ（トースト、モーダル、スケルトン…） |
| #073–096 | `lp` | LP・Web サイトの演出（パララックス、スクロール連動…） |
| #097–120 | `photo` | 写真の表現・光と画風（ゴールデンアワー、ボケ…） |

```jsonc
{ "ref": "007", "start": 1, "end": 5, "y": 0.4, "w": 0.9, "mode": "hold", "hold": 2.5, "transparent": true }
```

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `ref` | — | 要素の番号（`"012"`、`"#012"`、`12` どれでも） |
| `start` / `end` | — | 表示する時刻（動画全体の中での秒） |
| `mode` | `loop` | `loop` くり返す / `once` 1周だけ（最後の絵で止まる） / `hold` 要素の中の `hold` 秒で止める / `still` `hold` 秒の静止画 |
| `hold` | 1周の半分 | `hold` / `still` で止める位置（**要素の中の秒**）。登場が終わって落ち着いた瞬間を選ぶ（仕様の時間から読む） |
| `speed` | 1 | 速さ（2 で倍速） |
| `offset` | 0 | 要素の中のどこから始めるか（秒） |
| `x` / `y` / `w` | 0.5 / 0.5 / 1 | 中心の位置、カードの幅（**画面の幅**に対する割合。カードは横長 539×208） |
| `cover` | false | true でカードを画面いっぱいに広げる（はみ出しは切れる） |
| `transparent` | false | true でカードの背景（全面の塗り）を描かず、下の映像を見せる |
| `colors` | なし | パレットの差し替え `{ "navy": "#000000", "blue": "#ff4f8b" }`（キーはパックごと。一部の色だけ変わる要素もある） |
| `opacity` / `rotation` / `scale` / `rx` / `ry` | | 不透明度・回転・拡大率・3D |
| `anim` / `keys` / `ease` | `none` / なし | 出かた・キーフレーム（ほかの要素と同じ） |

- 要素の中の文字・数字はサンプルです。言葉を変えたいときは、透明にした要素の上に `texts` を重ねてください。
- 一覧・仕様は `node editor/tools/motion-catalog.mjs list | search 言葉 | get 番号`（仕様・1周の秒数・パレットのキーが出る）。
- 見本：`https://showheyohtaki.github.io/motion-prompt/#番号`

## 切り抜き（cutout）

clips・overlays に付けられます。

```jsonc
{ "mode": "person" }                                          // AI で人物だけ残す
{ "mode": "object", "x": 0.55, "y": 0.6 }                      // AI で、素材の中の (x, y) にある物を残す
{ "mode": "chroma", "color": "#00b140", "tolerance": 0.3, "softness": 0.1 }   // グリーンバック
{ "mode": "person", "invert": true }                          // 反転（人物を消して背景を残す）
```

- `person` / `object` は MediaPipe（Google）の AI モデルを端末内で動かします（初回のみ読み込みに数秒）。
- `object` の動画は、毎コマ同じ位置にある物を切り抜きます。大きく動く物は外れることがあります。
- clips の切り抜きでは `"bg": "blur"` で背景を元映像のぼかしにできます（省略時は `background` の色）。
  別の映像の上に人物を重ねるには、背景を clips に、人物を overlays（`mask: "none"`）に置いて切り抜きます。

## 3D（rx / ry）

テキスト・図形・重ねた映像は、遠近感つきで 3D 回転できます。

- `ry`：縦軸まわり（左右を向く）。180 で裏返り、裏面は鏡写しで表示されます（コインのように回せる）
- `rx`：横軸まわり（前後に倒れる）。正の値で上側が奥へ
- `perspective`：遠近の強さ（既定 1.2。小さいほど強い）

`keys` で角度を変えれば、3D で回り込んで登場する・くるっと回転する、などの動きになります。

```json
{ "type": "confetti", "start": 3, "end": 6, "intensity": 0.6 }
```

| type | かかる層 | 内容 |
| --- | --- | --- |
| `blur` | 映像 | ぼかし |
| `shake` | 映像 | 手ぶれ・カメラの揺れ |
| `zoompulse` | 映像 | 1秒に2回、ドンと拡大する |
| `glitch` | 映像 | ノイズ・ずれ（ときどき） |
| `rgbsplit` | 映像 | 赤と青緑がずれる |
| `mono` | 映像 | モノクロ（intensity で度合い） |
| `vignette` | 映像 | 周辺を暗く |
| `grain` | 映像 | フィルムの粒子 |
| `letterbox` | 映像 | 上下の黒帯（シネマ風） |
| `speedlines` | ワイプ・図形の上（文字の下） | 漫画の集中線。`params`：`cx` / `cy` 中心、`hole` 真ん中の空き、`count` 線の数、`color` 色 |
| `flash` | 一番上 | 白く光って消える（短めに 0.3〜0.8 秒） |
| `confetti` / `snow` / `sparkle` / `hearts` | 一番上 | 紙吹雪 / 雪 / キラキラ / 昇るハート |

`intensity` は 0〜1（既定 0.6）。始まりと終わりは 0.15 秒でなめらかに切り替わります。

## 動き（keys / to）

Text・Shape・Overlay は **キーフレーム** `keys` で自由に動かせます。
`t` は **その要素の表示開始からの秒**。書いていない項目は前のキーの値を引き継ぎ、キーとキーの間はなめらかにつながります。
動かせる項目：`x`, `y`, `w`, `h`, `size`, `rotation`, `opacity`, `scale`, `rx`, `ry`。

```json
{ "kind": "circle", "start": 1, "end": 5, "x": 0.2, "y": 0.5, "w": 0.2, "h": 0.2,
  "keys": [
    { "t": 0,   "x": 0.2, "scale": 0 },
    { "t": 0.5, "scale": 1, "ease": "back" },
    { "t": 2,   "x": 0.8, "y": 0.3 },
    { "t": 3.5, "y": 0.7, "ry": 180, "ease": "linear" }
  ] }
```

各キーの `ease` は「前のキーからそのキーまで」の変化の仕方です。

簡単な動きだけなら `to` に「表示の終わりの時点の値」を書く省略形も使えます（`keys` があればそちらが優先）。

```json
{ "kind": "arrow", "start": 1, "end": 3, "x": 0.1, "y": 0.7, "w": 0.4, "h": 0.12, "to": { "x": 0.6 }, "ease": "out" }
{ "text": "ドーン", "start": 2, "end": 4, "size": 0.05, "to": { "size": 0.12, "rotation": -8 }, "ease": "back" }
```

`ease`：`linear`（一定）/ `ease`（ゆっくり→速く→ゆっくり、既定）/ `out`（速く始まって止まる）/ `in`（だんだん速く）/ `back`（行き過ぎて戻る）。
いくつかの区間に分けて別々の `to` を付けると、折れ線のような複雑な動きも作れます。

## Audio（BGM・効果音）

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `media` | — | 素材の ID（動画ファイルを指定すると、その音声だけを使う） |
| `start` | 0 | 鳴り始める時刻（動画全体の中での秒） |
| `in` / `out` | 0 / 素材の長さ | 使う範囲 |
| `volume` | 0.6 | 音量（1 が元のまま） |
| `fadeIn` / `fadeOut` | 0 / 1 | フェード秒数 |
| `loop` | false | true なら動画の最後までくり返す |
| `duck` | なし | 0〜1。動画の中で話している間だけ、音量をこの倍率に下げる（自動ダッキング。BGM なら 0.3 くらい）。セリフの音声にも効く |
| `end` | なし | `out` の代わりに、終わる時刻（動画全体の中での秒。`"@end"` などの参照も可）で長さを決める |
| `compose` | なし | `{ "style": "kawaii", "seconds": 30 または "@end", "seed": 1, "energy": 0.6 }` と書くと、その長さにぴったりの BGM をかなでるのエンジンで作曲する（素材ファイル不要。スタイル：lofi / pop / edm / cinematic / wafu / rock / jazz / ballad / funk / ambient / trap / corporate / kawaii / epic / tension / comedy / acoustic） |
| `speaker` | なし | セリフの音声のしるし（話者 ID）。立ち絵の口パクと BGM のダッキングに使う。dialogue から作ると自動で付く |

## 例：ショート動画（テロップ＋BGM）

```json
{
  "name": "カフェ巡り",
  "width": 1080, "height": 1920, "fps": 30, "fadeOut": 0.8,
  "media": {
    "a": { "name": "IMG_0001.MOV" },
    "b": { "name": "IMG_0002.MOV" },
    "p": { "name": "IMG_0003.JPG" },
    "bgm": { "name": "music.mp3" }
  },
  "clips": [
    { "media": "a", "in": 1.2, "out": 4.0, "transition": { "type": "black", "duration": 0.6 } },
    { "media": "p", "in": 0, "out": 2.5, "transition": { "type": "fade", "duration": 0.4 } },
    { "media": "b", "in": 0.5, "out": 6.0, "speed": 1.5, "volume": 0.4 }
  ],
  "texts": [
    { "text": "休日のカフェ巡り☕", "start": 0.3, "end": 2.6, "style": "title", "y": 0.42, "anim": "fade" },
    { "text": "1軒目は駅前のお店", "start": 2.6, "end": 5.0, "style": "telop", "y": 0.8 },
    { "text": "ラテアートかわいい！", "start": 5.0, "end": 8.0, "style": "yellow", "y": 0.2, "anim": "pop" }
  ],
  "audios": [
    { "media": "bgm", "start": 0, "volume": 0.35, "fadeIn": 0.5, "fadeOut": 1.5, "loop": true }
  ]
}
```

## Claude と一緒に作る流れ

1. つなぐに素材を入れて、ざっくり並べる（素材は端末から出さなくてよい）
2. 「…」→「JSONをコピー」と「コマ一覧の画像」を Claude に送る
   - JSON：素材名・長さ・今の編集内容・無音区間
   - コマ一覧：素材を数秒おきに並べた時刻つきの画像（映像の中身が伝わる）
3. 「無音をカットしてテンポよく」「この内容でテロップを付けて」「最後に紙吹雪」「冒頭を Motion Prompt の #005 に」などと頼む
4. 返ってきた JSON を「JSONを貼り付け」で反映 → 確認・微調整 → 書き出し

## コマンドで書き出す（PC・Claude 向け）

ブラウザと同じ描画エンジンを、ヘッドレス Chromium（Playwright）で動かして書き出します。

```sh
node editor/tools/validate.mjs project.json                                # JSON のチェック（書き間違いを日本語で指摘）
node editor/tools/motion-catalog.mjs search 文字 登場                        # Motion Prompt の要素を探す（get 番号 で仕様）
node editor/tools/render.mjs project.json 素材フォルダ out.mp4            # 動画
node editor/tools/render.mjs project.json 素材フォルダ still.png --still 3 # 3秒地点の静止画（構図の確認）
node editor/tools/render.mjs project.json 素材フォルダ sheet.png --sheet 16 # 全体を16コマに分けた一覧（動きの確認）
# オプション: --short 720|1080|1440|2160  --quality standard|high|max  --force（エラーがあっても書き出す）
#           --bake baked.json（セリフを展開した JSON と音声を保存。アプリで開くとき用）  --voicevox URL（VOICEVOX ENGINE の場所）
```

render.mjs は書き出し前に自動でチェックし、エラーがあれば止まります。アプリの「JSONを貼り付け」でも同じチェックが働きます。

Chromium が H.264 に対応していない環境では VP9/Opus で書き出され、ffmpeg があれば自動で H.264/AAC の MP4 に変換されます。

## ジェネレーター（gens）— コードで描く映像

素材を使わず、計算だけで描く映像です。`x, y` は中心、`w, h` は画面に対する割合（既定は全画面）。

```jsonc
{ "type": "particletext", "start": 0, "end": 6, "params": { "text": "TSUNAGU", "size": 0.3 },
  "x": 0.5, "y": 0.5, "w": 1, "h": 1,
  "z": "mid",            // back（映像の後ろ）/ mid（映像の上）/ top（文字の上）
  "blend": "add",        // normal / add / screen / multiply / overlay / lighten …
  "palette": "neon",     // または "colors": ["#ff7a3d", "#4c86ff"]
  "seed": 3, "speed": 1, "opacity": 1,
  "mask": { "text": "流体", "size": 0.5 },     // 文字（または shape: circle/round）の内側だけ見せる
  "react": { "src": "kick", "prop": "scale", "amount": 0.12 },   // 音に反応（kick/bass/mid/high/level）
  "keys": [ ... ], "anim": "fade" }
```

| 分類 | type | 主な params |
| --- | --- | --- |
| 主役級 | `attractor`（カオス） | kind（lorenz/aizawa/thomas/halvorsen/dadras/rossler/chen）drawDur rotate tilt zoom glow colorBy |
| | `galaxy`（銀河の衝突） | count speed mass distance tilt zoom glow stars |
| | `fluid`（流体・インク） | text（文字から始める）textSize hold emitters force swirl fade bright shade |
| | `fractal`（3D フラクタル） | kind（mandelbulb/mandelbox/julia）power morph rotate tilt zoom detail |
| 文字 | `particletext`（粒子の文字） | text font size count inDur outDur swirl glow mode（assemble/burst/rain）colorBy |
| | `text3d`（立体の文字） | text font depth camera（dolly/orbit/rise/flyby/still）camDur reflect emissive zoom |
| 音の可視化 | `spectrum` `wave` `radial` | style bars mirror … （動画の音のミックスに合わせて動く） |
| | `pianoroll` | song（かなでるの曲 JSON）または media（生成した曲の ID）window playhead offset |
| 背景 | `aurora` `stars` `plexus` `grid` | soft dark / count warp / count reach / speed sun |
| アルゴリズム | `sort` `life` `maze` `mandelbrot` `pendulum` `epicycles` `boids` `raytrace` `voronoi` `flow` `tree` `hilbert` | speed ほか |
| 実況用ゲーム | `race`（ビー玉レース） | n（玉の数 2〜8）names colors sections（区間の数）hold（スタートまでの秒）title panel labels align。結果は `seed` で決まる。出来事は `node editor/tools/race.mjs` |
| | `panels`（並べて同時に動かす） | items（種類の一覧。`{ "type": ..., "params": ..., "label": ... }` も可）cols gap labels stagger |
| グラフ | `chart` | kind（bar/line/area/pie/hbar）data labels title unit highlight growDur stagger showValues max |

配色（palette）：fire ocean neon sunset aurora candy ember ice mono gold forest duo。

## 仕上げのエフェクト（GPU）

`effects` に次の type が増えました。`intensity` が強さ、`params` に細かい設定、`"on": "video"` で映像だけ（文字や図形を除く）にかけ、
`"react": { "src": "kick", "amount": 1 }` で音に合わせて強さが変わります。
`"beat": { "bpm": 120, "phase": 0.52, "every": 1 }` で BGM の拍に合わせて脈打ちます（phase は拍の時刻（動画全体の秒）、every は何拍ごと。
ズーム鼓動・フラッシュは拍ごとに動き、そのほかの効果は拍の瞬間に強くなる）。`camera` 以外のすべての効果に使えます。

`bloom`（光のにじみ：threshold radius）`grade`（色あい：preset = cinematic / warm / cool / vivid / fade / noir / dream / cyber / sepia）
`chroma` `lens` `zoomblur` `dirblur`（angle）`tiltshift`（focus band）`shockwave`（cx cy。区間の長さで広がる）`ripple` `godrays`（cx cy）
`lightleak` `scanlines` `vhs` `halftone` `pixelate` `kaleido`（sides）`mirror` `edge`（color）`duotone`（colorA colorB）`hue` `posterize` `invert` `sharpen`
`camera`（カメラワーク：`keys` で `scale`（ズーム）`x` `y`（移動）`rotation` を動かす。カメラが動く向きなので、`x` を増やすと絵は左へ、`y` を増やすと絵は上へ流れる。
はみ出した所は鏡写しで埋まる。例 `"keys": [{ "t": 0, "scale": 1 }, { "t": 3, "scale": 1.3, "rotation": 5 }]`。キーは `{ "t": 秒, ... }` の形で書く）

## テキストの追加機能

- `"count": { "from": 0, "to": 12800, "dur": 2, "decimals": 0 }`：数字が増えていく。`text` の `{n}` が数字に置き換わる（例 `"売上 {n} 万円"`）
- `"anim": "typewriter"` に `"typeSpeed": 14`（1 秒あたりの文字数）と `"cursor": true`（カーソル）
- ロゴやタイトルを 1 文字ずつ動かすときも、文字を分けて置く必要はありません。1 つのテキストのまま
  `{ "text": "TSUNAGU", "anim": "charzoom", "exit": "chardrop", "charOrder": "center", "spacing": 0.08 }` のように書きます
- `animOut`（古い書き方）は `exit` に置き換わりました（`true` = `fade`、`false` = `none` として読みます）
- `"align": "left" | "right"`、`"font": "mono"`（等幅）/ `"thin"`（細字）
- `"cap": true`：「字幕（台本から）」で作った字幕の印。作り直すとき、この印のついたものを置き換える

## 話す動画の自動化（アプリの機能）

- **無音カット**：クリップを選んで「無音カット」。話していない間を見つけてカットし、文字・図形・効果・音の時刻も詰める。
  声と無音の境目は素材ごとに自動で決める（静かな所と大きな所の差から）。JSON の `media.silences` は書き出し時の目安（-40dB 未満が 0.6 秒以上）
- **字幕（台本から）**：何も選んでいないときの「字幕」。台本を貼ると、字幕の長さに区切って声の切れ目に合わせて並べる（`cap: true` の文字として入る）
- **声の大きさをそろえる**：クリップの「音量」から。話している所の大きさがそろうように各クリップの `volume` を決める

## テンプレート（アプリの機能）

「テンプレート」から、オープニング（シンプル・ポップ・シネマ・ネオン・カウントダウン）、名前・テロップ（名前と肩書き・速報テロップ・吹き出し・ポイント）、
区切り（チャプター・場面転換）、強調（ドン!・ガーン・ひらめき）、エンドカード（ご視聴ありがとう・フォローしてね）を、文字を入れて再生ヘッドの位置に入れられる。
中身はふつうの texts / shapes / effects / audios（効果音）で、同じ **`group`**（文字列）が付く。

- `group` が同じ要素は、タイムラインでどれかを動かすと一緒に動く。選んだときの「まとめて削除」「グループ解除」
- テキストの **`anchor`**：`"left"` で x が文字のかたまりの左端、`"right"` で右端（既定は真ん中）。名前テロップなど、左をそろえたいときに `align: "left"` と一緒に使う

## 見た目と素材（アプリの機能）

- クリップの「フィルター・色」：ルックを今のコマの見本から選ぶ・強さ・明るさ・コントラスト・彩度・色温度。「全部のクリップを同じ色にする」
- クリップの「表示」：全体を表示のとき、余白をぼかした映像で埋める（`fill: "blur"`）
- クリップの「フリーズ」：再生ヘッドのコマを写真にして、そこで 2 秒止める（写真のクリップが入る）
- 「スタンプ」：ことばのスタンプ（えっ!? / www / 最高! など、動き付き）と絵文字。中身はテキストなので、ふつうの文字と同じように編集できる
- 「画面分割」：左右・上下・4分割・上1下2・縦3・横3。マスは `h` 付きのワイプ（overlays）として入る。1 つ目のマスに今のクリップを使える（そのときは元の音だけが鳴るように、マスの音量は 0）
- 書き出す・メニュー：「今のコマを画像で保存」（書き出しと同じ見た目の PNG。サムネイル作りに）

## 音楽に合わせる編集（アプリの機能）

- BGM を入れると、自動でビート（拍）を調べて、タイムラインの目盛りに拍（小さい印）と小節の頭（大きい印）を出す。ブロックの端は拍に吸い付く
- 音のブロックの「ビート」：テンポの手直し（半分・倍）、全クリップの切れ目を拍に合わせる（毎拍・2拍・1小節・2小節）、拍に合わせた効果
- クリップの「ビート」：クリップを拍ごとに分割、切れ目を拍に合わせる

## 音：かなでるのエンジンで作る（素材ファイル不要）

```jsonc
"audios": [
  { "song": { ...かなでるの曲 JSON... }, "start": 0, "volume": 0.5 },      // BGM をその場で合成
  { "sfx": { "preset": "whoosh", "length": 1.2 }, "start": 3.2, "volume": 0.6 }   // 効果音
]
```

`media` に `{ "bgm": { "gen": { "song": {...} } } }` と書いて `audios` から `"media": "bgm"` で参照してもかまいません（`pianoroll` から参照できます）。
曲の形式・効果音プリセットは [../daw/FORMAT.md](../daw/FORMAT.md)。動画の長さに合う曲は `node daw/tools/compose.mjs --style corporate --seconds 45 out.json` で作れます。

- 効果音の自動付け：`node editor/tools/autosfx.mjs project.json out.json`（文字や図形の出現・切り替え・エフェクトに合わせて `audios` に追加。アプリでは「音楽・音」→「効果音を自動で付ける」）
- モーションブラー：プロジェクトに `"motionBlur": 8`（1 コマを 8 回に刻んで重ねる。0 でなし）

「音楽・音 → 効果音を自動で付ける」では、標準・字幕と実況向け・ゲーム向けの3通りから選べます。CLI でも `--style standard`（既定）、`--style caption`、`--style game` を指定できます。自動で付けた音だけを置き換えます。

```sh
node editor/tools/autosfx.mjs project.json out.json --style game --volume 0.4
```

[新着6音の作例](examples/se.json) は外部素材なしで書き出せます。

```sh
node editor/tools/render.mjs editor/examples/se.json editor/examples se.mp4 --short 720
```

作例：`examples/showreel.json`（素材ゼロ。映像・曲・効果音すべてこの JSON だけで作れる。`node editor/tools/render.mjs editor/examples/showreel.json 空のフォルダ out.mp4`）

## セリフと立ち絵（VOICEVOX）

ずんだもん・四国めたんなどの VOICEVOX の声で、セリフを JSON に書くだけで
**音声・字幕・タイミング・立ち絵の口パク・クレジット表記** までそろいます（すべて無料）。

```sh
bash editor/tools/voicevox/setup.sh --accept-terms         # 最初に 1 回（VOICEVOX CORE を入れる。約 200MB・数秒）
node editor/tools/voice.mjs --list                          # 使える声の一覧
node editor/tools/render.mjs talk.json 素材フォルダ out.mp4  # セリフを音声にして書き出し（合成した音声はキャッシュされる）
```

VOICEVOX アプリ（または互換の ENGINE）が `http://127.0.0.1:50021` で動いていればそちらを優先して使います（`--voicevox URL` / 環境変数 `VOICEVOX_URL` で場所を指定）。

```jsonc
{
  "width": 1920, "height": 1080,
  "speakers": {
    "zunda": { "voicevox": { "character": "ずんだもん", "style": "ノーマル", "speed": 1.1 }, "color": "#3a9d2f" },
    "metan": { "voicevox": "四国めたん", "color": "#d63384" }
  },
  "dialogue": {
    "lines": [
      { "id": "hello", "speaker": "zunda", "text": "ずんだもんなのだ。" },
      { "speaker": "metan", "text": "四国めたんよ。", "style": "あまあま" }
    ]
  },
  "portraits": [
    { "speaker": "zunda", "builtin": { "color": "#8fd16a", "accessory": "leaf" }, "x": 0.86, "h": 0.5 },
    { "speaker": "metan", "builtin": { "color": "#f08bb4", "accessory": "ribbon" }, "x": 0.14, "h": 0.5, "flip": true }
  ],
  "texts": [ { "text": "見出し", "start": "@hello", "end": "@2.end", "style": "label", "y": 0.12 } ],
  "audios": [ { "compose": { "style": "kawaii", "seconds": "@end" }, "start": 0, "volume": 0.3, "duck": 0.45 } ]
}
```

### Speaker（speakers の中身）

| キー | 説明 |
| --- | --- |
| `voicevox` | 声。`"ずんだもん"`（ノーマル）/ スタイル ID の数字 / `{ "character", "style", "id", "speed", "pitch", "intonation", "volume", "pre", "post", "pause" }`（speed 話速 1.0・pitch 高さ 0・intonation 抑揚 1.0・volume 1.0・pre/post 前後の無音秒・pause 句読点の間の倍率） |
| `color` | 字幕のふちの色（話者ごとに色を変えると誰のセリフか分かる） |
| `volume` | セリフの音声の音量（既定 1） |
| `subtitle` | この人の字幕だけ変える Text の項目（例 `{ "y": 0.2 }`） |

### dialogue

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `lines` | — | セリフの配列（`dialogue` に配列をそのまま書いてもよい） |
| `start` | 0.3 | 最初のセリフの開始秒 |
| `gap` | 0.25 | セリフとセリフの間（秒） |
| `sentenceGap` | 0.12 | 1 つのセリフの中の文と文の間（秒） |
| `tail` | 1.0 | 最後のセリフのあとの余白。`"@end"` = 最後のセリフの終わり + tail |
| `split` | true | 「。！？」で文ごとに分けて合成し、字幕も文ごとに出す |
| `subtitles` | 自動 | `false` で字幕なし。Text の項目を書くと全員の字幕の見た目を変えられる（例 `{ "y": 0.9, "size": 0.05 }`）。`hold: false` で次のセリフまで字幕を残さない |
| `credit` | `"end"` | クレジット表記（「VOICEVOX:ずんだもん」）。`"end"` 最後のセリフのあとに少しだけ（半透明の板に載せて字幕の位置に）/ `"corner"` 最初から最後まで右上に小さく / `false` 動画内に出さない（説明欄に必ず書く） |
| `credits` | なし | クレジットに足す行（例 `["立ち絵：坂本アヒル", "BGM：〇〇"]`）。VOICEVOX のクレジットと一緒に出る |
| `creditSeconds` | 3 | `"end"` のとき、クレジットを出す秒数。最後のセリフのあとの余白（tail）が足りなければ、その分だけ動画が延びる（`"@end"` も延びる）。ゲームの録画など clips があるときは、映像の最後の 3 秒に出る |
| `creditStyle` | なし | クレジットの Text の項目を上書き（`start` / `end` で出す時刻も変えられる） |

### line（セリフ 1 行）

| キー | 説明 |
| --- | --- |
| `speaker` | 話者 ID（`speakers` のキー） |
| `text` | セリフ（字幕にもなる） |
| `read` | 読み（字幕と違う読ませ方をしたいとき。例 text `"AI"`・read `"エーアイ"`）。文の数が text と同じなら文ごとに対応 |
| `id` | 時刻の参照に使う名前（なければ 1 から始まる番号） |
| `style` / `styleId` | この行だけスタイルを変える（`"あまあま"` など / ID の数字） |
| `speed` `pitch` `intonation` `volume` `pre` `post` `pause` | この行だけ声の調子を変える |
| `at` | この行の開始時刻（秒か参照。例 `"@q.end+1.5"`）。以降の行はここから続く |
| `wait` / `gap` | この行の前に足す間 / この行のあとの間（既定 dialogue.gap） |
| `subtitle` | `false` で字幕なし、文字列なら字幕だけ差し替え |
| `subtitleStyle` | この行の字幕の Text の項目を上書き |
| `face` | 話している人の表情（下の「表情」）。次にその人が話すまで続く。書かない行ではふつうの顔に戻る |
| `pose` | 話している人のポーズ（下の「ポーズ」）。続き方は face と同じ |
| `action` | 話し始めの動き：`jump`（跳ねる）/ `shake`（左右に揺れる）/ `nod`（うなずく）/ `tremble`（震える）/ `zoom`（ぐっと大きく）/ `lean`（身を乗り出す） |
| `react` | ほかの人の反応：`{ "話者ID": "surprise" }` か `{ "話者ID": { "face": "shock", "pose": "mouth", "action": "jump", "delay": 0.3 } }` |
| `overlap` | true なら、`at` が前のセリフの途中でも重ねて話す（割り込み）。既定では前のセリフが終わるまで待つ（ずらしたときは △ で知らせる） |

### 時刻の参照（"@…"）

`start` / `end` などの時刻に、数字の代わりにセリフの時刻を書けます。セリフの長さが変わっても自動で合います。

| 書き方 | 意味 |
| --- | --- |
| `"@hello"` | セリフ hello の話し始め（`"@3"` なら 3 行目） |
| `"@hello.end"` | セリフ hello の話し終わり |
| `"@hello+0.5"` / `"@hello.end-0.2"` | 足し引き（秒） |
| `"@end"` | 動画の終わり（最後のセリフの終わり + tail） |
| `"@last"` | 最後のセリフ |

使える場所：texts / shapes / effects / gens / motions / portraits の `start`・`end`、overlays / audios の `start`・`end`、clips の `out`、audios の `compose.seconds`。
書き出し時に、何秒から何秒に誰が話すかの表が出ます（`node editor/tools/voice.mjs talk.json` でも確認できる）。

### Portrait（立ち絵）

| キー | 既定値 | 説明 |
| --- | --- | --- |
| `speaker` | — | この立ち絵の話者 ID（その人の音声に合わせて口が動く） |
| `builtin` | なし | 組み込みキャラ（画像なし）：`{ "color": "#8fd16a", "accessory": "leaf" \| "ears" \| "ribbon" \| "antenna" \| "none", "eyes": 色, "accent": おなかの色, "cheeks": false }` |
| `image` | なし | 立ち絵の画像の素材 ID（透過 PNG）。口を閉じた絵 |
| `mouth` | なし | 口の画像：`{ "open": 開いた口, "half": 半開き, "a" "i" "u" "e" "o": 母音ごと（あれば）, "closed": 閉じた口（layered のとき） }` |
| `blink` | なし | 目を閉じた画像（4 秒に 1 回くらい、まばたき） |
| `layered` | false | false：`mouth` / `blink` は全身の差し替え画像。true：体の画像の上に重ねるパーツ画像（同じ大きさの透過 PNG） |
| `psd` | なし | PSD の立ち絵の素材 ID（下の「PSD の立ち絵」）。`image` の代わりに使う |
| `crop` | なし | PSD の一部だけ出す：`"bust"`（胸から上。実況向き）/ `"face"`（顔）/ `[x0, y0, x1, y1]`（絵のある範囲に対する割合） |
| `face` | `"normal"` | ふだんの表情（下の「表情」） |
| `pose` | なし | ふだんのポーズ（下の「ポーズ」） |
| `cues` | なし | 時刻ごとの表情・ポーズ・動き：`[{ "at": 12.5, "face": "surprise", "pose": "point", "action": "jump" }]`（`at` は参照も可）。セリフの face / pose / action / react からも自動で作られる |
| `x` / `y` / `h` | 0.82 / 1 / 0.5 | 立ち絵の真ん中の横位置・足元の高さ・高さ（画面の高さに対する割合） |
| `start` / `end` | 0 / 最後のセリフまで | 表示する時刻（参照も可） |
| `flip` | `"auto"` | 左右反転。`"auto"`：絵の向き（`facing`）が分かれば、画面の真ん中を向くように反転する（左向きの絵を画面の左に置いたときなど）。`true` / `false` で固定 |
| `facing` | 自動 | 絵が向いている方向：`"left"`（画面の左向き）/ `"right"` / `"front"`（正面）。坂本アヒルさんのずんだもん・四国めたんは自動で `"left"`。ほかの絵は書いておくと `flip: "auto"` が効く |
| `anim` | `slide` | 出入り：`slide` / `fade` / `pop` / `none` |
| `talk` | `bounce` | 話し始めに小さく弾む（`none` でなし） |
| `idle` | true | 呼吸のようにわずかに揺れる |
| `dim` | 0.35 | ほかの人が話している間、これだけ暗くする（0 でなし） |
| `opacity` | 1 | 不透明度 |

口の形は VOICEVOX のモーラ（あ・い・う・え・お・ん）の時刻から決まります（素材の `lips`）。
自分で用意した音声（`audios` に `speaker` を付けたもの）は、音量から口の開き具合を決めます。

ずんだもん等の立ち絵画像は、それぞれの作者の利用規約に従ってください（このリポジトリには含めません）。

### 表情・ポーズ・動き

| 種類 | 名前 |
| --- | --- |
| 表情 `face` | `normal` `smile`（にっこり）`happy`（大よろこび）`surprise`（おどろき）`shock`（がーん）`angry`（むっ）`sad`（しょんぼり）`cry`（泣き）`troubled`（困り・汗）`panic`（あわあわ）`smug`（どや・にやり）`shy`（照れ）`doubt`（じとっ） |
| ポーズ `pose` | `normal` `point`（指さし）`point_up` `raise`（手を挙げる）`banzai` `think`（考える）`mouth`（口元に手）`fold`（腕組み）`hips`（腰に手）`mic` `hush`（ひそひそ）`chop` `palm`（手をかざす）`hold` |
| 動き `action` | `jump` `shake` `nod` `tremble` `zoom` `lean` |

立ち絵にない表情・ポーズは、近いもので代わりに表示するか、ふつうのままになります（組み込みキャラは表情だけ対応）。

### PSD の立ち絵

PSDTool 形式（フォルダ名の `*` は「どれか 1 つ」、`!` は「いつも表示」）の PSD をそのまま使えます。
口パク・まばたき・表情・ポーズは、レイヤー名から自動で割り当てます。
坂本アヒルさんの「ずんだもん立ち絵素材 V3.2」「四国めたん立ち絵素材 2.1」は、手で合わせた割り当て（プリセット）が入っています。

```sh
node editor/tools/tachie.mjs --accept-terms                       # ずんだもん・四国めたんの PSD を入手（~/.cache/tsunagu/tachie、セッションごとに 1 回）
node editor/tools/psd.mjs list zundamon.psd                       # レイヤーの木
node editor/tools/psd.mjs auto zundamon.psd                       # 自動の割り当て（口・まばたき・表情・ポーズ）
node editor/tools/psd.mjs sheet zundamon.psd 見本.png --zoom face  # 表情・口・ポーズ・各選択肢を並べた見本画像
```

```jsonc
"media": { "zunda": { "name": "zundamon.psd" }, "metan": { "name": "metan.psd" } },   // 素材フォルダになければ入手済みのものを使う
"portraits": [
  { "speaker": "a", "psd": "zunda", "crop": "bust", "x": 0.15, "h": 0.6 },
  { "speaker": "b", "psd": "metan", "crop": "bust", "x": 0.86, "h": 0.6 }
]
```

自動の割り当てが合わないときは、立ち絵に書いて上書きします（値は `"フォルダ/選択肢"` か `{ "フォルダ": "選択肢" }`。フォルダ名は後ろの部分だけでよい）：

| キー | 説明 |
| --- | --- |
| `parts` | いつもの見た目：`{ "眉": "基本眉", "右腕": "腰" }`。表示/非表示のレイヤーは `{ "記号など/汗": true }` |
| `mouth` | 口パク：`{ "closed": "口/むふ", "a": "口/ほあー", "i": …, "u": …, "e": …, "o": …, "half": …, "open": … }` |
| `blink` | まばたき：`"目/閉じ目"`（`false` でまばたきしない） |
| `faces` | 表情：`{ "smile": { "目": "にっこり", "口": "ほほえみ" }, "myface": { … } }`（自分の名前の表情も作れる） |
| `poses` | ポーズ：`{ "point": { "右腕": "指差し横" } }` |
| `rig` | `false` で自動の割り当てを使わない |
| `trim` | `false` で PSD の余白を切らない |

見つからないレイヤー名は、書き出しのときに △ で知らせます。
