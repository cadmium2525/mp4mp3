#!/usr/bin/env node
// 新着の効果音を 48 kHz / 24 bit ステレオ WAV と一覧表で書き出す。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderAnySfx, SFX_PRESETS, SFX_CATEGORIES } from '../js/engine/sfx.js';
import { pack } from '../js/engine/sfxpack.js';
import { encodeWav } from '../js/engine/wav.js';

const [dir, group = 'new'] = process.argv.slice(2);
const presets = Object.entries(SFX_PRESETS).filter(([id, p]) =>
  group === 'all' || (group === 'new' ? Object.hasOwn(pack, id) : p.cat === group));
if (!dir || !presets.length) {
  console.error('使い方: node daw/tools/export-sfx.mjs 出力先の新規フォルダ [new|all|' + SFX_CATEGORIES.map(c => c.id).join('|') + ']');
  process.exit(1);
}
// 既存の書き出しを上書きしない。
mkdirSync(dir);
const rows = ['番号,分類,音名,preset,秒,ファイル'];
const sr = 48000;
for (const [id, p] of presets) {
  const [l, r] = renderAnySfx({ preset: id }, sr);
  const n = String(rows.length).padStart(3, '0');
  const file = n + '_' + id + '.wav';
  writeFileSync(join(dir, file), encodeWav(l, r, sr, 24));
  const category = SFX_CATEGORIES.find(c => c.id === p.cat);
  rows.push([n, category.label, p.label, id, (l.length / sr).toFixed(3), file].join(','));
}
writeFileSync(join(dir, 'index.csv'), '\uFEFF' + rows.join('\r\n') + '\r\n');
console.log(presets.length + ' 音を書き出しました: ' + dir);
