#!/usr/bin/env node
/*
 * つなぐ：動画の中身を見る道具（ゲーム実況などで、どこで何が起きるかをつかむ）
 *
 *   node editor/tools/look.mjs game.mp4 look.png [--n 24] [--from 秒] [--to 秒]
 *
 * - look.png：時刻つきのコマ一覧（画像を読んで、場面を確かめる）
 * - 画面に：音が大きくなったところ（盛り上がり・爆発など）と、場面が切り替わったところの時刻
 *   （ffmpeg があるとき）。実況のセリフの at を決める手がかりにする
 */
import { existsSync, mkdtempSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname, basename, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf(name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const n = Number(flag('--n', 24));
const from = Number(flag('--from', 0));
const toArg = flag('--to', null);
const [video, out = 'look.png'] = args;
if (!video || !existsSync(video)) {
  console.error('使い方: node editor/tools/look.mjs 動画.mp4 look.png [--n 24] [--from 秒] [--to 秒]');
  process.exit(2);
}
const here = dirname(fileURLToPath(import.meta.url));
const has = (cmd) => spawnSync(cmd, ['-version'], { stdio: 'ignore' }).status === 0;

// 長さ
let duration = null;
if (has('ffprobe')) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' });
  duration = Number(r.stdout.trim()) || null;
}
const to = toArg != null ? Number(toArg) : duration;

// 1. コマ一覧（つなぐの書き出しページで描く）
const tmp = mkdtempSync(join(tmpdir(), 'tsunagu_look_'));
try {
  const name = `look${extname(video) || '.mp4'}`;
  copyFileSync(video, join(tmp, name));
  const clip = { media: 'v', in: from };
  if (to) clip.out = to;
  const project = { width: 1280, height: 720, media: { v: { name } }, clips: [clip] };
  const pj = join(tmp, 'look.json');
  writeFileSync(pj, JSON.stringify(project));
  const r = spawnSync(process.execPath, [join(here, 'render.mjs'), pj, tmp, resolve(out), '--sheet', String(n)], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  if (r.status !== 0) process.exit(r.status || 1);
  console.log(`コマ一覧: ${out}（${from ? `${from} 秒から` : '最初から'}${to ? ` ${to.toFixed(1)} 秒まで` : ''}、${n} コマ。コマの時刻は ${from ? `${from} 秒を 0 とした` : '動画の'}時刻）`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

if (!has('ffmpeg')) {
  console.log('（ffmpeg がないので、音の盛り上がり・場面の切り替わりは調べませんでした）');
  process.exit(0);
}
const range = ['-ss', String(from), ...(to ? ['-to', String(to)] : [])];

// 2. 音の大きさ（0.5 秒ごと）→ 大きいところ
const pcm = spawnSync('ffmpeg', ['-v', 'error', ...range, '-i', video, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1 << 30 });
if (pcm.status === 0 && pcm.stdout.length) {
  const s = new Int16Array(pcm.stdout.buffer, pcm.stdout.byteOffset, Math.floor(pcm.stdout.length / 2));
  const win = 4000; // 0.5 秒
  const rms = [];
  for (let i = 0; i + win <= s.length; i += win) {
    let a = 0;
    for (let k = i; k < i + win; k++) a += s[k] * s[k];
    rms.push(Math.sqrt(a / win) / 32768);
  }
  if (rms.length) {
    const db = rms.map((v) => 20 * Math.log10(v + 1e-6));
    const sorted = [...db].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    // まわりより大きいところ（中央値 +6dB 以上の山）
    const peaks = [];
    db.forEach((v, i) => { if (v > median + 6 && v >= (db[i - 1] ?? -1e9) && v >= (db[i + 1] ?? -1e9)) peaks.push({ t: from + i * 0.5, v }); });
    peaks.sort((a, b) => b.v - a.v);
    const top = [];
    for (const p of peaks) { if (top.every((q) => Math.abs(q.t - p.t) > 2)) top.push(p); if (top.length >= 12) break; }
    top.sort((a, b) => a.t - b.t);
    console.log(`\n音が大きくなったところ（ふだん ${median.toFixed(0)}dB）:`);
    if (!top.length) console.log('  （目立った山はありません）');
    for (const p of top) console.log(`  ${p.t.toFixed(1).padStart(7)} 秒  ${(p.v - median).toFixed(0).padStart(3)}dB 大きい`);
  }
} else console.log('\n（音声がないか、読めませんでした）');

// 3. 場面の切り替わり
const sc = spawnSync('ffmpeg', ['-v', 'info', ...range, '-i', video, '-an', '-vf', "select='gt(scene,0.35)',showinfo", '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const cuts = [...(sc.stderr || '').matchAll(/pts_time:([\d.]+)/g)].map((m) => from + Number(m[1]));
console.log(`\n場面が切り替わったところ（${cuts.length} か所）:`);
if (!cuts.length) console.log('  （大きな切り替わりはありません）');
else console.log('  ' + cuts.slice(0, 40).map((t) => t.toFixed(1)).join(' / ') + (cuts.length > 40 ? ' …' : '') + ' 秒');
