# mp4mp3 リポジトリ（AI エージェント向けメモ）

無料の静的 Web アプリ集（GitHub Pages で公開。ビルド不要・素の ES Modules）。開発・利用のコストは 0 円が前提（有料 API・有料サービスは使わない）。
利用者とのやり取りは日本語。

- `/`（index.html, js/）：おとだけ（動画から音声を取り出す）
- `editor/`：つなぐ（動画編集）。**AI エージェントが JSON を書いてコマンドで動画を作る** のが主な使い方 → 手順は [editor/AGENTS.md](editor/AGENTS.md)、形式は [editor/PROJECT_FORMAT.md](editor/PROJECT_FORMAT.md)
- `daw/`：かなでる（作曲・効果音）。形式は [daw/FORMAT.md](daw/FORMAT.md)

## 動画を作るとき

```sh
bash editor/tools/voicevox/setup.sh --accept-terms                    # セリフ（VOICEVOX）を使うなら、セッションごとに最初に 1 回
node editor/tools/tachie.mjs --accept-terms                           # ずんだもん・四国めたんの立ち絵 PSD を使うなら、セッションごとに最初に 1 回
node editor/tools/validate.mjs talk.json
node editor/tools/render.mjs talk.json 素材フォルダ sheet.png --sheet 12   # 見た目の確認（画像を読んで確かめる）
node editor/tools/render.mjs talk.json 素材フォルダ out.mp4
```

## 守ること

- 動画・音声などの大きなファイル、VOICEVOX のモデル、第三者の立ち絵画像はコミットしない
- 既存の作品・キャラクターを再現した素材を作らない・コミットしない
- アプリのファイル（editor/ の js・css・html）を変えたら `editor/sw.js` の `CACHE` の番号を上げ、新しいファイルは `ASSETS` に足す
- 動作確認は Playwright（ヘッドレス Chromium）で行う。`node editor/tools/render.mjs` が通ることも確かめる
