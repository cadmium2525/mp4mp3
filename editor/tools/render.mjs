#!/usr/bin/env node
/*
 * つなぐ のプロジェクト JSON を、ブラウザと同じエンジンで書き出すコマンド。
 *
 *   node editor/tools/render.mjs project.json 素材フォルダ out.mp4 [--still 秒 | --sheet 枚数] [--short 1080] [--quality high] [--force]
 *
 *   --still 3     3秒地点の静止画（PNG）
 *   --sheet 12    全体を12コマに分けた一覧画像（PNG）
 *   --force       JSON にエラーがあっても書き出す
 *   --bake b.json セリフ（dialogue）を展開した JSON を書き出す（音声の WAV は素材フォルダにコピー）
 *   --voicevox URL  VOICEVOX ENGINE の場所（既定 http://127.0.0.1:50021。なければ tools/voicevox/setup.sh の VOICEVOX CORE）
 *
 * セリフ（speakers / dialogue）があれば、書き出しの前に VOICEVOX で音声にして、音声・字幕・口パクのデータ・クレジットを入れる
 * （tools/voice.mjs）。"@セリフID" のような時刻の参照もここで数字になる。
 *
 * ヘッドレス Chromium（Playwright）で editor/render.html を開いて書き出す。
 * Chromium が H.264/AAC に対応していない場合は VP9/Opus で書き出され、ffmpeg があれば H.264/AAC に変換する。
 */
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, existsSync, renameSync, mkdirSync, statSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, extname, dirname, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch {
  const g = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' }).stdout.trim();
  playwright = require(join(g, 'playwright'));
}

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf(name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const still = flag('--still', null);
const sheet = flag('--sheet', null);
const force = args.includes('--force');
if (force) args.splice(args.indexOf('--force'), 1);
const bakeTo = flag('--bake', null);
const voicevox = flag('--voicevox', null);
const shortSide = Number(flag('--short', 1080));
const quality = flag('--quality', 'high');
const [projPath, mediaDir, outPath = 'out.mp4'] = args;
if (!projPath || !mediaDir) {
  console.error('使い方: node editor/tools/render.mjs project.json 素材フォルダ out.mp4 [--still 秒] [--short 1080] [--quality standard|high|max]');
  process.exit(1);
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root) || !existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
  res.end(readFileSync(p));
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

let project = JSON.parse(readFileSync(projPath, 'utf8'));
const { validateProject } = await import('../js/engine/validate.js');
const check = validateProject(project);
for (const e of check.errors) console.error(`✗ ${e}`);
for (const w of check.warnings) console.error(`△ ${w}`);
if (check.errors.length && !force) {
  console.error(`JSON にエラーが ${check.errors.length} 件あります（--force で無視して書き出し）`);
  process.exit(1);
}
if (!existsSync(mediaDir)) mkdirSync(mediaDir, { recursive: true });
const files = readdirSync(mediaDir).filter((f) => !f.startsWith('.')).map((f) => join(mediaDir, f)).filter((f) => statSync(f).isFile());

// 素材フォルダにない立ち絵 PSD（zundamon.psd・metan.psd など）は、tachie.mjs で入手したものを使う
{
  const { tachiePath, TACHIE } = await import('./tachie.mjs');
  for (const m of Object.values(project.media || {})) {
    if (!m?.name || m.gen || files.some((f) => basename(f) === m.name)) continue;
    const p = tachiePath(m.name);
    if (p) files.push(p);
    else if (TACHIE.some((t) => t.file === m.name)) {
      console.error(`✗ 立ち絵「${m.name}」がありません。先に node editor/tools/tachie.mjs --accept-terms で入手してください`);
      process.exit(1);
    }
  }
}

// セリフを音声にして展開する（なければそのまま）
const { prepareVoices, linesTable, bake } = await import('./voice.mjs');
let prep;
try {
  prep = await prepareVoices(project, { voicevox });
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
project = prep.project;
for (const f of prep.files) if (!files.some((x) => basename(x) === basename(f))) files.push(f);
if (prep.lines.length) {
  console.log(linesTable(prep));
  const again = validateProject(project);
  for (const e of again.errors) console.error(`✗ （展開後）${e}`);
  if (again.errors.length && !force) process.exit(1);
}
if (bakeTo) {
  bake(prep, bakeTo, mediaDir);
  console.log(`展開した JSON: ${bakeTo}${prep.files.length ? `（音声 ${prep.files.length} 個を ${mediaDir} にコピー）` : ''}`);
}

const browser = await playwright.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const page = await browser.newPage({ acceptDownloads: true });
  page.on('console', (m) => { if (m.text().startsWith('progress')) process.stderr.write(`\r${m.text().slice(9)}        `); else if (m.type() === 'error' && !/WebGL|GPU stall|swiftshader/i.test(m.text())) console.error(m.text()); });
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  await page.goto(`http://localhost:${port}/editor/render.html`);
  await page.waitForFunction(() => window.ready);
  await page.setInputFiles('#files', files);
  const [download, info] = await Promise.all([
    page.waitForEvent('download', { timeout: 0 }),
    still != null
      ? page.evaluate(([p, t]) => window.renderStill(p, t), [project, Number(still)])
      : sheet != null
        ? page.evaluate(([p, n]) => window.renderSheet(p, n, n > 12 ? 5 : 4), [project, Number(sheet) || 12])
        : page.evaluate(([p, o]) => window.renderProject(p, o), [project, { shortSide, quality }]),
  ]);
  process.stderr.write('\n');
  if (still != null || sheet != null) {
    await download.saveAs(outPath);
    console.log(`${still != null ? '静止画' : 'コマ一覧'}: ${outPath}`);
  } else {
    const tmp = outPath + '.tmp.mp4';
    await download.saveAs(tmp);
    console.log(`書き出し: ${info.width}x${info.height} ${info.duration.toFixed(2)}秒 映像=${info.codec} 音声=${info.audioCodec}`);
    const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
    if (info.codec !== 'avc' && hasFfmpeg) {
      // SNS で確実に再生できるよう H.264 / AAC に変換
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outPath], { stdio: 'inherit' });
      if (r.status !== 0) throw new Error('ffmpeg での変換に失敗しました');
      unlinkSync(tmp);
      console.log(`H.264/AAC に変換: ${outPath}`);
    } else if (info.audioCodec && !/aac|mp4a/i.test(info.audioCodec) && hasFfmpeg) {
      // 映像はそのまま、音声だけ AAC に（Opus の MP4 は iPhone や一部の SNS で音が出ないことがある）
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', outPath], { stdio: 'inherit' });
      if (r.status !== 0) throw new Error('ffmpeg での変換に失敗しました');
      unlinkSync(tmp);
      console.log(`音声を AAC に変換: ${outPath}`);
    } else {
      renameSync(tmp, outPath);
    }
  }
} finally {
  await browser.close();
  server.close();
}
