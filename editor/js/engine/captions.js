/*
 * つなぐ：台本から字幕を作る。
 * 話している内容（台本）を字幕の長さに区切り、声の切れ目（間）に合わせて時刻を割り当てる。
 * 音声認識は使わない（外部サービスなし・端末の中だけで動く）。
 *
 * 1. 台本を区切る：改行 → 文末（。！？）→ 読点（、）→ 長さの順で、1 枚の字幕が長くなりすぎないように
 * 2. 声の区間（voice.js）を「話している時間だけをつないだ時計」に直し、文字数に比例した位置に区切りを置く
 * 3. その近くに声の切れ目があれば、そこへ寄せる（動的計画法で全体のずれが最小になるように）
 */
import { graphemes } from './text.js';

const PUNCT = /[\s、。，．,.!?！？「」『』（）()…・ー〜~"'“”]/u;

/** 字幕の文字数（記号や空白は数えない） */
export function captionWeight(s) {
  return Math.max(1, graphemes(s).filter((c) => !PUNCT.test(c)).length);
}

/** 1 行を maxChars 文字くらいまでに分ける（なるべく句読点で、なるべく同じ長さに） */
function chunkLine(line, maxChars) {
  const gs = graphemes(line);
  if (gs.length <= maxChars) return [line];
  const mid = gs.length / 2;
  let best = -1, bestScore = Infinity;
  for (let i = 1; i < gs.length - 1; i++) {
    const c = gs[i - 1];
    // 区切りやすさ：文末 > 読点・空白 > ひらがなの後に漢字・カタカナが来る所（文節の切れ目の目安）
    let prio = 0;
    if (/[。！？!?]/u.test(c)) prio = 3;
    else if (/[、，,\s]/u.test(c)) prio = 2;
    else if (/[\u3041-\u309f]/u.test(c) && /[\u4e00-\u9fff\u30a0-\u30ff]/u.test(gs[i])) prio = 1;
    if (!prio) continue;
    const score = Math.abs(i - mid) / gs.length - prio * 0.18;
    if (score < bestScore) { bestScore = score; best = i; }
  }
  if (best < 0 || best < gs.length * 0.2 || best > gs.length * 0.8) best = Math.round(mid);
  return [...chunkLine(gs.slice(0, best).join('').trim(), maxChars), ...chunkLine(gs.slice(best).join('').trim(), maxChars)].filter(Boolean);
}

/** 台本を字幕のかたまりに分ける。文末の「。」は字幕では消す */
export function splitScript(script, maxChars = 16) {
  const out = [];
  for (const raw of String(script).replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    // 文末で区切る（「」の中は区切らない）
    const sentences = [];
    let cur = '', depth = 0;
    for (const c of graphemes(line)) {
      cur += c;
      if (/[「『（(]/u.test(c)) depth++;
      if (/[」』）)]/u.test(c)) depth = Math.max(0, depth - 1);
      if (!depth && /[。！？!?]/u.test(c)) { sentences.push(cur); cur = ''; }
    }
    if (cur.trim()) sentences.push(cur);
    // 短い文はつなげる（1 枚が短すぎると読みにくい）
    const joined = [];
    for (const s of sentences.map((x) => x.trim()).filter(Boolean)) {
      const p = joined[joined.length - 1];
      if (p && graphemes(p).length + graphemes(s).length <= maxChars * 0.6) joined[joined.length - 1] = p + s;
      else joined.push(s);
    }
    for (const s of joined) out.push(...chunkLine(s.replace(/[。．.]+$/u, ''), maxChars));
  }
  return out.map((s) => s.replace(/[。．.]+$/u, '').trim()).filter(Boolean);
}

/**
 * 字幕のかたまりに時刻を割り当てる。
 * @param {string[]} chunks
 * @param {number[][]} voice 声の区間（タイムラインの秒）。細かい切れ目まで拾ったもの
 * @param {number} total 動画の長さ
 * @returns {{ text: string, start: number, end: number }[]}
 */
export function alignCaptions(chunks, voice, total, tune = {}) {
  const n = chunks.length;
  if (!n) return [];
  const r2 = (v) => Math.round(v * 100) / 100;
  const v = (voice || []).filter(([a, b]) => b > a && a < total);
  if (!v.length) {
    // 声が見つからないときは均等に並べる
    const d = total / n;
    return chunks.map((text, i) => ({ text, start: r2(i * d), end: r2(Math.min(total, (i + 1) * d)) }));
  }
  // 話している時間だけをつないだ時計（speech time）
  const cum = [0];
  for (const [a, b] of v) cum.push(cum[cum.length - 1] + (b - a));
  const S = cum[cum.length - 1];
  const toReal = (st) => {
    for (let i = 0; i < v.length; i++) if (st <= cum[i + 1]) return v[i][0] + (st - cum[i]);
    return v[v.length - 1][1];
  };
  // 文字数に比例した区切りの位置（speech time）
  const w = chunks.map(captionWeight);
  const W = w.reduce((a, b) => a + b, 0);
  const E = [];
  let acc = 0;
  for (let k = 0; k < n - 1; k++) { acc += w[k]; E.push((S * acc) / W); }
  // 声の切れ目（区間と区間の間）
  const P = [];
  for (let i = 0; i < v.length - 1; i++) P.push({ st: cum[i + 1], g0: v[i][1], g1: v[i + 1][0], len: v[i + 1][0] - v[i][1] });
  const m = P.length;
  const unit = S / n; // 1 枚あたりの平均の長さ
  const { dist = 3, bonus = 1, noPause = 0.5, skip = 0.2 } = tune; // 合成した話し方 360 通りで調整した値
  const matchCost = (k, j) => {
    const d = (P[j].st - E[k]) / unit;
    return d * d * dist - Math.min(1, P[j].len / 0.6) * bonus;
  };
  const NO_PAUSE = noPause; // 切れ目のない所で区切る
  const skipCost = (j) => Math.min(1.2, P[j].len / 0.9) * skip; // 長い間を区切りに使わない
  // 動的計画法（区切り k と 切れ目 j の対応づけ）
  const K = n - 1;
  const INF = 1e18;
  const dp = Array.from({ length: K + 1 }, () => new Float64Array(m + 1).fill(INF));
  const from = Array.from({ length: K + 1 }, () => new Int8Array(m + 1));
  dp[0][0] = 0;
  for (let k = 0; k <= K; k++) {
    for (let j = 0; j <= m; j++) {
      const cur = dp[k][j];
      if (cur >= INF) continue;
      if (k < K && j < m) { const c = cur + matchCost(k, j); if (c < dp[k + 1][j + 1]) { dp[k + 1][j + 1] = c; from[k + 1][j + 1] = 1; } }
      if (k < K) { const c = cur + NO_PAUSE; if (c < dp[k + 1][j]) { dp[k + 1][j] = c; from[k + 1][j] = 2; } }
      if (j < m) { const c = cur + skipCost(j); if (c < dp[k][j + 1]) { dp[k][j + 1] = c; from[k][j + 1] = 3; } }
    }
  }
  // たどって区切りの時刻を決める
  const cut = new Array(K);
  let k = K, j = m;
  while (k > 0 || j > 0) {
    const f = from[k][j];
    if (f === 1) { cut[k - 1] = { pause: P[j - 1] }; k--; j--; }
    else if (f === 2) { cut[k - 1] = { at: toReal(E[k - 1]) }; k--; }
    else { j--; }
  }
  const out = [];
  let start = v[0][0];
  for (let i = 0; i < n; i++) {
    const c = cut[i];
    let end, next;
    if (!c) { end = Math.min(total, v[v.length - 1][1] + 0.3); next = end; }
    else if (c.pause) { end = Math.min(c.pause.g1, c.pause.g0 + 0.35); next = c.pause.g1; }
    else { end = c.at; next = c.at; }
    out.push({ text: chunks[i], start, end: Math.max(end, start + 0.2) });
    start = next;
  }
  // 短すぎるものは、次が始まるまで伸ばす（最低 0.7 秒）
  for (let i = 0; i < out.length; i++) {
    const lim = i + 1 < out.length ? out[i + 1].start : total;
    if (out[i].end - out[i].start < 0.7) out[i].end = Math.min(lim, out[i].start + 0.7);
    out[i].start = r2(out[i].start);
    out[i].end = r2(Math.min(total, Math.max(out[i].end, out[i].start + 0.1)));
  }
  return out;
}
