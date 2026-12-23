/*
 * つなぐ：音楽のビート（拍）を見つける。
 * - かなでるで作った曲：曲データのテンポ（BPM）と拍子から、正確な拍の時刻を出す
 * - そのほかの音楽：立ち上がりの強さ（かなでるの解析と同じ）→ テンポ推定 → 動的計画法で拍をたどる（Ellis 2007 の方法）
 * 結果は media.beats = { bpm, times: [拍の時刻（素材の中の秒）], bar: 1 小節の拍数, first: 最初の小節頭の番号 }
 */
import { onsetEnvelope, estimateTempo, magnitude } from '../../../daw/js/engine/analyze.js';

const r3 = (v) => Math.round(v * 1000) / 1000;

/** かなでるの曲データから（拍子 [n, d] → 1 小節の拍数） */
export function songBeats(song, duration) {
  const bpm = song?.bpm || 120;
  const [n, d] = song?.sig || [4, 4];
  const bar = Math.max(1, Math.round((n * 4) / d));
  const step = 60 / bpm;
  const times = [];
  for (let t = 0; t <= duration + 1e-6; t += step) times.push(r3(t));
  return { bpm, times, bar, first: 0, exact: true };
}

function mono(buf) {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const a = buf.getChannelData(0), b = buf.getChannelData(1);
  const m = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) m[i] = (a[i] + b[i]) * 0.5;
  return m;
}

/** 低い音（キック・ベース）と高い音（スネア・ハット）の立ち上がり（小節の頭を探すのに使う） */
function bandOnsets(x, sr, hop, frames) {
  const lo = new Float32Array(frames), hi = new Float32Array(frames);
  const aL = Math.exp((-2 * Math.PI * 150) / sr), aH = Math.exp((-2 * Math.PI * 2500) / sr);
  let yl = 0, yh = 0, px = 0;
  const eL = new Float32Array(frames), eH = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sl = 0, sh = 0;
    const s = f * hop, e = Math.min(x.length, s + hop);
    for (let i = s; i < e; i++) {
      yl = (1 - aL) * x[i] + aL * yl; // ローパス
      yh = aH * (yh + x[i] - px); // ハイパス
      px = x[i];
      sl += yl * yl; sh += yh * yh;
    }
    eL[f] = Math.log1p(sl * 1000); eH[f] = Math.log1p(sh * 1000);
  }
  for (let f = 1; f < frames; f++) { lo[f] = Math.max(0, eL[f] - eL[f - 1]); hi[f] = Math.max(0, eH[f] - eH[f - 1]); }
  return { lo, hi };
}

/** 和音の変わり目の強さ（拍ごと）：前の 2 拍と後ろの 2 拍の音の成分（クロマ）の違い。小節の頭で和音が変わりやすい */
function harmonicNovelty(x, sr, beatTimes) {
  const N = 4096, hop = 2048;
  const frames = Math.max(0, Math.floor((x.length - N) / hop));
  const chroma = new Float32Array(frames * 12);
  const mag = new Float32Array(N / 2);
  const pcOf = new Int8Array(N / 2).fill(-1);
  for (let k = 1; k < N / 2; k++) {
    const f = (k * sr) / N;
    if (f < 60 || f > 2100) continue;
    pcOf[k] = ((Math.round(12 * Math.log2(f / 440) + 69) % 12) + 12) % 12;
  }
  for (let f = 0; f < frames; f++) {
    magnitude(x, f * hop, N, mag);
    for (let k = 1; k < N / 2; k++) if (pcOf[k] >= 0) chroma[f * 12 + pcOf[k]] += mag[k];
  }
  const fps = sr / hop, c0 = N / 2 / sr;
  const beatChroma = beatTimes.map((t, i) => {
    const t1 = beatTimes[i + 1] ?? t + (t - (beatTimes[i - 1] ?? t - 0.5));
    const v = new Float32Array(12);
    for (let f = Math.max(0, Math.floor((t - c0) * fps)); f < Math.min(frames, Math.ceil((t1 - c0) * fps)); f++) for (let j = 0; j < 12; j++) v[j] += chroma[f * 12 + j];
    return v;
  });
  const cos = (a, b) => { let d = 0, na = 0, nb = 0; for (let j = 0; j < 12; j++) { d += a[j] * b[j]; na += a[j] * a[j]; nb += b[j] * b[j]; } return na && nb ? d / Math.sqrt(na * nb) : 1; };
  const sum = (i, j) => { const v = new Float32Array(12); for (let k = i; k < j; k++) if (beatChroma[k]) for (let q = 0; q < 12; q++) v[q] += beatChroma[k][q]; return v; };
  return beatTimes.map((_, i) => (i < 2 || i + 2 > beatTimes.length ? 0 : 1 - cos(sum(i - 2, i), sum(i, i + 2))));
}

/** 動的計画法で拍をたどる（拍の間隔がテンポからずれるほど減点） */
function trackBeats(onset, period, tight = 120) {
  const n = onset.length;
  // ならす（ガウス、幅は拍の 1/32 程度）
  const sm = new Float32Array(n);
  const w = Math.max(1, Math.round(period / 32));
  for (let i = 0; i < n; i++) {
    let s = 0, k = 0;
    for (let j = -2 * w; j <= 2 * w; j++) { const v = onset[i + j]; if (v === undefined) continue; const g = Math.exp(-0.5 * (j / w) ** 2); s += v * g; k += g; }
    sm[i] = s / k;
  }
  let mean = 0, sd = 0;
  for (const v of sm) mean += v;
  mean /= n;
  for (const v of sm) sd += (v - mean) ** 2;
  sd = Math.sqrt(sd / n) || 1;
  const local = sm.map((v) => v / sd);
  const score = new Float32Array(n), back = new Int32Array(n).fill(-1);
  const lo = Math.max(1, Math.round(period / 2)), hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let best = -Infinity, bi = -1;
    for (let p = Math.max(0, t - hi); p <= t - lo; p++) {
      const d = Math.log((t - p) / period);
      const s = score[p] - tight * d * d;
      if (s > best) { best = s; bi = p; }
    }
    if (bi >= 0 && best > 0) { score[t] = local[t] + best; back[t] = bi; }
    else score[t] = local[t];
  }
  // 最後の 1 拍の中で一番よい所からたどる
  let end = n - 1;
  for (let t = Math.max(0, n - Math.ceil(period)); t < n; t++) if (score[t] > score[end]) end = t;
  const beats = [];
  for (let t = end; t >= 0; t = back[t]) { beats.push(t); if (back[t] < 0) break; }
  beats.reverse();
  // 始まりと終わりの、ほとんど音のない所の拍は捨てる
  const th = 0.15 * Math.max(...local);
  while (beats.length && local[beats[0]] < th && beats.length > 2) beats.shift();
  while (beats.length && local[beats[beats.length - 1]] < th && beats.length > 2) beats.pop();
  return { beats, local };
}

/**
 * 音声から拍を探す（数秒の曲なら一瞬、3 分の曲で 1 秒前後）
 * @returns {{ bpm: number, times: number[], bar: number, first: number } | null}
 */
export function analyzeBeats(buf, tune = {}) {
  if (!buf || buf.duration < 4) return null;
  // 既定値は、かなでるの 18 スタイル × 2 曲で調べて決めた（拍の F 値 0.89・小節の頭 92%・ずれ 1ms 以内）
  const { lowW = 4, offset: off0 = 0, hiW = 0.5, harmW = 1, kickW = 0.25 } = tune;
  const sr = buf.sampleRate;
  const x = mono(buf);
  const { flux, hopSec } = onsetEnvelope(x, sr, 0.01);
  if (flux.length < 200) return null;
  const hop = Math.round(sr * hopSec);
  const { lo, hi } = bandOnsets(x, sr, hop, flux.length);
  const bpm = estimateTempo(flux, hopSec);
  if (!bpm) return null;
  // 低い音（キック）の立ち上がりも混ぜて、裏拍に乗りにくくする
  const norm = (a) => { let m = 0; for (const v of a) m = Math.max(m, v); return m || 1; };
  const nf = norm(flux), nl = norm(lo);
  const env = flux.map((v, i) => v / nf + (lowW * (lo[i] || 0)) / nl);
  const period = 60 / bpm / hopSec;
  const { beats } = trackBeats(env, period);
  if (beats.length < 4) return null;
  // 立ち上がりの時刻は窓の真ん中より少し前（クリック音で合わせた補正）
  const N = 1024;
  const offset = (N / 2) / sr - 0.012 + off0;
  const times = beats.map((f) => r3(f * hopSec + offset));
  // 小節の頭：和音が変わる所（前後 2 拍の音の成分の違い）＋ キックが強くスネアが弱い位置
  const bar = 4;
  const at = (arr, f) => Math.max(arr[f] || 0, arr[f - 1] || 0, arr[f + 1] || 0, arr[f + 2] || 0);
  const nov = harmW ? harmonicNovelty(x, sr, times) : times.map(() => 0);
  const nLo = norm(lo), nHi = norm(hi);
  let novMax = 0; for (const v of nov) novMax = Math.max(novMax, v);
  let first = 0, bestS = -Infinity;
  for (let ph = 0; ph < bar; ph++) {
    let s = 0, k = 0;
    for (let i = ph; i < beats.length; i += bar) { s += (harmW * nov[i]) / (novMax || 1) + kickW * (at(lo, beats[i]) / nLo - hiW * (at(hi, beats[i]) / nHi)); k++; }
    s /= Math.max(1, k);
    if (s > bestS) { bestS = s; first = ph; }
  }
  return { bpm: Math.round(bpm * 10) / 10, times, bar, first };
}

/** 拍を半分（1 つおき）にする・倍（間に足す）にする（テンポの取り違えの手直し） */
export function halveBeats(b) {
  const times = b.times.filter((_, i) => (((i - (b.first || 0)) % 2) + 2) % 2 === 0);
  return { ...b, bpm: Math.round((b.bpm / 2) * 10) / 10, times, first: Math.floor((b.first || 0) / 2) % Math.max(1, (b.bar || 4) / 2) };
}
export function doubleBeats(b) {
  const times = [];
  b.times.forEach((t, i) => { times.push(t); const n = b.times[i + 1]; if (n != null) times.push(r3((t + n) / 2)); });
  return { ...b, bpm: Math.round(b.bpm * 2 * 10) / 10, times, first: b.first * 2 };
}

/**
 * 動画全体の中の拍の時刻（音のブロックの位置・使う範囲・くり返しを反映）
 * @returns {{ t: number, down: boolean }[]}（時刻順）
 */
export function beatTimeline(project, total) {
  const out = [];
  for (const a of project.audios || []) {
    const b = project.media[a.media]?.beats;
    if (!b || !b.times?.length || a.sfx) continue;
    const len = a.out - a.in;
    const end = a.loop ? total : Math.min(total, a.start + len);
    for (let rep = 0; rep < (a.loop ? 200 : 1); rep++) {
      const base = a.start + rep * len;
      if (base >= end) break;
      b.times.forEach((bt, i) => {
        if (bt < a.in || bt > a.out) return;
        const t = base + (bt - a.in);
        if (t >= 0 && t <= end + 1e-6) out.push({ t: r3(t), down: (((i - (b.first || 0)) % (b.bar || 4)) + (b.bar || 4)) % (b.bar || 4) === 0 });
      });
      if (!(len > 0)) break;
    }
  }
  out.sort((p, q) => p.t - q.t);
  // 同じ時刻（複数の BGM）はまとめる
  return out.filter((x, i) => !i || x.t - out[i - 1].t > 0.02);
}

/** 拍に合わせた効果のための BPM と位相（最初の拍の時刻）を、動画全体の時刻で返す */
export function beatGrid(project, total) {
  const bt = beatTimeline(project, total);
  if (bt.length < 2) return null;
  const a = (project.audios || []).find((x) => project.media[x.media]?.beats && !x.sfx);
  const b = project.media[a.media].beats;
  const down = bt.find((x) => x.down) || bt[0];
  return { bpm: b.bpm, phase: down.t, bar: b.bar || 4 };
}

/* ---------- 別スレッドで解析（長い曲でも画面が固まらないように） ---------- */

let worker = null, seq = 0;
const waiting = new Map();

/** 音声から拍を探す（Worker が使えればそちらで） */
export function detectBeats(buf) {
  const data = Float32Array.from(mono(buf));
  const sr = buf.sampleRate;
  try {
    if (!worker) {
      worker = new Worker(new URL('./beatworker.js', import.meta.url), { type: 'module' });
      worker.onmessage = (e) => {
        const w = waiting.get(e.data.id);
        if (!w) return;
        waiting.delete(e.data.id);
        e.data.error ? w.reject(new Error(e.data.error)) : w.resolve(e.data.beats);
      };
      worker.onerror = () => { for (const w of waiting.values()) w.fallback(); waiting.clear(); worker = null; };
    }
    const id = ++seq;
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject, fallback: () => { try { resolve(analyzeBeats(buf)); } catch (err) { reject(err); } } });
      worker.postMessage({ id, data, sr }, [data.buffer]);
    });
  } catch {
    return Promise.resolve(analyzeBeats(buf));
  }
}
