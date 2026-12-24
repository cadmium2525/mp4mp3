#!/usr/bin/env node
/*
 * つなぐ：PSD の立ち絵を調べる道具（AI エージェント向け）
 *
 *   node editor/tools/psd.mjs list  立ち絵.psd                 レイヤーの木（* = 1 つだけ選ぶ選択肢、! = いつも表示）
 *   node editor/tools/psd.mjs auto  立ち絵.psd                 口パク・まばたき・表情の自動の割り当てと、portraits に書く JSON の例
 *   node editor/tools/psd.mjs sheet 立ち絵.psd 見本.png [--folders 目,口] [--h 220] [--zoom face|bust]
 *                                                             表情・口・まばたきと、各フォルダの選択肢を並べた見本画像（目で見て選ぶ用）
 *                                                             --zoom face で顔だけを大きく（口や目の違いが見やすい）
 *
 * PSDTool の約束ごと（* ラジオボタン・! 強制表示・:flipx）に対応。ずんだもん・四国めたんなどの立ち絵素材の多くがこの形。
 */
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve, extname, dirname, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPsd, psdTree, radioGroups } from '../js/engine/psd.js';
import { autoRig } from '../js/engine/psdrig.js';

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf(name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const folders = flag('--folders', null);
const h = Number(flag('--h', 220));
const zoom = flag('--zoom', null);
const [cmd, fileArg, out] = args;

const usage = () => {
  console.error('使い方:\n  node editor/tools/psd.mjs list  立ち絵.psd\n  node editor/tools/psd.mjs auto  立ち絵.psd\n  node editor/tools/psd.mjs sheet 立ち絵.psd 見本.png [--folders 目,口] [--h 220] [--zoom face|bust]');
  process.exit(2);
};
if (!cmd) usage();
let file = fileArg;
// "zundamon.psd" のように名前だけなら、tachie.mjs で入手したものを探す
if (file && !existsSync(file)) {
  const { tachiePath } = await import('./tachie.mjs');
  file = tachiePath(basename(file)) || file;
}
if (!file) usage();
if (!existsSync(file)) { console.error(`✗ ファイルがありません: ${file}（ずんだもん・四国めたんは node editor/tools/tachie.mjs --accept-terms で入手）`); process.exit(1); }

const readDoc = () => loadPsd(new Uint8Array(readFileSync(file)), { images: false });

if (cmd === 'list') {
  const doc = readDoc();
  console.log(`${basename(file)}  ${doc.width}×${doc.height}  （上のレイヤーほど手前。* = 同じフォルダの * から 1 つ選ぶ、! = いつも表示、（非表示）= 最初は隠れている）`);
  for (const n of psdTree(doc)) {
    const mark = n.radio ? '* ' : n.forced ? '! ' : '';
    const tail = [n.group ? '/' : '', !n.visible && !n.forced ? '（非表示）' : '', n.flip ? `（反転用 :flip${n.flip}）` : ''].join('');
    console.log(`${'  '.repeat(n.depth + 1)}${mark}${n.name}${tail}`);
  }
} else if (cmd === 'auto') {
  const doc = readDoc();
  const rig = autoRig(doc);
  console.log('選択肢のあるフォルダ:');
  for (const g of radioGroups(doc)) console.log(`  ${g.path}: ${g.options.map((o) => (o === g.current ? `[${o}]` : o)).join(' / ')}`);
  console.log(rig.preset ? `\nプリセット: ${rig.preset}（手で合わせた割り当てを使います）` : '\nプリセット: なし（名前から自動で探しました）');
  console.log(rig.facing ? `向き: 画面の${rig.facing === 'left' ? '左' : '右'}向き（flip を書かなければ、画面の真ん中を向くように自動で反転）` : '向き: 不明（左右どちらかを向いた絵なら、立ち絵に "facing": "left" か "right" を書くと、真ん中を向くように自動で反転）');
  console.log('自動の割り当て（合わないところは portraits に書いて上書き）:');
  const show = (v) => (v ? Object.entries(v).map(([k, o]) => (o === true ? `${k}（表示）` : `${k}/${o}`)).join(' + ') : '（なし）');
  console.log(`  ふだん（parts）: ${show(rig.parts)}`);
  for (const [k, v] of Object.entries(rig.mouth)) console.log(`  口 ${k}: ${show(v)}`);
  console.log(`  まばたき（blink）: ${show(rig.blink)}`);
  for (const [k, v] of Object.entries(rig.faces)) console.log(`  表情 ${k}: ${show(v)}`);
  for (const [k, v] of Object.entries(rig.poses || {})) console.log(`  ポーズ ${k}: ${show(v)}`);
  for (const n of rig.notes) console.log(`  △ ${n}`);
  const flat = (v) => (v ? Object.entries(v).map(([k, o]) => `${k}/${o}`)[0] : undefined);
  const example = {
    speaker: '話者ID', psd: '素材ID', x: 0.85, h: 0.9,
    mouth: Object.fromEntries(Object.entries(rig.mouth).map(([k, v]) => [k, flat(v)])),
    blink: flat(rig.blink),
    faces: rig.faces,
  };
  console.log('\nportraits に書く例（自動の割り当てで足りるなら speaker・psd・x・h だけでよい）:');
  console.log(JSON.stringify(example, null, 2));
} else if (cmd === 'sheet') {
  if (!out) usage();
  const require = createRequire(import.meta.url);
  let playwright;
  try { playwright = require('playwright'); } catch {
    const g = spawnSync('npm', ['root', '-g'], { encoding: 'utf8' }).stdout.trim();
    playwright = require(join(g, 'playwright'));
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png' };
  const server = createServer((req, res) => {
    const p = join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root) || !existsSync(p)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[extname(p)] || 'application/octet-stream' });
    res.end(readFileSync(p));
  });
  await new Promise((r) => server.listen(0, r));
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ acceptDownloads: true });
    page.on('pageerror', (e) => console.error('pageerror', e.message));
    await page.goto(`http://localhost:${server.address().port}/editor/render.html`);
    await page.waitForFunction(() => window.ready);
    await page.setInputFiles('#files', [resolve(file)]);
    const [download, info] = await Promise.all([
      page.waitForEvent('download', { timeout: 0 }),
      page.evaluate(([n, o]) => window.renderPsdSheet(n, o), [basename(file), { h, zoom, folders: folders ? folders.split(',') : null }]),
    ]);
    await download.saveAs(out);
    console.log(`見本: ${out}（${info.width}×${info.height}、選択肢のあるフォルダ ${info.groups} 個）`);
  } finally {
    await browser.close();
    server.close();
  }
} else usage();
