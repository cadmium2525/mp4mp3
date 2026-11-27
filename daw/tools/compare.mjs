#!/usr/bin/env node
/*
 * かなでる：元の曲（参考）と、作った曲を数値と図で比べる。耳で聞けなくても「どこがどれだけ違うか」が分かる。
 *
 *   node daw/tools/compare.mjs 元の曲.mp3 作った曲.wav [--offset 秒] [--png 比較.png] [--at 8.4,43.9] [--len 5.4] [--window 10]
 *
 *   --offset  作った曲を何秒うしろにずらすと元の曲と重なるか（省略すると立ち上がりから自動で合わせる）
 *   --png     元の曲（左）と作った曲（右）のスペクトログラムを並べた図。--at（元の曲の秒）の位置を --len 秒ずつ
 *   --window  帯域を比べる区間の長さ（秒、既定 10）
 *
 * 出力：全体の大きさ・ピーク・テンポ・広がり・帯域の差（直し方つき）、1 秒ごとの大きさの相関、
 *       大きさが 2.5 dB 以上ちがう時間帯、区間ごとの帯域の差。
 */
import { writeFileSync } from 'node:fs';
import { decodeAudio, encodePng } from './common.mjs';
import { analyzeAudio, BANDS } from '../js/engine/analyze.js';
import { alignOffset, bandLevels, loudnessCurve, correlation, pitchGram, toMono } from '../js/engine/transcribe.js';
import { Raster } from '../js/engine/viz.js';

const args = process.argv.slice(2);
const flag = (name, def = null) => { const i = args.indexOf(name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const offArg = flag('--offset'), png = flag('--png'), atArg = flag('--at'), len = Number(flag('--len', 5));
const win = Number(flag('--window', 10));
const [refPath, minePath] = args;
if (!refPath || !minePath) { console.error('使い方: node daw/tools/compare.mjs 元の曲.mp3 作った曲.wav [--offset 秒] [--png 比較.png] [--at 秒,秒] [--len 5]'); process.exit(1); }

const sr = 48000;
const [aL, aR] = decodeAudio(refPath, sr), [bL, bR] = decodeAudio(minePath, sr);
const a = toMono(aL, aR), b = toMono(bL, bR);
// ずれ：b(t - off) が a(t) に重なる
const off = offArg != null ? Number(offArg) : alignOffset(a, b, sr);
const ra = analyzeAudio(aL, aR, sr), rb = analyzeAudio(bL, bR, sr);
const f1 = (v) => (v == null ? '—' : (Math.round(v * 10) / 10).toFixed(1));
const sgn = (v) => (v > 0 ? '+' : '') + f1(v);

console.log(`ずれ：作った曲を ${off.toFixed(3)} 秒${off >= 0 ? 'うしろ' : 'まえ'}にずらして比較${offArg == null ? '（自動）' : ''}\n`);
console.log('項目              元の曲      作った曲     差');
const row = (name, x, y, unit = '') => console.log(`${name.padEnd(14)} ${String(f1(x) + unit).padStart(9)} ${String(f1(y) + unit).padStart(11)} ${String(sgn(y - x)).padStart(8)}`);
row('ラウドネス', ra.lufs, rb.lufs, ' LUFS');
row('ピーク', ra.peakDb, rb.peakDb, ' dB');
row('ラウドネスの幅', ra.lra, rb.lra, ' LU');
row('テンポ', ra.tempo, rb.tempo, '');
row('ステレオの広がり', ra.stereo.width, rb.stereo.width);
row('長さ', ra.duration, rb.duration, ' 秒');

// 帯域：全体の大きさの差を除いて「形」を比べる
const lvA = bandLevels(a, sr), lvB = bandLevels(b, sr, Math.max(0, -off));
const gain = rb.lufs - ra.lufs;
console.log('\n帯域（全体の音量差 ' + sgn(gain) + ' dB を差し引いた形の差）');
const advice = [];
for (const bd of BANDS) {
  const d = lvB[bd.id] - lvA[bd.id] - gain;
  const bar = d > 0 ? '+'.repeat(Math.min(12, Math.round(d))) : '-'.repeat(Math.min(12, Math.round(-d)));
  console.log(`  ${bd.label.padEnd(5)}（${bd.lo}〜${bd.hi}Hz）${sgn(d).padStart(7)} dB  ${bar}`);
  if (Math.abs(d) >= 2) advice.push(`${bd.label}（${bd.lo}〜${bd.hi}Hz）を ${f1(Math.abs(d))} dB ${d > 0 ? '下げる' : '上げる'}`);
}
if (advice.length) console.log('  → 直し方：' + advice.join('、'));
else console.log('  → 帯域のバランスはほぼ同じです（どれも 2 dB 以内）');

// 1 秒ごとの大きさ
const secs = Math.floor(Math.min(a.length / sr, b.length / sr + off));
// 完全な無音（-120 dB など）が相関を振り回さないよう、いちばん大きい所から 60 dB 下で止める
const floorAt = (v) => { const mx = Math.max(...v); return v.map((x) => Math.max(x, mx - 60)); };
const ca = floorAt(loudnessCurve(a, sr, 0, secs)), cb = floorAt(loudnessCurve(b, sr, -off, secs));
const mean = (v) => v.reduce((p, q) => p + q, 0) / v.length;
const ma = mean(ca), mb = mean(cb);
console.log(`\n1 秒ごとの大きさの起伏：相関 ${correlation(ca, cb).toFixed(3)}（1 に近いほど、静か・にぎやかの流れが同じ）`);
const diffs = [];
let cur = null;
for (let t = 0; t < secs; t++) {
  const d = cb[t] - mb - (ca[t] - ma);
  const sign = d > 2.5 ? 1 : d < -2.5 ? -1 : 0;
  if (sign && cur && cur.sign === sign && cur.t1 === t) { cur.t1 = t + 1; cur.sum += d; cur.n++; }
  else { if (cur) diffs.push(cur); cur = sign ? { sign, t0: t, t1: t + 1, sum: d, n: 1 } : null; }
}
if (cur) diffs.push(cur);
if (diffs.length) for (const d of diffs.slice(0, 20)) console.log(`  ${d.t0}〜${d.t1} 秒：作った曲が ${f1(Math.abs(d.sum / d.n))} dB ${d.sign > 0 ? '大きい' : '小さい'}（曲全体の平均と比べて）`);
else console.log('  大きく違う時間帯はありません');

// 区間ごとの帯域
console.log(`\n区間ごとの帯域の差（${win} 秒ずつ、作った曲 − 元の曲、全体の音量差を除く）`);
console.log('  区間(秒)   ' + BANDS.map((bd) => bd.label.padStart(5)).join(''));
for (let t = 0; t + win / 2 < secs; t += win) {
  const A = bandLevels(a, sr, t, t + win), B = bandLevels(b, sr, Math.max(0, t - off), Math.max(0, t - off + win));
  console.log(`  ${String(t).padStart(3)}〜${String(Math.min(secs, t + win)).padEnd(4)} ` + BANDS.map((bd) => sgn(B[bd.id] - A[bd.id] - gain).padStart(7)).join(''));
}

// 並べた図
if (png) {
  const ats = atArg ? atArg.split(',').map(Number) : [0.25, 0.5, 0.75].map((p) => Math.round(p * secs));
  const W = 1400, colW = 680, lo = 28, hi = 96, gh = (hi - lo + 1) * 2 * 3;
  const H = 30 + ats.length * (gh + 40);
  const P = new Raster(W, H);
  P.text(10, 8, 'LEFT: REFERENCE   RIGHT: YOURS (aligned)', [230, 230, 240]);
  ats.forEach((t, k) => {
    const y = 30 + k * (gh + 40);
    const ga = pitchGram(a, sr, t, t + len, { lo, hi, w: colW, rowH: 3 });
    const gb = pitchGram(b, sr, t - off, t - off + len, { lo, hi, w: colW, rowH: 3 });
    P.image(10, y + 14, colW, gh, ga.w, ga.h, ga.px);
    P.image(20 + colW, y + 14, colW, gh, gb.w, gb.h, gb.px);
    P.text(10, y, `${t.toFixed(1)}s - ${(t + len).toFixed(1)}s`, [255, 230, 120]);
    for (let m = Math.ceil(lo / 12) * 12; m <= hi; m += 12) { const yy = y + 14 + (hi - m) * 6; P.rect(10, yy, colW, 1, [255, 255, 255, 0.25]); P.rect(20 + colW, yy, colW, 1, [255, 255, 255, 0.25]); P.text(12, yy - 9, `C${m / 12 - 1}`, [255, 255, 160]); }
  });
  writeFileSync(png, encodePng(P.w, P.h, P.px));
  console.log(`\n図: ${png}（左が元の曲、右が作った曲。横線は C の高さ）`);
}
