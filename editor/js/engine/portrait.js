/*
 * 立ち絵（portraits）：セリフに合わせて口が動くキャラクター。
 *  - 口の形はその話者（speaker）の音声の lips（VOICEVOX のモーラの時刻、なければ音量）から決める
 *  - まばたき・話し始めの弾み・呼吸のゆれ・ほかの人が話しているときに暗くする
 *  - 画像がなくても、組み込みキャラ（builtin）をコードで描ける（オリジナルの絵柄）
 */
import { mouthAt, turnAt } from './lips.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (p) => 1 - (1 - p) ** 3;
const backOut = (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2;

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const rnd = (seed, n) => {
  let x = (seed ^ Math.imul(n + 1, 2654435761)) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
};

export const PORTRAIT_ANIMS = ['slide', 'fade', 'pop', 'none'];
export const BUILTIN_ACCESSORIES = ['leaf', 'ears', 'ribbon', 'antenna', 'none'];

/** 立ち絵の既定値 */
export function newPortrait(o = {}) {
  return {
    id: o.id || `p${Math.random().toString(36).slice(2, 8)}`,
    speaker: null, start: 0, end: 1e9,
    x: 0.82, y: 1, h: 0.5,
    image: null, mouth: null, blink: null, layered: false, builtin: null,
    flip: false, anim: 'slide', talk: 'bounce', idle: true, dim: 0.35, opacity: 1,
    ...o,
  };
}

/** まばたき中か（4 秒に 1 回くらい、0.13 秒） */
function blinking(p, t) {
  const seed = hashStr(String(p.id));
  const L = 4;
  const n = Math.floor(t / L);
  for (const k of [n, n - 1]) {
    const tb = k * L + 0.4 + rnd(seed, k) * (L - 1);
    if (t >= tb && t < tb + 0.13) return true;
    // たまに 2 回続けて
    if (rnd(seed, k + 999) < 0.25 && t >= tb + 0.3 && t < tb + 0.43) return true;
  }
  return false;
}

/** 口の画像を選ぶ（母音の画像 → 開/半開 → なし） */
function mouthImage(mo, v) {
  if (!mo || v === 'N') return null;
  if (mo[v]) return mo[v];
  return v === 'i' || v === 'u' ? mo.half || mo.open || null : mo.open || mo.half || null;
}

/**
 * 立ち絵を全部描く。imageOf(素材ID) → { image, width, height } | null
 */
export function drawPortraits(ctx, W, H, project, t, imageOf) {
  const list = project.portraits || [];
  if (!list.length) return;
  const states = new Map();
  for (const p of list) if (p.speaker && !states.has(p.speaker)) states.set(p.speaker, mouthAt(project, p.speaker, t));
  // ほかの人の話す番のあいだは暗くする（文の切れ目では切り替えない）
  const turn = turnAt(project, t);
  for (const p of list) {
    if (!(t >= p.start && t < p.end)) continue;
    const m = states.get(p.speaker) || { v: 'N', speaking: false, since: Infinity };
    const dimmed = turn != null && turn !== p.speaker && !m.speaking;
    drawOne(ctx, W, H, p, t, m, dimmed ? p.dim ?? 0.35 : 0, imageOf);
  }
}

function drawOne(ctx, W, H, p, t, m, dim, imageOf) {
  const hPx = Math.max(4, (p.h ?? 0.5) * H);
  // 出入り
  const k = Math.min(clamp01((t - p.start) / 0.4), p.end > 1e8 ? 1 : clamp01((p.end - t) / 0.35));
  let alpha = (p.opacity ?? 1), dx = 0, scale = 1;
  if (k < 1) {
    if (p.anim === 'fade') alpha *= k;
    else if (p.anim === 'pop') { scale *= Math.max(0.01, backOut(k)); alpha *= clamp01(k * 3); }
    else if (p.anim === 'slide') { dx = (1 - easeOut(k)) * (p.x > 0.5 ? 1 : -1) * W * 0.4; alpha *= clamp01(k * 2.5); }
  }
  if (alpha <= 0.001) return;
  // 話し始めの弾み・呼吸
  let hop = 0;
  if ((p.talk ?? 'bounce') === 'bounce' && m.speaking && m.since >= 0 && m.since < 0.3) hop = Math.sin((m.since / 0.3) * Math.PI) * 0.028 * hPx;
  const breath = p.idle === false ? 1 : 1 + 0.007 * Math.sin((t * 2 * Math.PI) / 3.4 + (hashStr(String(p.id)) % 100));
  const cx = (p.x ?? 0.82) * W + dx, bottom = (p.y ?? 1) * H;
  const blink = blinking(p, t);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, bottom - hop);
  ctx.scale(scale * (p.flip ? -1 : 1), scale * breath);
  if (p.builtin) {
    const cfg = typeof p.builtin === 'object' ? p.builtin : {};
    if (dim > 0) {
      // 別の canvas に描いて、キャラの形だけ暗くする
      const bw = Math.ceil(hPx * 1.3), bh = Math.ceil(hPx * 1.3);
      const s = scratch(bw, bh);
      s.ctx.setTransform(1, 0, 0, 1, 0, 0);
      s.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height);
      s.ctx.translate(bw / 2, hPx * 1.18);
      drawBuiltin(s.ctx, hPx, cfg, m.v, blink, m.speaking, t);
      s.ctx.setTransform(1, 0, 0, 1, 0, 0);
      s.ctx.globalCompositeOperation = 'source-atop';
      s.ctx.fillStyle = `rgba(0,0,0,${dim})`;
      s.ctx.fillRect(0, 0, bw, bh);
      s.ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(s.canvas, 0, 0, bw, bh, -bw / 2, -hPx * 1.18, bw, bh);
    } else drawBuiltin(ctx, hPx, cfg, m.v, blink, m.speaking, t);
    ctx.restore();
    return;
  }
  const base = p.image ? imageOf?.(p.image) : null;
  if (!base) { ctx.restore(); return; }
  const wPx = (hPx * base.width) / base.height;
  const mouth = mouthImage(p.mouth, m.v);
  const layers = [];
  if (p.layered) {
    layers.push(p.image);
    const mo = mouth || p.mouth?.closed;
    if (mo) layers.push(mo);
    if (blink && p.blink) layers.push(p.blink);
  } else {
    layers.push(mouth || (blink && p.blink) || p.image);
  }
  // 暗くするときは、いったん別の canvas に描いてから黒を重ねる（立ち絵の形だけ暗くなる）
  const target = dim > 0 ? scratch(Math.ceil(wPx), Math.ceil(hPx)) : null;
  const g = target ? target.ctx : ctx;
  if (target) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, target.canvas.width, target.canvas.height); }
  for (const id of layers) {
    const src = id === p.image ? base : imageOf?.(id) || null;
    if (!src) continue;
    if (target) g.drawImage(src.image, 0, 0, wPx, hPx);
    else g.drawImage(src.image, -wPx / 2, -hPx, wPx, hPx);
  }
  if (target) {
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(0,0,0,${dim})`;
    g.fillRect(0, 0, wPx, hPx);
    g.globalCompositeOperation = 'source-over';
    ctx.drawImage(target.canvas, 0, 0, wPx, hPx, -wPx / 2, -hPx, wPx, hPx);
  }
  ctx.restore();
}

let scr = null;
function scratch(w, h) {
  if (!scr) {
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas');
    scr = { canvas: c, ctx: c.getContext('2d') };
  }
  if (scr.canvas.width < w || scr.canvas.height < h) { scr.canvas.width = Math.max(w, scr.canvas.width); scr.canvas.height = Math.max(h, scr.canvas.height); }
  return scr;
}

/* ---------- 組み込みキャラ（コードで描く。オリジナルの絵柄） ---------- */

function mix(hex, to, k) {
  const p = (s) => {
    const v = s.replace('#', '');
    const f = v.length === 3 ? v.split('').map((c) => c + c).join('') : v.slice(0, 6);
    return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
  };
  const a = p(hex), b = p(to);
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * k)).join(',')})`;
}

/**
 * 原点が足元の真ん中。h：高さ（px）。cfg：{ color, accessory, eyes, cheeks, accent }
 * v：口の形、blink：目を閉じる、talking：話している（腕をゆらす）
 */
export function drawBuiltin(ctx, h, cfg, v, blink, talking, t) {
  const color = /^#[0-9a-f]{3,8}$/i.test(cfg.color || '') ? cfg.color : '#7cc96b';
  const line = mix(color, '#000000', 0.45);
  const lw = h * 0.016;
  const w = h * 0.8, top = -h * 0.9;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 腕（話していると少しゆれる）
  const swing = talking ? Math.sin(t * 11) * 0.22 : Math.sin(t * 1.8) * 0.04;
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(s * w * 0.4, -h * 0.3);
    ctx.rotate(s * (0.5 + swing * s));
    ctx.beginPath();
    ctx.ellipse(0, h * 0.06, h * 0.05, h * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
    ctx.restore();
  }

  // 頭の飾り（体より後ろに描くもの）
  const acc = cfg.accessory || 'leaf';
  if (acc === 'ears') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * w * 0.16, top + h * 0.06);
      ctx.lineTo(s * w * 0.34, top - h * 0.1);
      ctx.lineTo(s * w * 0.38, top + h * 0.14);
      ctx.closePath();
      ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
    }
  }

  // 体（つぶ型）
  ctx.beginPath();
  ctx.moveTo(0, top);
  ctx.bezierCurveTo(w * 0.64, top, w * 0.58, -h * 0.02, w * 0.44, 0);
  ctx.lineTo(-w * 0.44, 0);
  ctx.bezierCurveTo(-w * 0.58, -h * 0.02, -w * 0.64, top, 0, top);
  ctx.closePath();
  const gr = ctx.createLinearGradient(0, top, 0, 0);
  gr.addColorStop(0, mix(color, '#ffffff', 0.25));
  gr.addColorStop(1, color);
  ctx.fillStyle = gr; ctx.fill();
  ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
  // おなか
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.2, w * 0.27, h * 0.15, 0, 0, Math.PI * 2);
  ctx.fillStyle = cfg.accent || mix(color, '#ffffff', 0.62); ctx.fill();

  // 目
  const ey = top + h * 0.36, ex = w * 0.17;
  const eyeColor = cfg.eyes || '#2a2633';
  for (const s of [-1, 1]) {
    if (blink) {
      ctx.beginPath();
      ctx.arc(s * ex, ey - h * 0.01, h * 0.04, Math.PI * 0.15, Math.PI * 0.85);
      ctx.lineWidth = lw * 1.1; ctx.strokeStyle = eyeColor; ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(s * ex, ey, h * 0.042, h * 0.06, 0, 0, Math.PI * 2);
      ctx.fillStyle = eyeColor; ctx.fill();
      ctx.beginPath();
      ctx.arc(s * ex - h * 0.012, ey - h * 0.022, h * 0.016, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff'; ctx.fill();
    }
  }
  // ほっぺ
  if (cfg.cheeks !== false) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * w * 0.29, ey + h * 0.085, h * 0.045, h * 0.026, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,110,140,0.5)'; ctx.fill();
    }
  }
  // 口
  const my = ey + h * 0.13;
  const inside = '#8a2534', tongue = '#f27c8c';
  ctx.lineWidth = lw * 0.9; ctx.strokeStyle = line;
  const openMouth = (rx, ry) => {
    ctx.beginPath(); ctx.ellipse(0, my, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = inside; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.beginPath(); ctx.ellipse(0, my + ry * 0.75, rx * 0.8, ry * 0.55, 0, 0, Math.PI * 2);
    ctx.fillStyle = tongue; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, my, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
  };
  if (v === 'a') openMouth(h * 0.05, h * 0.058);
  else if (v === 'o') openMouth(h * 0.036, h * 0.046);
  else if (v === 'e') openMouth(h * 0.05, h * 0.032);
  else if (v === 'u') openMouth(h * 0.022, h * 0.026);
  else if (v === 'i') {
    ctx.beginPath();
    const rw = h * 0.055, rh = h * 0.016;
    ctx.moveTo(-rw, my - rh); ctx.quadraticCurveTo(0, my - rh * 1.6, rw, my - rh);
    ctx.quadraticCurveTo(rw * 1.05, my + rh * 1.6, 0, my + rh * 1.8);
    ctx.quadraticCurveTo(-rw * 1.05, my + rh * 1.6, -rw, my - rh);
    ctx.fillStyle = inside; ctx.fill(); ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, my - h * 0.03, h * 0.04, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  }

  // 頭の飾り（体より前に描くもの）
  if (acc === 'leaf') {
    ctx.beginPath(); ctx.moveTo(0, top + h * 0.01); ctx.quadraticCurveTo(h * 0.01, top - h * 0.05, -h * 0.005, top - h * 0.08);
    ctx.lineWidth = lw; ctx.strokeStyle = '#3d7d2c'; ctx.stroke();
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(0, top - h * 0.075);
      ctx.rotate(s * 0.9 + Math.sin(t * 2.2) * 0.06);
      ctx.beginPath(); ctx.ellipse(0, -h * 0.045, h * 0.026, h * 0.05, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#6cc24a'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#3d7d2c'; ctx.stroke();
      ctx.restore();
    }
  } else if (acc === 'ribbon') {
    ctx.save();
    ctx.translate(w * 0.2, top + h * 0.06);
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(s * h * 0.09, -h * 0.05); ctx.lineTo(s * h * 0.09, h * 0.05); ctx.closePath();
      ctx.fillStyle = '#ff5c8a'; ctx.fill(); ctx.lineWidth = lw * 0.8; ctx.strokeStyle = '#b02a55'; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, h * 0.022, 0, Math.PI * 2); ctx.fillStyle = '#ff8fb0'; ctx.fill(); ctx.stroke();
    ctx.restore();
  } else if (acc === 'antenna') {
    ctx.beginPath(); ctx.moveTo(0, top); ctx.lineTo(Math.sin(t * 3) * h * 0.02, top - h * 0.1);
    ctx.lineWidth = lw; ctx.strokeStyle = line; ctx.stroke();
    ctx.beginPath(); ctx.arc(Math.sin(t * 3) * h * 0.02, top - h * 0.11, h * 0.025, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd23f'; ctx.fill(); ctx.stroke();
  }
}
