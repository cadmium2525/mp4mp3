/*
 * かなでる：耳コピ（書き起こし）と、2 つの音の聞き比べ（数値で）。
 * 参考曲を「かなでるで作り直す」ときの下書きと答え合わせに使う。
 *   beatGrid   … テンポと最初の拍の位置
 *   bassLine   … 1 マスごとの低音（倍音の和がいちばん大きい音）
 *   drumHits   … 打楽器だけを取り出して（HPSS）、キック・スネア・ハイハットの位置
 *   alignOffset… 2 つの音のずれ（秒）
 *   bandLevels / loudnessCurve … 帯域ごとの大きさ、1 秒ごとの大きさ
 *   pitchGram  … 半音ごとの行で描くスペクトログラム（比較の図に）
 */
import { magnitude, onsetEnvelope, BANDS } from './analyze.js';
import { midiToName } from './dsp.js';

const mono = (L, R) => { const m = new Float32Array(L.length); for (let i = 0; i < L.length; i++) m[i] = (L[i] + R[i]) * 0.5; return m; };
export { mono as toMono };

/** テンポ（bpm）と最初の拍（秒）。bpm を渡せば位置だけ探す */
export function beatGrid(x, sr, { bpm, tempoOf } = {}) {
  const { flux, hopSec } = onsetEnvelope(x, sr);
  const B = bpm || tempoOf?.(flux, hopSec) || 120;
  const per = 60 / B / hopSec;
  let best = { s: -1, ph: 0 };
  for (let ph = 0; ph < per; ph += 0.25) {
    let s = 0;
    for (let t = ph; t < flux.length; t += per) s += flux[Math.round(t)] || 0;
    if (s > best.s) best = { s, ph };
  }
  // 最初の拍：最初に音が出てから最初の格子の位置
  let first = 0;
  while (first < flux.length && flux[first] < 1e-3) first++;
  let off = best.ph * hopSec;
  const p = per * hopSec;
  while (off + p <= first * hopSec - 0.02) off += p;
  return { bpm: B, offset: Math.round(off * 1000) / 1000 };
}

/** 窓の長さ：マスの 2 倍ほど（2 の累乗、4096〜16384） */
const winFor = (step, sr) => { let n = 4096; while (n < step * sr * 2 && n < 16384) n *= 2; return n; };

/** 1 マスごとの低音。t0（秒）から step 秒ずつ count マス。lo〜hi は MIDI 番号 */
export function bassLine(x, sr, { t0 = 0, step = 0.25, count = 16, lo = 28, hi = 62 } = {}) {
  const N = winFor(step, sr), binHz = sr / N;
  const at = (mag, f) => { const k = Math.floor(f / binHz); let m = 0; for (let j = k - 1; j <= k + 2; j++) m = Math.max(m, mag[j] || 0); return m; };
  const out = [];
  for (let i = 0; i < count; i++) {
    const c = Math.round((t0 + (i + 0.5) * step) * sr) - N / 2;
    const mag = magnitude(x, c, N);
    let best = null, tot = 0;
    for (let m = lo; m <= hi; m++) {
      const f = 440 * Math.pow(2, (m - 69) / 12);
      const s = at(mag, f) + 0.6 * at(mag, 2 * f) + 0.4 * at(mag, 3 * f) + 0.3 * at(mag, 4 * f);
      tot += s;
      if (!best || s > best.s) best = { m, s };
    }
    // 静かなマスは休み
    out.push(best && best.s > 1e-4 && best.s > (tot / (hi - lo + 1)) * 1.3 ? midiToName(best.m) : '.');
  }
  return out;
}

/* ---------- 打楽器の取り出し（HPSS：時間方向の中央値＝持続音、周波数方向の中央値＝打楽器） ---------- */
export const DRUM_BANDS = { kick: [35, 120], snare: [1200, 4000], hat: [6000, 12000] };

function median(a, n) {
  // 小さい配列の中央値（挿入ソート）
  for (let i = 1; i < n; i++) { const v = a[i]; let j = i - 1; while (j >= 0 && a[j] > v) { a[j + 1] = a[j]; j--; } a[j + 1] = v; }
  return a[n >> 1];
}

/**
 * 打楽器の位置。t0 から step 秒（16 分など）ずつ count マス。
 * 戻り値 { kick: [0〜1...], snare: [...], hat: [...] }（その帯域での強さ。1 がその区間でいちばん強い）
 */
export function drumHits(x, sr, { t0 = 0, step = 0.125, count = 32 } = {}) {
  const N = 1024, hop = 256, nb = N / 2, binHz = sr / N, Kt = 9, Kf = 13;
  const a = Math.max(0, Math.round(t0 * sr) - Kt * hop), b = Math.round((t0 + count * step) * sr) + Kt * hop;
  const frames = Math.max(1, Math.floor((b - a) / hop));
  const S = [];
  for (let f = 0; f < frames; f++) S.push(Float32Array.from(magnitude(x, a + f * hop - N / 2, N)));
  const E = Object.fromEntries(Object.keys(DRUM_BANDS).map((k) => [k, new Float32Array(frames)]));
  const tv = new Float32Array(2 * Kt + 1), fv = new Float32Array(2 * Kf + 1);
  const ranges = Object.entries(DRUM_BANDS).map(([k, [lo, hi]]) => [k, Math.max(1, Math.floor(lo / binHz)), Math.min(nb - 1, Math.ceil(hi / binHz))]);
  for (let f = 0; f < frames; f++) {
    for (const [k, k0, k1] of ranges) {
      let p = 0;
      for (let bin = k0; bin <= k1; bin++) {
        let n1 = 0; for (let j = Math.max(0, f - Kt); j <= Math.min(frames - 1, f + Kt); j++) tv[n1++] = S[j][bin];
        let n2 = 0; for (let j = Math.max(0, bin - Kf); j <= Math.min(nb - 1, bin + Kf); j++) fv[n2++] = S[f][j];
        const H = median(tv, n1), P = median(fv, n2);
        const m = (P * P) / (H * H + P * P + 1e-20);
        p += (S[f][bin] * m) ** 2;
      }
      E[k][f] = p;
    }
  }
  const out = {};
  for (const k of Object.keys(DRUM_BANDS)) {
    const v = [];
    for (let i = 0; i < count; i++) {
      const c = (t0 + i * step) * sr;
      // マスの頭の少し前〜マスの 1/3 までの最大
      const f0 = Math.max(0, Math.floor((c - a - step * sr * 0.2) / hop)), f1 = Math.min(frames - 1, Math.ceil((c - a + step * sr * 0.35) / hop));
      let m = 0; for (let f = f0; f <= f1; f++) m = Math.max(m, E[k][f]);
      v.push(Math.sqrt(m));
    }
    const sorted = [...v].sort((p, q) => p - q);
    const ref = sorted[Math.floor(sorted.length * 0.95)] || 1;
    out[k] = v.map((y) => Math.min(1, y / (ref || 1)));
  }
  return out;
}

/** 強さ → ドラム譜の文字（かなでるの grid と同じ） */
export function hitsToGrid(v, { hi = 0.8, mid = 0.55, lo = 0.4 } = {}) {
  return v.map((y) => (y >= hi ? 'X' : y >= mid ? 'x' : y >= lo ? 'o' : '.')).join('');
}

/** 2 つの音のずれ（秒）：b を何秒うしろにずらすと a と重なるか（立ち上がりの相互相関、±range 秒） */
export function alignOffset(a, b, sr, range = 8) {
  const A = onsetEnvelope(a, sr), B = onsetEnvelope(b, sr);
  const n = Math.min(A.flux.length, B.flux.length), R = Math.round(range / A.hopSec);
  let best = { s: -Infinity, lag: 0 };
  for (let lag = -R; lag <= R; lag++) {
    let s = 0;
    for (let i = Math.max(0, -lag); i < n && i + lag < n; i += 2) s += A.flux[i + lag] * B.flux[i];
    if (s > best.s) best = { s, lag };
  }
  return Math.round(best.lag * A.hopSec * 1000) / 1000;
}

/** 区間 [t0, t1) 秒の帯域ごとの大きさ（dB、FFT の帯域和） */
export function bandLevels(x, sr, t0 = 0, t1 = x.length / sr) {
  const N = 4096, i0 = Math.max(0, Math.round(t0 * sr)), i1 = Math.min(x.length, Math.round(t1 * sr));
  const acc = new Float64Array(N / 2); let cnt = 0;
  for (let c = i0; c + N <= i1; c += N / 2) { const m = magnitude(x, c, N); for (let k = 0; k < N / 2; k++) acc[k] += m[k] * m[k]; cnt++; }
  const out = {};
  for (const b of BANDS) {
    let p = 0;
    for (let k = Math.ceil((b.lo * N) / sr); k < Math.min(N / 2, (b.hi * N) / sr); k++) p += acc[k];
    out[b.id] = Math.round(10 * Math.log10(p / Math.max(1, cnt) + 1e-20) * 10) / 10;
  }
  return out;
}

/** 1 秒ごとの大きさ（dB RMS） */
export function loudnessCurve(x, sr, offset = 0, seconds = Math.floor(x.length / sr), win = 1) {
  const out = [];
  for (let t = 0; t < seconds; t += win) {
    const i0 = Math.round((t + offset) * sr), n = Math.round(win * sr);
    let p = 0, c = 0;
    for (let i = Math.max(0, i0); i < i0 + n && i < x.length; i++) { p += x[i] * x[i]; c++; }
    out.push(10 * Math.log10(p / Math.max(1, n) + 1e-12));
  }
  return out;
}

export function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return ab / Math.sqrt(aa * bb || 1);
}

/**
 * 半音ごとの行のスペクトログラム（RGBA）。a〜b 秒、lo〜hi（MIDI）、幅 w ピクセル
 * 戻り値 { w, h, px }
 */
export function pitchGram(x, sr, a, b, { lo = 28, hi = 96, w = 700, rowH = 4, N = 8192 } = {}) {
  const rows = (hi - lo + 1) * 2, h = rows * rowH;
  const px = new Uint8ClampedArray(w * h * 4);
  const hop = ((b - a) * sr) / w;
  for (let c = 0; c < w; c++) {
    const mag = magnitude(x, Math.round(a * sr + c * hop) - N / 2, N);
    for (let r = 0; r < rows; r++) {
      const midi = hi - r / 2 + 0.25, f = 440 * Math.pow(2, (midi - 69) / 12);
      const k = (f * N) / sr, k0 = Math.floor(k);
      const m = Math.max(mag[k0] || 0, mag[k0 + 1] || 0);
      const d = 20 * Math.log10(m + 1e-9), u = Math.max(0, Math.min(1, (d + 75) / 60));
      const col = [255 * Math.min(1, u * 1.7), 255 * Math.max(0, u * 1.7 - 0.7), 40 + 320 * u * (1 - u)];
      for (let y = r * rowH; y < (r + 1) * rowH; y++) { const i = (y * w + c) * 4; px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2]; px[i + 3] = 255; }
    }
  }
  return { w, h, px };
}

/**
 * 上の声部：ベースの音のオクターブ・5 度の倍音（パワーコードで鳴る音）では説明できない音を、1 マスごとに強い順に。
 * 3 度・7 度など「和音の明るさ・切なさ」を決める音や、上で動くメロディーを拾うため。
 * bass は bassLine の結果（音名の配列）。lo〜hi は MIDI 番号（既定 C4〜C6）
 */
export function upperVoices(x, sr, { t0 = 0, step = 0.25, count = 16, bass = [], lo = 60, hi = 84, top = 2 } = {}) {
  const N = winFor(step, sr) >= 8192 ? 8192 : 4096, binHz = sr / N;
  const POW = [1, 2, 3, 4, 6, 8, 12, 16];
  const out = [];
  for (let i = 0; i < count; i++) {
    const mag = magnitude(x, Math.round((t0 + (i + 0.5) * step) * sr) - N / 2, N);
    const bn = bass[i] && bass[i] !== '.' ? bass[i] : null;
    const rootF = bn ? 440 * Math.pow(2, (noteToMidiSafe(bn) - 69) / 12) : 0;
    const fLo = 440 * Math.pow(2, (lo - 69 - 0.5) / 12), fHi = 440 * Math.pow(2, (hi - 69 + 0.5) / 12);
    const pk = [];
    for (let k = Math.max(2, Math.floor(fLo / binHz)); k < Math.min(N / 2 - 1, fHi / binHz); k++) {
      if (!(mag[k] > mag[k - 1] && mag[k] >= mag[k + 1])) continue;
      // 放物線補間で本当の周波数を
      const a = mag[k - 1], b = mag[k], c = mag[k + 1], d = (a - c) / (2 * (a - 2 * b + c) || 1);
      const f = (k + d) * binHz, m = 69 + 12 * Math.log2(f / 440), mr = Math.round(m);
      if (Math.abs(m - mr) > 0.3) continue;
      if (rootF && POW.some((h) => Math.abs(1200 * Math.log2(f / (h * rootF))) < 35)) continue;
      pk.push({ m: mr, db: 20 * Math.log10(b + 1e-9) });
    }
    pk.sort((p, q) => q.db - p.db);
    const seen = new Set(), res = [];
    for (const p of pk) { if (seen.has(p.m)) continue; seen.add(p.m); res.push({ n: midiToName(p.m), m: p.m, db: Math.round(p.db) }); if (res.length >= top) break; }
    out.push(res);
  }
  return out;
}
function noteToMidiSafe(n) {
  const m = /^([A-G])(#?)(-?\d+)$/.exec(n);
  if (!m) return 60;
  return { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12;
}

/**
 * 和音の推定：区間（マスの範囲）ごとに、ベースの音と上の声部から和音記号を当てる。
 * guess は analyze.js の guessChord（クロマ → 和音）を渡す
 */
export function harmonyOf(bass, uppers, guess, from, to) {
  const ch = new Array(12).fill(0), bc = new Array(12).fill(0);
  for (let i = from; i < to; i++) {
    if (bass[i] && bass[i] !== '.') { const pc = noteToMidiSafe(bass[i]) % 12; bc[pc] += 1; ch[pc] += 1.2; ch[(pc + 7) % 12] += 0.3; }
    (uppers[i] || []).forEach((u, k) => { ch[u.m % 12] += k === 0 ? 1 : 0.6; });
  }
  if (!ch.some((v) => v > 0)) return '—';
  return guess(ch, bc).name;
}

/**
 * 拍子の推定：1 拍ごとの「響き（クロマ）＋打楽器のリズム」が、何拍おきに似ているかで 3 拍子か 4 拍子かを決める。
 * リフやアルペジオは小節（または 2 小節）ごとにくり返すので、その周期が 3 の倍数か 4 の倍数かを見る。
 * 戻り値 { beats: 3 | 4, score: { 3: .., 4: .. }, sim: { 2: .., 3: .., 4: .., 6: .., 8: .. } }
 */
export function meterGuess(x, sr, { bpm, t0 = 0, t1 = x.length / sr } = {}) {
  const spb = 60 / bpm, N = 4096;
  const nBeats = Math.floor((t1 - t0) / spb);
  const { flux, hopSec } = onsetEnvelope(x.subarray(Math.max(0, Math.round(t0 * sr) - 2048), Math.min(x.length, Math.round(t1 * sr) + 4096)), sr);
  const fOff = (Math.max(0, Math.round(t0 * sr) - 2048) / sr) - t0;
  const feats = [];
  for (let b = 0; b < nBeats; b++) {
    const v = [];
    for (let h = 0; h < 2; h++) {
      const c = Math.round((t0 + (b + h * 0.5 + 0.25) * spb) * sr) - N / 2;
      const mag = magnitude(x, c, N);
      const ch = new Array(12).fill(0);
      for (let k = Math.ceil((55 * N) / sr); k < (1500 * N) / sr; k++) {
        const m = Math.round(69 + 12 * Math.log2((k * sr) / N / 440));
        ch[((m % 12) + 12) % 12] += mag[k] * mag[k];
      }
      const nrm = Math.hypot(...ch) || 1;
      v.push(...ch.map((q) => q / nrm));
    }
    // 16 分ごとの立ち上がり（4 つ）
    const on = [];
    for (let q = 0; q < 4; q++) {
      const t = (b + q * 0.25) * spb - fOff, i = Math.round(t / hopSec);
      let m = 0; for (let j = i - 2; j <= i + 2; j++) m = Math.max(m, flux[j] || 0);
      on.push(m);
    }
    const on2 = Math.hypot(...on) || 1;
    v.push(...on.map((q) => (q / on2) * 0.8));
    feats.push(v);
  }
  const cos = (a, b) => { let s = 0, na = 0, nb = 0; for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return s / Math.sqrt(na * nb || 1); };
  const sim = {};
  for (const L of [2, 3, 4, 6, 8]) { let s = 0, c = 0; for (let i = 0; i + L < feats.length; i++) { s += cos(feats[i], feats[i + L]); c++; } sim[L] = c ? Math.round((s / c) * 1000) / 1000 : 0; }
  // 和音（低音）の変わり目：変わり目が小節の頭にそろう周期を探す
  const low = [];
  for (let b = 0; b < nBeats; b++) {
    const mag = magnitude(x, Math.round((t0 + (b + 0.25) * spb) * sr) - N / 2, N);
    const ch = new Array(12).fill(0);
    for (let k = Math.ceil((40 * N) / sr); k < (330 * N) / sr; k++) { const m = Math.round(69 + 12 * Math.log2((k * sr) / N / 440)); ch[((m % 12) + 12) % 12] += mag[k] * mag[k]; }
    low.push(ch);
  }
  const nov = low.map((c, b) => (b ? 1 - cos(c, low[b - 1]) : 0));
  const contrast = (m) => {
    let best = 0;
    for (let p = 0; p < m; p++) {
      let a = 0, na = 0, o = 0, no = 0;
      nov.forEach((v, b) => { if (b === 0) return; if (b % m === p) { a += v; na++; } else { o += v; no++; } });
      best = Math.max(best, a / Math.max(1, na) - o / Math.max(1, no));
    }
    return best;
  };
  const cn = { 3: contrast(3), 4: contrast(4) };
  const score = { 3: Math.round((sim[3] + sim[6] + 2 * cn[3]) * 1000) / 1000, 4: Math.round((sim[4] + sim[8] + 2 * cn[4]) * 1000) / 1000 };
  return { beats: score[3] > score[4] ? 3 : 4, score, sim, change: { 3: Math.round(cn[3] * 1000) / 1000, 4: Math.round(cn[4] * 1000) / 1000 } };
}
