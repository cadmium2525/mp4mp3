# かなでる 曲・効果音の形式（JSON）

「かなでる」の曲と効果音は、すべて 1 つの JSON で表せます。アプリの「…」→「JSON をコピー」で取り出し、
「JSON を貼り付け」で反映できるので、Claude などの AI に「サビを足して」「もっと明るく」と頼み、
返ってきた JSON をそのまま貼り付ける、という使い方ができます。

同じ JSON は PC からも同じエンジンで音にできます（ブラウザと Node で結果は完全に同じ）：

```sh
node daw/tools/render.mjs song.json out.wav --mp3 out.mp3 --sheet sheet.png --report --stems
node daw/tools/render.mjs sfx.json  sfx.wav  --sheet sfx.png --report
node daw/tools/analyze.mjs 参考曲.mp3 --sheet ref.png        # 手元の音声・動画を解析
node daw/tools/audition.mjs inst|sfx 一覧.png                 # プリセットの総点検
node daw/tools/transcribe.mjs 参考曲.mp3 --from 33 --bars 8   # 耳コピの下書き（拍子・和音・ベース・上の声部・ドラム譜）
node daw/tools/compare.mjs 参考曲.mp3 作った曲.wav --png 比較.png  # 元の曲との聞き比べ（数値と図）
```

### 参考曲を作り直すときの手順（「プリセット01」の再現で分かったこと）

1. `transcribe.mjs` で区間ごとにテンポ・**拍子**・ベース・ドラム・**和音と上の声部**を書き出す。
   拍子は自動で 3/4 か 4/4 を判定する（僅差のときはそう表示するので、`--sig 3/4` と `--sig 4/4` の両方で出して、
   リフが小節にきれいに収まる方を選ぶ）。拍子を取り違えると、リフの区切りも和音の位置も全部ずれる。
   楽譜があるなら楽譜がいちばん確か。耳コピの結果は「楽譜のどこが録音でどう鳴っているか」の確認に使う。
   パワーコードやベースだけ写すと、3 度・7 度（明るさ・切なさ）や、上で鳴り続けるアルペジオ・メロディーが抜けて
   「合っているのに気分が上がらない」曲になる。`和音` と `上声` の行を必ず使う。
2. 曲を組んで `render.mjs` で書き出し、`compare.mjs` で元の曲と比べる。
   帯域の差（「中低域を 5 dB 上げる」などの直し方つき）、1 秒ごとの大きさの起伏の相関、ずれている時間帯が出る。
3. 図（`--png`）で、和音の積み方・刻みの形・キックの太さを左右で見比べて直す。

例：`examples/japan2070_bgm.json`（ドキュメンタリー動画の BGM。10 トラック・7 つの場面に合わせた構成。`*.gen.mjs` はそれを作るスクリプト）。

## 時間の単位

曲の中の時間は **拍**（4 分音符 = 1）。4/4 拍子なら 1 小節 = 4 拍、`at: 16` は 5 小節目の頭。
効果音の中の時間は **秒**。

## 曲

```jsonc
{
  "name": "曲名",
  "bpm": 100,
  "sig": [4, 4],                 // 拍子
  "bars": 16,                    // 曲の長さ（省略すると最後の音まで）
  "key": "C major",              // メモ（表示用）
  "sends": {                     // 全トラック共有のリバーブ・ディレイ
    "reverb": { "size": 1.2, "decay": 2.2, "damp": 7000, "predelay": 0.025, "volume": 0 },
    "delay":  { "time": "1/8d", "feedback": 0.35, "tone": 4500, "volume": 0 }
  },
  "master": { "loudness": -14, "ceiling": -1, "fadeOut": 0, "fx": [ ... ] },
  "patterns": { "<名前>": Pattern, ... },   // 使い回す音符のまとまり
  "tracks": [ Track, ... ]
}
```

- `master.loudness`：仕上がりの音量（LUFS）。YouTube・配信は -14、BGM を控えめにするなら -20。`null` で調整しない。
- `master.ceiling`：トゥルーピークの上限（dBTP）。既定 -1。
- `master.fx`：省略時は「25Hz のローカット + ゆるいコンプ」。

## トラック

```jsonc
{
  "id": "keys",                 // 英数字の ID（サイドチェインや解析で使う）
  "name": "エレピ",
  "inst": "epiano",             // 楽器プリセット名（下の一覧）、または { "preset": "epiano", "amp": {"r": 1} }
  "type": "inst",               // inst（楽器）/ drums / sfx（効果音）。kit があれば drums
  "kit": "acoustic",            // ドラムキット（drums のとき）
  "volume": -3,                 // dB
  "pan": 0,                     // -1（左）〜 1（右）
  "sends": { "reverb": 0.2, "delay": 0.1 },
  "fx": [ Effect, ... ],
  "humanize": { "time": 0.01, "vel": 0.06 },   // 人間らしいずれ（秒・強さ）
  "swing": 0.15,                // 裏の 16 分を後ろにずらす（0〜0.5）
  "transpose": 0,               // 半音
  "strum": 0.02,                // 和音を下から順にずらして弾く（秒）
  "double": true,               // 重ね録り：同じフレーズを 2 回弾き直して左右に振る（ギターが厚くなる）。{ "width": 0.85, "time": 0.008 } で調整
  "mute": false, "solo": false,
  "auto": { "volume": [[0, -12], [16, 0]], "pan": [[0, -0.5], [8, 0.5]] },  // 拍ごとの変化（dB は volume に足される）
  "clips": [ Clip, ... ]
}
```

## クリップとパターン

```jsonc
{ "at": 0, "notes": [[0, "C4", 1, 0.8], [1, "Am9:3", 2, 0.6]], "len": 8 }
{ "at": 16, "pattern": "verse", "repeat": 2, "transpose": 2, "vel": 0.9 }
{ "at": 0, "len": 4, "grid": { "kick": "x...x...x...x...", "snare": "....x.......x..." }, "res": 0.25 }
{ "at": 12, "sfx": { "preset": "riser", "length": 0.8 }, "gain": -4 }     // 効果音トラック
```

- 音符：`[開始拍, 音, 長さ(拍), 強さ0〜1, 奏法]`。`{ "t", "n", "d", "v", "pm": true }` でも可。
  奏法 `"pm"` はブリッジミュート（手のひらで弦を押さえて「ズッ」と短く暗く刻む。エレキギター・ベース）。
- リフ記法（`steps`）：ギターの刻みやベースラインを 1 行で書ける。1 マス = `step` 拍（既定 0.5 = 8 分）。

  ```jsonc
  { "at": 0, "steps": "F2> F2_ F2_ F2_ G#2> - A#2 C3 | F5:2 - - - . . . .", "voicing": "pow", "pm": false }
  ```
  音名・和音記号 … 鳴らす ／ `-` … 前の音を 1 マスのばす ／ `.` … 休み ／ `|` … 区切り（無視）。
  後ろに付ける記号：`>` アクセント、`_` ブリッジミュート、`!` ミュートしない（`"pm": true` で全部ミュートのとき）。
  `voicing`：1 音を和音に広げる。`pow`（1・5・8 度＝パワーコード）`pow5` `oct` `pow8` `fifth`、または半音の配列 `[0, 7, 12]`。
  ピアノロールで開くと、ふつうの音符に広げて編集できる（保存すると音符として書き戻す）。
- 音：`"C4"`（C4 = MIDI 60）`"F#3"` `"Bb2"`、MIDI 番号、`["C4","E4","G4"]`、和音記号 `"Am9:3"`（ルートを 3 オクターブ目に積む）`"C/E:3"`（分数コード）。
  和音記号：`M m 7 M7 m7 mM7 m7b5 dim dim7 aug sus2 sus4 7sus4 6 m6 add9 madd9 9 M9 m9 11 m11 13 M13 m13 7b9 7#9 69 m69 5`（`5`・`pow` はパワーコード＝1・5・8 度）
- `pattern`：`patterns` に書いた音符を使う（`len` はパターンの長さ）。同じパターンを使うクリップはまとめて変わる。
- `repeat`：くり返し回数。`len`（拍）ごとにくり返す。
- ドラムの譜面（`grid`）：1 文字 = `res` 拍（既定 0.25 = 16 分）。`X` 強 / `x` 中 / `o` 弱 / `g` ゴースト / `.` `-` 休み / `|` 区切り（読みやすさ用、無視される）。

## 楽器プリセット（inst）

| 分類 | 名前 |
| --- | --- |
| ピアノ・キー | piano, softpiano, epiano（ローズ風）, organ, bellkeys, chordstab |
| マレット・ベル | marimba, vibraphone, glock, musicbox, kalimba, tubular, celesta |
| 弦・プラック | guitar, nylon, harp, koto, pluck（シンセ）, pizz |
| エレキギター | distgtr（歪み・リズム）, metalgtr（ハイゲインの刻み）, crunchgtr（軽い歪み）, cleangtr（クリーン）, leadgtr（伸びる単音・ビブラート） |
| パッド・ストリングス | pad, darkpad, airpad, strings, choir, choiroo, glasspad |
| ベース | subbass, synthbass, reese, bass808, fmbass, pluckbass, ebass（指弾き）, rockbass（ピック弾き） |
| リード・ブラス | sawlead, squarelead, softlead, chip（8bit）, flute, brass, supersaw, theremin, whistle（口笛）, voxlead, synthbrass, edmlead |
| オーケストラ・管楽器 | violin, cello, spiccato（短く刻む弦）, trumpet, horn, trombone, clarinet, oboe, sax, timpani, orchhit |
| 和楽器・民族楽器 | shakuhachi（尺八）, shamisen（三味線）, hichiriki（篳篥）, sitar（koto は「弦」にあります） |
| 追加 | キー：honkytonk, toypiano, harpsichord, clavinet, accordion, harmonica ／ マレット：steeldrum ／ パッド：bellpad, stringmachine, futurebass ／ ベース：acid（303 風）, wobble, upright, slapbass |

`lfo` に `"sync": "1/8"` を書くと、うねりが曲のテンポに合います（wobble・futurebass で使用）。

エレキギターは「弦の物理モデル（ピックアップの位置つき）→ ギターアンプ＋キャビネット（`amp`）」で鳴らします。
アンプのつまみだけ変えるなら `{ "preset": "distgtr", "amplifier": { "gain": 8, "cab": "2x12" } }`。
アンプ付きのプリセットは `gain` がアンプの後ろの音量になります（歪み方は変わらない）。

どのプリセットも、同じフレーズで -20 LUFS になるよう音量がそろえてあります。
`{ "preset": "pad", "amp": { "a": 2 }, "filter": { "cutoff": 800 } }` のように一部だけ変えられます。
音源の種類（`type`）：`synth`（減算）/ `fm` / `pluck`（弦の物理モデル）/ `partials`（倍音合成）。中身は `js/engine/presets.js` を参照。

## ドラム

キット：`acoustic`（スタンダード）/ `808` / `house` / `lofi` / `cinematic` / `rock` / `metal`（締まったツーバス・速いロック）/ `trap` / `jazz`（ブラシ）/ `chip`（8bit）/ `taiko`（和太鼓）。
パーツ：`kick dkick（ツーバス用の短いキック）kick808 sub snare clap rim snap hat ohat ride bell（ライドのカップ）crash china tom1 tom2 tom3 shaker tamb cowbell perc brush odaiko（大太鼓）shime（締太鼓）kane（鉦）hyoshigi（拍子木）`。
パーツごとの調整：`"tune": { "snare": { "tone": 0.3, "length": 0.8, "pitch": -2 } }`。
キックは `sweep`（音程の下がり幅。0 で平ら、1 が標準）`click`（ビーターの「カチッ」dB）`body`（胴の「コッ」dB）`boom`（低い「ドゥ」dB）、
スネアは `body`（胴）`crack`（芯の「パァン」）も調整できます。速いツーバスは `dkick` を 16 分で並べると、低音が団子になりません。
オープンハイハットは次のハイハットで自動的に止まります（チョーク）。同じ音の連打も毎回わずかに変わります。

## エフェクト（fx）

数値の代わりに `[[拍, 値], ...]` を書くと時間で変化します（例：フィルターを開いていく）。

| type | 主なパラメーター |
| --- | --- |
| eq | `bands: [{ type: hp/lp/peak/lowshelf/highshelf/notch, freq, gain, q, slope: 24 }]` |
| comp | `threshold ratio attack release knee makeup mix sidechain:"kick のトラック ID"` |
| reverb | `mix size decay damp predelay lowcut highcut width early` |
| delay | `mix time("1/8d" か秒) feedback pingpong tone lowcut` |
| chorus | `mix rate depth delay` |
| dist | `drive(dB) kind(soft/tape/hard/fold) tone mix out` |
| amp | ギターアンプ＋キャビネット：`gain(0〜10) voice(clean/crunch/hi/metal) tight(Hz) bass mid treble presence cab(4x12/2x12/1x12/none) out mix` |
| filter | `kind(lp/hp/bp) freq q poles(2/4) mix` |
| widen | `amount lowmono(Hz)` |
| tremolo | `rate depth stereo` |
| pump | `amount rate("1/4") release` … キックに合わせて沈むポンピング |
| transient | `attack(dB) sustain(dB)` … 立ち上がりと余韻を別々に |
| lofi | `mix wow noise crackle tone` |
| crush | `bits rate mix` |
| gain | `db` |
| limiter | `ceiling release` |

## 効果音

プリセット：

```jsonc
{ "preset": "impact", "pitch": 0, "length": 1, "tone": 0, "space": 0.4, "punch": 0.6, "seed": 1 }
```

`pitch`（半音）`length`（倍率）`tone`（-1 暗い〜1 明るい）`space`（響き 0〜1）`punch`（迫力 0〜1）`seed`（ばらつき）。

| 分類 | プリセット |
| --- | --- |
| UI・操作 | click tap pop bubble toggle chime success error coin blip type pon |
| トランジション | whoosh swipe riser downer revcymbal glitch transition |
| 衝撃・アクセント | impact boom braam punch explosion heartbeat |
| バラエティ・ゲーム | sparkle magic boing jump powerup laser slide bell drumroll |
| 生活音・環境 | shutter drop footstep wind rain page |
| ドラム | kick kick808 snare clap hat ohat crash tom |
| バラエティ定番 | pinpon（正解）bubu（不正解）shakin kiran dodon（和太鼓）tettere（ファンファーレ）deden（出題）jajan jan gaan hyuu（落下）dokaan poyon chiin（おりん）kaan（ゴング）hyoshigi（拍子木）pafu zuko pirorin hirameki doyon pyon tsuzumi（鼓）taikoroll furin（風鈴）shishiodoshi applause（拍手）schoolchime |
| ゲーム | kettei（決定）cancel cursor levelup gameover kaifuku（回復）damage onebeep（3・2・1）warp robot scan |
| 生活音（追加） | alarm phone ecg knock tick katana swish glass |
| 映画・予告編 | subdrop risehit taperewind revswell tensionpulse stingdim charge whooshheavy |
| 字幕・実況（caption） | `stamp` ハンコ（バンッ）、`marker` 蛍光ペン、`pin` ピン留め、`chatIn` 吹き出し（受信）、`chatOut` 送信（スッ）、`counter` 数字カウント、`censor` 伏せ字（ピー）、`reveal` 答え（パカッ） |
| リアクション（reaction） | `question` 疑問（ん？）、`awkward` 気まずい間（コロコロ）、`deflate` 空気が抜ける、`skid` 急ブレーキ、`wobble` 目が回る、`bonk` おでこにコツン、`tumble` 転がる缶、`panic` 焦り（アワワ） |
| 小道具・動作（foley） | `keys` 鍵の束、`zipper` ファスナー、`latch` ドアを閉める、`mug` カップを置く、`soda` 炭酸を開ける、`pour` 水を注ぐ、`scissors` ハサミ、`cashier` レジ（お会計） |
| 自然・風景（nature） | `surf` 浜辺の波、`campfire` 焚き火、`thunder` 遠雷、`birds` 朝の小鳥、`brook` 小川、`snowStep` 雪を踏む、`leaves` 木の葉のざわめき、`underwater` 水中の泡 |
| 冒険・バトル（battle） | `parry` 剣で弾く、`arrow` 弓矢、`ice` 氷結、`fireball` 火球、`shield` バリア展開、`critical` 会心の一撃、`loot` 宝箱を開く、`teleport` 瞬間移動 |
| 映像・切り替え（edit） | `film` 映写機、`tvOff` ブラウン管オフ、`tapeStop` テープ停止、`pixel` ピクセル分解、`pageRip` 紙を破る、`iris` 絞り込み、`flashback` 回想へ、`slam` タイトル着地 |

「新着」の48音はアプリ内で合成します。同じ指定とサンプリング周波数なら同じ音になります。`length` は音の動きと発音時間の倍率で、リバーブの余韻は別です。自然音は短い場面用で、両端にフェードがあります。

#### 効果音スタジオの単体版

`node daw/tools/standalone-sfx.mjs SE-Studio.html` で必要なコードを1ファイルにまとめられます。PCのブラウザで開き、音を選んで試聴してください。外部通信は不要です。ローカルファイルでの保存とお気に入りはブラウザの設定に依存し、公開サイトとは共有されません。

#### WAV の一括書き出し

Node.js でリポジトリ直下から実行します。指定した名前で新規フォルダを作り、48 kHz・ステレオ・24 bit の WAV と、音名・ID・秒数を記した `index.csv` を保存します。

```sh
node daw/tools/export-sfx.mjs se-new           # 新着48音
node daw/tools/export-sfx.mjs se-battle battle # 冒険・バトルの8音
node daw/tools/export-sfx.mjs se-all all       # 全プリセット
node daw/tools/test-sfx.mjs                    # 波形とシードの再現性を検査
```

#### カスタム効果音

層を直接書くこともできます（音響デザイン：立ち上がり＋胴鳴り＋余韻＋空間を重ねる）：

```jsonc
{
  "layers": [
    { "src": "sine", "freq": [[0, 180], [0.05, 60, "exp"]], "amp": { "a": 0.001, "h": 0.01, "d": 0.3 }, "drive": 9 },
    { "src": "noise", "filter": { "type": "bp", "freq": [[0, 6000], [0.2, 800, "exp"]], "q": 1 }, "amp": { "a": 0.0005, "d": 0.15 }, "gain": -6, "width": 0.8 },
    { "at": 0.02, "src": "metal", "freq": 300, "filter": { "type": "hp", "freq": 3000 }, "amp": { "d": 0.8 }, "gain": -14 }
  ],
  "fx": [{ "type": "transient", "attack": 4 }, { "type": "reverb", "size": 1.4, "decay": 2, "mix": 0.25 }],
  "normalize": -1, "seed": 3
}
```

- `src`：`sine tri saw square pulse supersaw noise pink brown metal`（808 のシンバルの金属音）`modal`（叩いた物の共鳴、`modes: [[倍率, 減衰秒, 音量]]`）`crackle`（粒、`density` 個/秒）`click`
- `freq`：Hz またはカーブ `[[秒, Hz, 形]]`。形は `lin exp smooth in out hold`（周波数の既定は `exp`）
- `amp`：`{ a: 立ち上がり, h: 保持, d: 減衰（-60dB まで）}` またはカーブ `[[秒, 0〜1]]`
- `filter` / `filter2`：`{ type: lp/hp/bp/notch, freq（カーブ可）, q, poles: 4 }`、省略形 `hp` `lp`（Hz）
- `drive`（dB の歪み）`gain`（dB）`pan`（カーブ可）`width`（左右の広がり 0〜1）`voices` `detune`（ユニゾン）
- `fm: { ratio, index（カーブ可）}` `wobble: { rate, depth(半音), decay }` `vibrato: { rate, depth }`
- `normalize`：ピーク（dBFS、既定 -1）。`null` で正規化しない。`loudCap`：瞬間ラウドネスの上限（既定 -10 LUFS）

## 解析（見える化）

`render.mjs --report --stems` やアプリの「全体を解析」で、次を数値と図で確認できます。耳で聞けなくても音の状態がわかります。

- ラウドネス（LUFS）・LRA・ピーク・トゥルーピーク・クレスト・直流・頭とお尻の無音
- **スマホのスピーカー想定**：iPhone のスピーカーで鳴らしたときに何 dB 小さく聞こえるか（8 以下が目安。低音に頼りすぎていると大きくなる）
- 帯域バランス（6 帯域・1/3 オクターブ）と、バランスのよいポップスの平均との比較
- 小節ごとの和音の推定（`--expect "Am,F,C,G"` で予定との照合）、調、テンポ
- トラック別のラウドネス・帯域と、低域〜中低域のかぶり
- クリックノイズ（波形の不連続）の疑いのある時刻
- 見える化シート：波形＋短時間ラウドネス、スペクトログラム、クロマ（音名ごとの強さ）と和音、ピアノロール、帯域バランス、トラック別

## 自動アレンジ・おまかせ作曲

**和音トラック**：`"chords": [[0, "Am7"], [4, "Fmaj7"], [8, "C"], [12, "G/B"]]`（拍, 和音記号。オクターブは付けない）。
調・音階は `"key": "A minor"`（major / minor / dorian / pentatonic / yo（陽音階）など）。

**自動クリップ**：`notes` の代わりに `gen` を書くと、和音トラックに合わせて演奏が作られます（`len` が必要。同じシードなら毎回同じ演奏）。

```jsonc
{ "at": 0, "len": 32, "gen": { "type": "chords", "style": "pad", "seed": 1 } }       // 伴奏：pad / whole / quarters / piano8 / ballad / strum / stab / offbeat …
{ "at": 0, "len": 32, "gen": { "type": "arp", "pattern": "updown", "rate": "1/16", "octaves": 2 } }
{ "at": 0, "len": 32, "gen": { "type": "bass", "style": "walking" } }               // root / half / root8 / octave / offbeat / walking / synco / funk / 808 / pedal / reggae / bossa
{ "at": 0, "len": 32, "gen": { "type": "drums", "style": "lofi", "intensity": 0.6, "fill": 4 } }   // pop / rock / lofi / hiphop / trap / house / disco / dnb / funk / bossa / ballad / halftime / shuffle / jazz / cinematic / taiko …
{ "at": 0, "len": 32, "gen": { "type": "melody", "contour": "arch", "form": "AABA", "density": 0.5 } }
```

**おまかせ作曲**（アプリのホーム、または下のコマンド）。スタイル：
lofi / pop / edm / cinematic / wafu / rock / jazz / ballad / funk / 8bit / ambient / trap / corporate / kawaii / epic / tension / comedy / acoustic

```sh
node daw/tools/compose.mjs --style corporate --seconds 45 --seed 3 [--key "D minor"] [--bpm 100] out.json
```

`--seconds` を指定すると、余韻まで含めてちょうどその長さの曲になります（動画の BGM 用）。出力の JSON はそのまま編集・描画でき、
つなぐ の `audios` に `{ "song": <この JSON>, "start": 0 }` と書けば動画に付きます。
エンジンからは `compose(opts)` / `fitToLength(song, seconds)` / `bake(song)`（自動クリップを音符に変換）が使えます（`js/engine/arranger.js`）。

追加のエフェクト：`phaser` `flanger` `vibrato` `autopan` `autofilter` `ringmod` `exciter`（高域の倍音を足す）`multiband` `shimmer` `gate`（pattern で刻む）`stutter` `tapestop`。
