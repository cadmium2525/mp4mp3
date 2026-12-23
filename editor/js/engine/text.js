/*
 * つなぐ：テキスト（テロップ・字幕・タイトル・ロゴ）の描画。
 *
 * - 出かた（anim）：全体で動くもの（フェード・ポップ・ズーム・ドン…）と、1 文字ずつ時間差で動くもの
 *   （1文字ずつズーム・落下・回転・めくる・解読…）。charDelay（文字の間隔の秒）・charOrder（順番）・charDur で調整
 * - 消えかた（exit）：フェード・縮む・広がって消える・1 文字ずつ…
 * - ずっと続く動き（loop）：鼓動・ふわふわ・波・バウンス・ぷるぷる・虹色…
 * - 字間（spacing）・行間（lineHeight）、カラオケ風の塗り替え（karaoke）
 *
 * 描く順は「立体 → ふち（太い順）→ 光彩 → 文字」。1 文字ずつ動いていても、ふちが隣の文字の上に重ならない。
 * どれも時刻 t だけで決まるので、プレビューと書き出しで同じ絵になる。
 */
import { withMotion, paint, EASINGS } from './fx.js';
import { FONTS } from './fonts.js';

/* ---------- 一覧（編集画面・検査・説明で使う） ---------- */

/** 出かた。chars: true は 1 文字ずつ */
export const TEXT_ANIMS = {
  none: { label: 'なし' },
  fade: { label: 'フェード' },
  pop: { label: 'ポップ' },
  slide: { label: 'スライド' },
  zoom: { label: 'ズーム' },
  stamp: { label: 'ドン！' },
  drop: { label: '落ちてくる' },
  typewriter: { label: 'タイプ' },
  charpop: { label: 'ポップ', chars: true },
  charzoom: { label: 'ズーム', chars: true },
  charfade: { label: 'フェード', chars: true },
  charrise: { label: '下から', chars: true },
  chardrop: { label: '落下', chars: true },
  charspin: { label: '回転', chars: true },
  charflip: { label: 'めくる', chars: true },
  charslide: { label: '横から', chars: true },
  scramble: { label: '解読', chars: true },
};

/** 消えかた */
export const TEXT_EXITS = {
  none: { label: 'なし' },
  fade: { label: 'フェード' },
  pop: { label: '縮む' },
  zoom: { label: '広がる' },
  slide: { label: '下へ' },
  charfade: { label: 'フェード', chars: true },
  charzoom: { label: '広がる', chars: true },
  chardrop: { label: '落ちる', chars: true },
  charrise: { label: '上へ', chars: true },
};

/** ずっと続く動き */
export const TEXT_LOOPS = {
  none: { label: 'なし' },
  pulse: { label: '鼓動' },
  float: { label: 'ふわふわ' },
  swing: { label: 'ゆらゆら' },
  shake: { label: 'ぶるぶる' },
  blink: { label: '点滅' },
  wave: { label: '波', chars: true },
  bounce: { label: '跳ねる', chars: true },
  jitter: { label: 'ぷるぷる', chars: true },
  rainbow: { label: '虹色', chars: true },
};

export const CHAR_ORDERS = { start: '前から', end: '後ろから', center: '中央から', edges: '両端から', random: 'ランダム' };

/* ---------- 小道具 ---------- */

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const rnd = (i, k = 0) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
const bounceOut = (p) => {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
};
const hashStr = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0) % 100000; };

let segmenter;
/** 書記素（見た目の 1 文字）に分ける。絵文字や濁点つきの文字が割れないように */
export function graphemes(s) {
  if (segmenter === undefined) {
    try { segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null; } catch { segmenter = null; }
  }
  return segmenter ? Array.from(segmenter.segment(String(s)), (x) => x.segment) : Array.from(String(s));
}

const isSpace = (c) => /^\s+$/.test(c);

/** 字間を含めた 1 行の幅 */
function lineWidth(ctx, s, sp) {
  const w = ctx.measureText(s).width;
  if (!sp) return w;
  const n = graphemes(s).length;
  return w + sp * Math.max(0, n - 1);
}

// 行の頭に来てはいけない文字（句読点・閉じかっこ・小さい文字・のばし棒）。前の行の終わりにぶら下げる
const NO_START = /^[、。，．,.!！?？)）\]］}｝」』】〉》〕"'’”ーぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ…‥・：；:;～〜％%]$/u;

/** balance：長い行を、同じくらいの長さの行に分ける（字幕向け） */
function wrapLines(ctx, text, maxW, sp, balance = false) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let limit = maxW;
    if (balance) {
      const w = lineWidth(ctx, para, sp);
      if (w > maxW) limit = Math.min(maxW, (w / Math.ceil(w / maxW)) * 1.08);
    }
    let line = '';
    for (const ch of graphemes(para)) {
      const test = line + ch;
      if (line && lineWidth(ctx, test, sp) > limit && !NO_START.test(ch)) {
        // 英単語の途中ならスペースで折り返す
        const spc = line.lastIndexOf(' ');
        if (spc > 0 && /\w/.test(ch)) {
          lines.push(line.slice(0, spc));
          line = line.slice(spc + 1) + ch;
        } else {
          lines.push(line);
          line = ch;
        }
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

/** ふちの一覧（太い順）。strokes 配列と、従来の stroke/strokeWidth の両方に対応 */
export function strokeList(tx) {
  const list = [];
  for (const s of tx.strokes || []) if (s && s.color && s.width > 0) list.push(s);
  if (tx.stroke && tx.strokeWidth > 0) list.push({ color: tx.stroke, width: tx.strokeWidth });
  return list.sort((a, b) => b.width - a.width);
}

/** 数字のカウント：count = { from, to, dur, decimals, sep, ease, delay }。text の中の {n} を数字に置き換える（なければ全体） */
export function countText(tx, t) {
  const c = tx.count;
  if (!c || t == null) return tx.text;
  const u = Math.min(1, Math.max(0, (t - tx.start - (c.delay || 0)) / Math.max(0.05, c.dur ?? 1.2)));
  const e = c.ease === 'linear' ? u : 1 - (1 - u) ** 3;
  const v = (c.from ?? 0) + ((c.to ?? 100) - (c.from ?? 0)) * e;
  const d = c.decimals ?? 0;
  let str = v.toFixed(d);
  if (c.sep !== false) str = str.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return String(tx.text).includes('{n}') ? String(tx.text).replace('{n}', str) : str;
}

/* ---------- 配置 ---------- */

/** 文字の配置（行・幅・外枠）。描画とドラッグの当たり判定の両方で使う */
export function textLayout(ctx, W, H, tx) {
  const font = FONTS[tx.font] || FONTS.gothic;
  let px = Math.max(8, (tx.size || 0.075) * Math.min(W, H) * (tx.scale ?? 1));
  ctx.font = `${font.weight} ${px}px ${font.family}`;
  let sp = (Number(tx.spacing) || 0) * px;
  // maxWidth：折り返す幅（画面の幅に対する割合。既定 0.9）
  const maxW = W * (Number(tx.maxWidth) > 0 ? Math.min(1, Number(tx.maxWidth)) : 0.9);
  // fit：はみ出すときは文字を少し小さくして 1 行に収める（true = 0.75 倍まで）。それでも入らなければ同じくらいの長さの行に分ける
  const fit = tx.fit === true ? 0.75 : Number(tx.fit) > 0 ? Math.min(1, Number(tx.fit)) : 0;
  let balance = false;
  if (fit) {
    const natural = Math.max(...String(tx.text).split('\n').map((l) => lineWidth(ctx, l, sp)));
    if (natural > maxW) {
      const k = maxW / natural;
      if (k >= fit) {
        px = Math.max(8, px * k * 0.995);
        ctx.font = `${font.weight} ${px}px ${font.family}`;
        sp = (Number(tx.spacing) || 0) * px;
      } else balance = true;
    }
  }
  const lines = wrapLines(ctx, tx.text, maxW, sp, balance);
  const lh = px * (Number(tx.lineHeight) > 0 ? Number(tx.lineHeight) : 1.28);
  const widths = lines.map((l) => lineWidth(ctx, l, sp));
  const bw = Math.max(1, ...widths);
  const bh = lh * lines.length;
  const maxStroke = strokeList(tx)[0]?.width || 0;
  const pad = tx.bg ? px * 0.35 : maxStroke * px;
  // anchor：x が文字のかたまりの左端（left）・右端（right）・真ん中（既定）
  const cx = tx.x * W + (tx.anchor === 'left' ? bw / 2 : tx.anchor === 'right' ? -bw / 2 : 0), cy = tx.y * H;
  return { px, lh, sp, lines, widths, bw, cx, cy, box: { x: cx - bw / 2 - pad, y: cy - bh / 2 - pad, w: bw + pad * 2, h: bh + pad * 2 } };
}

/** テキストの外枠など（t を渡すと動きも反映） */
export function measureText(ctx, W, H, tx, t) {
  if (t != null) { tx = withMotion(tx, t); if (tx.count) tx = { ...tx, text: countText(tx, t) }; }
  return textLayout(ctx, W, H, tx);
}

/* ---------- 時間の動き ---------- */

/** 消えかた（exit）。古い形式の animOut（true/false）にも対応 */
export function exitOf(tx) {
  if (tx.exit) return tx.exit;
  if (tx.animOut === false) return 'none';
  if (tx.animOut === true) return 'fade';
  return tx.anim && tx.anim !== 'none' ? 'fade' : 'none';
}

const WHOLE_IN = { fade: 0.3, pop: 0.3, slide: 0.3, zoom: 0.45, stamp: 0.3, drop: 0.65 };

/** 全体の出かた・消えかた・ずっと続く動き → { alpha, s, dx, dy(文字の高さに対する割合), rot(ラジアン) } */
function wholeState(tx, t) {
  const local = t - tx.start, remain = tx.end - t;
  const st = { alpha: 1, s: 1, dx: 0, dy: 0, rot: 0 };
  const a = tx.anim || 'none';
  const inDur = WHOLE_IN[a];
  if (inDur) {
    const p = clamp01(local / inDur);
    switch (a) {
      case 'fade': st.alpha = p; break;
      case 'pop': st.s = p < 0.7 ? 0.6 + (0.48 * p) / 0.7 : 1.08 - (0.08 * (p - 0.7)) / 0.3; st.alpha = Math.min(1, p * 2); break;
      case 'slide': st.dy = (1 - EASINGS.out(p)) * 0.4; st.alpha = p; break;
      case 'zoom': st.s = 1 + 1.2 * (1 - EASINGS.out(p)); st.alpha = Math.min(1, p * 2); break;
      case 'stamp': st.s = p < 0.55 ? 1.9 - 1.0 * EASINGS.in(p / 0.55) : 0.9 + 0.1 * EASINGS.out((p - 0.55) / 0.45); st.alpha = Math.min(1, p * 4); break;
      case 'drop': st.dy = -1.6 * (1 - bounceOut(p)); st.alpha = Math.min(1, p * 5); break;
    }
  }
  const ex = exitOf(tx);
  const OUT = ex === 'fade' ? 0.2 : 0.3;
  if (!TEXT_EXITS[ex]?.chars && ex !== 'none' && remain < OUT) {
    const q = clamp01(1 - remain / OUT);
    switch (ex) {
      case 'fade': st.alpha *= 1 - q; break;
      case 'pop': st.s *= 1 - EASINGS.in(q); st.alpha *= 1 - q * q; break;
      case 'zoom': st.s *= 1 + 0.6 * q; st.alpha *= 1 - q; break;
      case 'slide': st.dy += 0.5 * EASINGS.in(q); st.alpha *= 1 - q; break;
      default: st.alpha *= 1 - q;
    }
  }
  // ずっと続く動きは動画全体の時刻で決める（分割しても動きが途切れない）
  switch (tx.loop) {
    case 'pulse': st.s *= 1 + 0.06 * Math.sin(t * Math.PI * 2 * 1.2); break;
    case 'float': st.dy += 0.12 * Math.sin(t * Math.PI * 2 * 0.6); break;
    case 'swing': st.rot += (6 * Math.PI / 180) * Math.sin(t * Math.PI * 2 * 0.8); break;
    case 'shake': st.rot += (4 * Math.PI / 180) * Math.sin(t * Math.PI * 2 * 6); st.dx += 0.03 * Math.sin(t * 47); break;
    case 'blink': st.alpha *= 0.55 + 0.45 * Math.cos(t * Math.PI * 2 * 1.5); break;
  }
  return st;
}

/** 1 文字ずつの登場（p：その文字の進み 0〜1） */
const CHAR_IN = {
  charfade: (p) => ({ alpha: p }),
  charpop: (p) => ({ alpha: Math.min(1, p * 3), s: Math.max(0, EASINGS.back(p)) }),
  charzoom: (p) => { const e = EASINGS.out(p); return { alpha: Math.min(1, p * 2.2), s: 1 + 1.8 * (1 - e) }; },
  charrise: (p) => { const e = EASINGS.out(p); return { alpha: p, dy: 0.75 * (1 - e) }; },
  chardrop: (p) => ({ alpha: Math.min(1, p * 5), dy: -1.5 * (1 - bounceOut(p)) }),
  charspin: (p) => { const e = EASINGS.out(p); return { alpha: Math.min(1, p * 2), rot: -Math.PI * (1 - e), s: 0.2 + 0.8 * e }; },
  charflip: (p) => { const e = EASINGS.out(p); return { alpha: p > 0 ? 1 : 0, sx: Math.max(0.02, Math.sin((e * Math.PI) / 2)) }; },
  charslide: (p) => { const e = EASINGS.out(p); return { alpha: p, dx: -1.0 * (1 - e) }; },
  scramble: (p) => ({ alpha: p > 0 ? 1 : 0 }),
};

/** 1 文字ずつの退場（q：その文字の進み 0〜1） */
const CHAR_OUT = {
  charfade: (q) => ({ alpha: 1 - q }),
  charzoom: (q) => ({ alpha: 1 - q, s: 1 + 1.4 * EASINGS.in(q) }),
  chardrop: (q, i) => ({ alpha: 1 - EASINGS.in(q), dy: 1.8 * EASINGS.in(q), rot: (i % 2 ? 1 : -1) * 0.7 * q }),
  charrise: (q) => ({ alpha: 1 - q, dy: -0.8 * EASINGS.in(q) }),
};

const CHAR_DUR = { scramble: 0.7, chardrop: 0.6, charzoom: 0.42 };

/** 文字の順番 → 何番目に動くか（0 から） */
function orderRanks(n, order, seed) {
  const r = new Array(n);
  const mid = (n - 1) / 2;
  if (order === 'random') {
    const idx = [...Array(n).keys()].sort((a, b) => rnd(a + 1, seed) - rnd(b + 1, seed));
    idx.forEach((k, j) => { r[k] = j; });
    return r;
  }
  for (let i = 0; i < n; i++) {
    r[i] = order === 'end' ? n - 1 - i : order === 'center' ? Math.abs(i - mid) : order === 'edges' ? mid - Math.abs(i - mid) : i;
  }
  return r;
}

const SCRAMBLE = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digit: '0123456789',
  kana: 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン',
  sym: '#$%&*+=?@!<>/',
};
function scrambleChar(ch, i, k) {
  const pool = /[A-Z]/.test(ch) ? SCRAMBLE.upper : /[a-z]/.test(ch) ? SCRAMBLE.lower : /[0-9]/.test(ch) ? SCRAMBLE.digit : /[\u3040-\u30ff\u3400-\u9fff]/.test(ch) ? SCRAMBLE.kana : SCRAMBLE.sym;
  return pool[Math.floor(rnd(i * 7 + 3, k) * pool.length)];
}

/** 1 文字ずつ動かす必要があるか */
function needsChars(tx) {
  return !!(TEXT_ANIMS[tx.anim]?.chars || TEXT_EXITS[exitOf(tx)]?.chars || TEXT_LOOPS[tx.loop]?.chars || tx.anim === 'typewriter' || Number(tx.spacing));
}

/* ---------- 描画 ---------- */

/**
 * 描く文字のかたまり（1 文字ずつ動かすときは 1 文字、そうでなければ 1 行）の一覧
 * 各要素：{ s, x(左端), w, y(中心), i0(先頭の文字番号), n(文字数), alpha, s, sx, dx, dy, rot, color }
 */
function buildGlyphs(ctx, m, tx, t) {
  const local = t - tx.start;
  const out = [];
  const lefts = m.widths.map((w) => (tx.align === 'left' ? m.cx - m.bw / 2 : tx.align === 'right' ? m.cx + m.bw / 2 - w : m.cx - w / 2));
  const top = m.cy - (m.lh * m.lines.length) / 2 + m.lh / 2;
  if (!needsChars(tx)) {
    let i0 = 0;
    m.lines.forEach((line, li) => {
      const n = graphemes(line).length;
      out.push({ s: line, x: lefts[li], w: m.widths[li], y: top + li * m.lh, i0, n, alpha: 1, sc: 1, sx: 1, dx: 0, dy: 0, rot: 0 });
      i0 += n;
    });
    return out;
  }
  // 1 文字ずつ：位置は「前までの文字列の幅＋字間」で決める（カーニングも反映される）
  const chars = [];
  m.lines.forEach((line, li) => {
    const gs = graphemes(line);
    let prefix = '';
    gs.forEach((ch, k) => {
      const x = lefts[li] + ctx.measureText(prefix).width + m.sp * k;
      chars.push({ s: ch, x, w: ctx.measureText(ch).width, y: top + li * m.lh, line: li, space: isSpace(ch) });
      prefix += ch;
    });
  });
  const vis = chars.filter((c) => !c.space);
  const N = vis.length;
  const seed = hashStr(tx.id || tx.text);
  const ranks = orderRanks(N, tx.charOrder || 'start', seed);
  const maxRank = N ? Math.max(...ranks) : 0;
  const dur = Math.max(0.1, tx.end - tx.start);
  const inName = TEXT_ANIMS[tx.anim]?.chars ? tx.anim : null;
  const D = Number(tx.charDur) > 0 ? Number(tx.charDur) : CHAR_DUR[inName] || 0.45;
  // 文字の間隔：指定がなければ、全体で 0.6 秒くらいに収まるように
  let stg = Number(tx.charDelay) >= 0 && tx.charDelay != null ? Number(tx.charDelay) : Math.min(0.09, Math.max(0.025, 0.6 / Math.max(1, maxRank)));
  // 表示時間の半分を超えないように詰める
  if (inName && maxRank > 0 && maxRank * stg + D > dur * 0.6) stg = Math.max(0, (dur * 0.6 - D) / maxRank);
  const exName = exitOf(tx);
  const outFn = TEXT_EXITS[exName]?.chars ? CHAR_OUT[exName] : null;
  const DO = 0.35;
  const stgOut = Math.min(stg || 0.04, 0.04);
  const exitLen = DO + maxRank * stgOut;
  const exitStart = tx.end - Math.min(exitLen, dur * 0.4);
  const typed = tx.anim === 'typewriter' ? Math.floor(local * (tx.typeSpeed || 14)) + 1 : Infinity;
  let vi = 0, ci = 0;
  for (const c of chars) {
    const g = { s: c.s, x: c.x, w: c.w, y: c.y, i0: ci, n: 1, alpha: 1, sc: 1, sx: 1, dx: 0, dy: 0, rot: 0, line: c.line };
    ci++;
    if (c.space) { if (ci > typed) g.alpha = 0; out.push(g); continue; }
    const i = vi++;
    const r = ranks[i];
    if (ci > typed) g.alpha = 0;
    if (inName) {
      const p = clamp01((local - r * stg) / D);
      Object.assign(g, mergeState(g, CHAR_IN[inName](p, i)));
      if (inName === 'scramble' && p < 1) g.s = scrambleChar(c.s, i, Math.floor(local / 0.06));
    }
    if (outFn) {
      const q = clamp01((t - (exitStart + r * stgOut)) / DO);
      if (q > 0) Object.assign(g, mergeState(g, outFn(q, i)));
    }
    switch (tx.loop) {
      case 'wave': g.dy += -0.18 * Math.sin(Math.PI * 2 * (1.1 * t - i * 0.11)); break;
      case 'bounce': g.dy += -0.32 * Math.abs(Math.sin(Math.PI * (1.6 * t - i * 0.13))); break;
      case 'jitter': { const f = Math.floor(t * 12); g.dx += (rnd(i, f) - 0.5) * 0.08; g.dy += (rnd(i + 99, f) - 0.5) * 0.08; g.rot += (rnd(i + 7, f) - 0.5) * 0.12; break; }
      case 'rainbow': g.color = `hsl(${((i * 28 + t * 140) % 360).toFixed(0)}, 95%, 62%)`; break;
    }
    out.push(g);
  }
  return out;
}

/** 状態を掛け合わせる（alpha と大きさは掛け算、ずれと回転は足し算） */
function mergeState(g, st) {
  return {
    alpha: g.alpha * (st.alpha ?? 1),
    sc: g.sc * (st.s ?? 1),
    sx: g.sx * (st.sx ?? 1),
    dx: g.dx + (st.dx ?? 0),
    dy: g.dy + (st.dy ?? 0),
    rot: g.rot + (st.rot ?? 0),
  };
}

/** カラオケの進み（文字数の単位）。karaoke: true か { color, dur, delay } */
function karaokeChars(tx, t, total) {
  const k = tx.karaoke;
  if (!k) return -1;
  const o = typeof k === 'object' ? k : {};
  const dur = Number(o.dur) > 0 ? Number(o.dur) : Math.max(0.5, tx.end - tx.start - 0.4);
  const p = clamp01((t - tx.start - (Number(o.delay) || 0)) / dur);
  return p * total;
}

export function drawText(ctx, W, H, tx0, t) {
  if (t < tx0.start || t >= tx0.end || !String(tx0.text).trim()) return;
  let tx = withMotion(tx0, t);
  if (tx.count) tx = { ...tx, text: countText(tx, t) };
  const m = textLayout(ctx, W, H, tx);
  const whole = wholeState(tx, t);
  const alpha = whole.alpha * (tx.opacity ?? 1);
  if (alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(m.cx + whole.dx * m.px, m.cy + whole.dy * m.px);
  const rot = (tx.rotation || 0) * Math.PI / 180 + whole.rot;
  if (rot) ctx.rotate(rot);
  ctx.scale(whole.s, whole.s);
  ctx.translate(-m.cx, -m.cy);

  if (tx.bg) {
    const b = m.box;
    ctx.fillStyle = paint(ctx, tx.bg, b);
    roundRect(ctx, b.x, b.y, b.w, b.h, m.px * 0.25);
    ctx.fill();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  const glyphs = buildGlyphs(ctx, m, tx, t);
  const total = glyphs.reduce((s, g) => s + g.n, 0);
  const kara = karaokeChars(tx, t, total);
  drawGlyphs(ctx, glyphs, tx, m, alpha, kara);

  // タイプ中のカーソル
  if (tx.anim === 'typewriter' && tx.cursor) {
    const typed = Math.floor((t - tx.start) * (tx.typeSpeed || 14)) + 1;
    const done = typed >= total;
    if (!done || Math.floor(t * 2.5) % 2 === 0) {
      const shown = glyphs.filter((g) => g.alpha > 0 && g.i0 < typed);
      const last = shown[shown.length - 1] || glyphs[0];
      if (last) {
        const cur = tx.cursor === true ? '▌' : String(tx.cursor);
        const cw = ctx.measureText(cur).width;
        const x = shown.length ? last.x + last.w + m.sp : last.x;
        drawGlyphs(ctx, [{ s: cur, x, w: cw, y: last.y, i0: 0, n: 1, alpha: 0.9, sc: 1, sx: 1, dx: 0, dy: 0, rot: 0 }], { ...tx, karaoke: null }, m, alpha, -1);
      }
    }
  }
  ctx.restore();
}

/** かたまりを「立体 → ふち → 光彩 → 文字（→ カラオケ）」の層ごとに描く */
function drawGlyphs(ctx, glyphs, tx, m, base, kara) {
  const strokes = strokeList(tx);
  const ex = tx.extrude && tx.extrude.depth > 0 ? tx.extrude : null;
  const glow = tx.glow && tx.glow.size > 0 ? tx.glow : null;
  const layers = [];
  if (ex) layers.push({ k: 'extrude' });
  for (const s of strokes) layers.push({ k: 'stroke', s });
  if (glow) layers.push({ k: 'glow' });
  layers.push({ k: 'fill' });
  // 影は一番下の層（光彩は自分の光があるので除く）にだけ付ける
  const shadowLayer = layers.findIndex((l) => l.k !== 'glow');
  const px = m.px;
  const dropShadow = () => {
    ctx.shadowColor = 'rgba(0,0,0,0.65)';
    ctx.shadowBlur = px * 0.18;
    ctx.shadowOffsetY = px * 0.05;
  };
  const noShadow = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; };
  const karaColor = tx.karaoke && typeof tx.karaoke === 'object' && tx.karaoke.color ? tx.karaoke.color : '#ffe14d';

  layers.forEach((layer, li) => {
    for (const g of glyphs) {
      if (!(g.alpha > 0.002) || !g.s || isSpace(g.s)) continue;
      const gx = g.x + g.w / 2 + g.dx * px, gy = g.y + g.dy * px;
      ctx.save();
      ctx.globalAlpha = base * Math.min(1, g.alpha);
      ctx.translate(gx, gy);
      if (g.rot) ctx.rotate(g.rot);
      if (g.sc !== 1 || g.sx !== 1) ctx.scale(g.sc * g.sx, g.sc);
      // グラデーションは文字全体の外枠を基準に（1 文字ずつ描いても色がつながる）
      const box = { x: m.box.x - gx, y: m.box.y - gy, w: m.box.w, h: m.box.h };
      const shadowHere = tx.shadow && li === shadowLayer;
      if (layer.k === 'extrude') {
        const ang = ((ex.angle ?? 135) * Math.PI) / 180;
        const depth = ex.depth * px;
        const steps = Math.min(48, Math.max(2, Math.ceil(depth / 1.2)));
        const outer = strokes[0]?.width || 0;
        ctx.fillStyle = ex.color || '#333';
        ctx.strokeStyle = ex.color || '#333';
        ctx.lineWidth = outer * px * 2;
        for (let i = steps; i >= 1; i--) {
          const d = (depth * i) / steps;
          const ox = Math.cos(ang) * d, oy = Math.sin(ang) * d;
          if (i === steps && shadowHere) dropShadow(); else noShadow();
          if (outer > 0) ctx.strokeText(g.s, ox, oy);
          ctx.fillText(g.s, ox, oy);
        }
        noShadow();
      } else if (layer.k === 'stroke') {
        if (shadowHere) dropShadow();
        ctx.strokeStyle = paint(ctx, layer.s.color, box);
        ctx.lineWidth = layer.s.width * px * 2;
        ctx.strokeText(g.s, 0, 0);
        noShadow();
      } else if (layer.k === 'glow') {
        ctx.shadowColor = glow.color || '#fff';
        ctx.shadowBlur = glow.size * px;
        ctx.fillStyle = glow.color || '#fff';
        ctx.fillText(g.s, 0, 0);
        ctx.fillText(g.s, 0, 0);
        noShadow();
      } else {
        if (shadowHere) dropShadow();
        ctx.fillStyle = g.color || paint(ctx, tx.color || '#fff', box);
        ctx.fillText(g.s, 0, 0);
        noShadow();
        // カラオケ：読み進めたところまで色を塗り替える
        if (kara > g.i0) {
          const f = Math.min(1, (kara - g.i0) / g.n);
          ctx.save();
          ctx.beginPath();
          ctx.rect(-g.w / 2 - px * 0.2, -px * 2, f >= 1 ? g.w + px * 0.4 : g.w * f + px * 0.2, px * 4);
          ctx.clip();
          ctx.fillStyle = paint(ctx, karaColor, box);
          ctx.fillText(g.s, 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
    }
  });
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 3D 用：立体・光彩なども含めた外枠 */
export function textBounds(ctx, W, H, tx, t) {
  const m = measureText(ctx, W, H, tx, t);
  const extra = m.px * (0.4 + (tx.extrude?.depth || 0) + (tx.glow ? tx.glow.size : 0) + (needsChars(tx) ? 1.2 : 0));
  return { cx: m.cx, cy: m.cy, box: { x: m.box.x - extra, y: m.box.y - extra, w: m.box.w + extra * 2, h: m.box.h + extra * 2 } };
}
