/*
 * 1フレームを描画する。プレビューと書き出しで同じ関数を使うので、見た目が必ず一致する。
 * 重なり順：映像 → 映像エフェクト → 重ねた映像（ワイプ） → 図形 → テキスト → 上乗せエフェクト
 */
import { activeClipsAt, dipAt, mediaTime, overlayEnd } from './project.js';
import { applyEffects, drawShape, shapeBox, shapeAnim, withMotion, paint } from './fx.js';
import { applyCutout } from './cutout.js';
import { draw3D, layerCanvas } from './warp3d.js';
import { drawMotionElement, motionBox, element as motionElement } from './motionlib.js';

import { FONTS } from './fonts.js';
import { drawText, measureText, textBounds } from './text.js';
export { drawText, measureText };
import { drawGen, GENS } from './gens/index.js';
import './gens/all.js';
import { applyPost, applyLook, GRADES } from './post.js';
import { drawPortraits } from './portrait.js';
export { FONTS };

let filterSupported = null;
function supportsFilter(ctx) {
  if (filterSupported === null) {
    try {
      ctx.save();
      ctx.filter = 'brightness(0.5)';
      filterSupported = ctx.filter === 'brightness(0.5)';
      ctx.restore();
    } catch { filterSupported = false; }
  }
  return filterSupported;
}

/* ---------- 切り抜きのキャッシュ（同じ時刻なら再計算しない） ---------- */

const cutCache = new Map();
function cutout(src, opt, key0, mt, opts) {
  const key = (opts.preview ? 'p:' : 'x:') + key0;
  const sig = JSON.stringify(opt);
  const c = cutCache.get(key);
  const now = performance.now();
  if (c && c.sig === sig && (Math.abs(c.mt - mt) < 1e-3 || (opts.preview && opts.playing && now - c.at < 70))) return c.res;
  const res = applyCutout(src, opt, key, opts.preview ? 720 : 1440);
  if (res) cutCache.set(key, { sig, mt, at: now, res });
  return res;
}

/**
 * @param {CanvasRenderingContext2D} ctx 出力サイズ（project.width × project.height）のコンテキスト
 * @param {(L, mediaT: number) => ({image: CanvasImageSource, width: number, height: number} | null)} getSource
 *   L は {clip} の形。重ねた映像は {clip: overlay, overlay: true}
 * @param {{hideTextId?: string, preview?: boolean, playing?: boolean, image?: (mediaId: string) => ({image, width, height} | null)}} [opts]
 *   image：立ち絵（portraits）の画像を素材 ID から取り出す関数
 */
export function drawFrame(ctx, project, layout, t, getSource, opts = {}) {
  const W = project.width, H = project.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = project.background || '#000';
  ctx.fillRect(0, 0, W, H);

  const gens = project.gens || [];
  if (gens.length) opts = { ...opts, project };
  for (const g of gens) if (g.z === 'back') drawGen(ctx, W, H, g, t, opts);

  for (const item of activeClipsAt(layout, t)) {
    const { L } = item;
    const mt = mediaTime(L, t);
    let src = getSource(L, mt);
    if (!src) continue;
    const p = L.dur > 0 ? Math.min(1, Math.max(0, (t - L.start) / L.dur)) : 0;
    const cut = L.clip.cutout?.mode ? cutout(src, L.clip.cutout, L.clip.id, mt, opts) : null;
    const look = needsLook(L.clip, ctx);
    if (item.ry || look) {
      // 3D トランジション・ルック：いったん下書きに描いてから、色を整えたり回転したりして描く
      const { canvas, ctx: lc } = layerCanvas('clip', W, H);
      drawMedia(lc, W, H, src, cut, L.clip, p, { ...item, alpha: 1 }, project.background, look);
      if (look) {
        const g = applyLook(canvas, L.clip, W, H);
        if (g) { lc.globalCompositeOperation = 'copy'; lc.drawImage(g, 0, 0); lc.globalCompositeOperation = 'source-over'; }
      }
      ctx.save();
      ctx.globalAlpha = item.alpha;
      if (item.ry) draw3D(ctx, canvas, { x: 0, y: 0, w: W, h: H }, W / 2, H / 2, { ry: item.ry, zc: item.cube ? W / 2 : 0, perspective: 1.6 }, W, H);
      else ctx.drawImage(canvas, 0, 0);
      ctx.restore();
    } else {
      drawMedia(ctx, W, H, src, cut, L.clip, p, item, project.background);
    }
  }

  const dip = dipAt(project, layout, t);
  if (dip) {
    ctx.globalAlpha = dip.alpha;
    ctx.fillStyle = dip.color;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }

  const effects = project.effects || [];
  applyEffects(ctx, W, H, effects, t, 'video');
  applyPost(ctx, W, H, effects, t, 'video', opts.audio);
  for (const g of gens) if ((g.z || 'mid') === 'mid') drawGen(ctx, W, H, g, t, opts);
  for (const o of project.overlays || []) drawOverlay(ctx, W, H, o, t, getSource, opts);
  // 立ち絵（セリフに合わせて口が動く）：ワイプの上、図形・文字の下
  if (project.portraits?.length) drawPortraits(ctx, W, H, project, t, opts.image);
  for (const m of project.motions || []) drawMotion(ctx, W, H, m, t);
  for (const s of project.shapes || []) with3D(ctx, W, H, s, t, (c) => drawShape(c, W, H, s, t), () => shapeBox(W, H, s, t));
  // ワイプや図形の上・文字の下にかける効果（集中線など）
  applyEffects(ctx, W, H, effects, t, 'over');
  for (const tx of project.texts) {
    if (tx.id === opts.hideTextId) continue;
    with3D(ctx, W, H, tx, t, (c) => drawText(c, W, H, tx, t), () => textBounds(ctx, W, H, tx, t));
  }
  for (const g of gens) if (g.z === 'top') drawGen(ctx, W, H, g, t, opts);
  applyEffects(ctx, W, H, effects, t, 'top');
  applyPost(ctx, W, H, effects, t, 'all', opts.audio);
  ctx.restore();
}

/** rx / ry（3D 回転）があれば下書きに描いてから遠近変形して描く */
function with3D(ctx, W, H, item, t, draw, bounds) {
  if (t < item.start || t >= (item.end ?? overlayEnd(item))) return;
  const m = withMotion(item, t);
  if (!m.rx && !m.ry) { draw(ctx); return; }
  const b = bounds();
  const { canvas, ctx: lc } = layerCanvas('el', W, H);
  draw(lc);
  const r = Math.hypot(b.box.w, b.box.h) / 2 * 1.15;
  draw3D(ctx, canvas, { x: b.cx - r, y: b.cy - r, w: r * 2, h: r * 2 }, b.cx, b.cy, { rx: m.rx, ry: m.ry, perspective: m.perspective, backface: true }, W, H);
}

/** クリップの色を GPU でかけるか（ルック・色温度があるとき。ctx.filter が使えない端末では明るさなども） */
function needsLook(clip, ctx) {
  if (clip.look && GRADES[clip.look] && (clip.lookAmount ?? 1) > 0) return true;
  const f = clip.filter;
  if (!f) return false;
  if (f.temp) return true;
  const plain = (f.brightness ?? 1) !== 1 || (f.contrast ?? 1) !== 1 || (f.saturation ?? 1) !== 1;
  return plain && !supportsFilter(ctx);
}

function blurDraw(ctx, src, x, y, w, h, amount) {
  if (supportsFilter(ctx)) {
    ctx.filter = `blur(${amount}px)`;
    ctx.drawImage(src.image, x, y, w, h);
    ctx.filter = 'none';
    return;
  }
  const s = 1 / Math.max(2, amount / 2);
  const c = layerCanvas('blur', Math.max(2, Math.round(src.width * s)), Math.max(2, Math.round(src.height * s)));
  c.ctx.drawImage(src.image, 0, 0, c.canvas.width, c.canvas.height);
  ctx.drawImage(c.canvas, x, y, w, h);
}

function drawMedia(ctx, W, H, src, cut, clip, p, item, bg, gpuColor = false) {
  const sw = src.width, sh = src.height;
  if (!sw || !sh) return;
  const fit = clip.fit === 'contain' ? Math.min(W / sw, H / sh) : Math.max(W / sw, H / sh);
  let s = fit * (clip.zoom || 1) * item.scale;
  if (clip.kenburns) s *= 1 + 0.12 * p;
  const dw = sw * s, dh = sh * s;
  const cx = W / 2 + (clip.x || 0) * W + item.offsetX * W;
  const cy = H / 2 + (clip.y || 0) * H;

  ctx.save();
  ctx.globalAlpha = item.alpha;
  if (item.clipRect != null) {
    ctx.beginPath();
    ctx.rect(0, 0, W * item.clipRect, H);
    ctx.clip();
  }
  if (clip.fit === 'contain' || item.offsetX || cut) {
    ctx.fillStyle = bg || '#000';
    ctx.fillRect(item.offsetX * W, 0, W, H);
  }
  // 全体を表示のときの余白を、ぼかした同じ映像で埋める
  if (clip.fit === 'contain' && clip.fill === 'blur' && !cut) {
    const cs = Math.max(W / sw, H / sh) * 1.1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(item.offsetX * W, 0, W, H);
    ctx.clip();
    blurDraw(ctx, src, W / 2 + item.offsetX * W - (sw * cs) / 2, H / 2 - (sh * cs) / 2, sw * cs, sh * cs, Math.min(W, H) * 0.045);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(item.offsetX * W, 0, W, H);
    ctx.restore();
  }
  const f = clip.filter || {};
  const b = f.brightness ?? 1, c = f.contrast ?? 1, sat = f.saturation ?? 1;
  const needFilter = !gpuColor && (b !== 1 || c !== 1 || sat !== 1);
  // 切り抜きの背景：ぼかした元の映像
  if (cut && clip.cutout.bg === 'blur') blurDraw(ctx, src, cx - dw / 2, cy - dh / 2, dw, dh, Math.min(W, H) * 0.035);
  if (needFilter && supportsFilter(ctx)) ctx.filter = `brightness(${b}) contrast(${c}) saturate(${sat})`;
  ctx.drawImage((cut || src).image, cx - dw / 2, cy - dh / 2, dw, dh);
  ctx.filter = 'none';
  if (needFilter && !supportsFilter(ctx)) {
    // ctx.filter 非対応ブラウザ向けの簡易版（明るさ・彩度のみ）
    const x = cx - dw / 2, y = cy - dh / 2;
    ctx.globalCompositeOperation = 'source-atop';
    if (sat < 1) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.globalAlpha = item.alpha * (1 - sat);
      ctx.fillStyle = '#808080';
      ctx.fillRect(x, y, dw, dh);
    }
    if (b !== 1) {
      ctx.globalCompositeOperation = 'source-atop';
      ctx.globalAlpha = item.alpha * Math.min(1, Math.abs(b - 1));
      ctx.fillStyle = b > 1 ? '#ffffff' : '#000000';
      ctx.fillRect(x, y, dw, dh);
    }
  }
  ctx.restore();
}

/* ---------- 重ねた映像（ワイプ / PiP） ---------- */

/** 重ねた映像の表示位置・大きさ（px）。ドラッグの当たり判定にも使う */
export function overlayBox(W, H, ov0, t, srcW, srcH) {
  const ov = withMotion(ov0, t);
  const base = Math.min(W, H) * (ov.scale ?? 1);
  const dw = Math.max(2, ov.w * base);
  const aspect = srcW && srcH ? srcH / srcW : 9 / 16;
  // h があれば枠の高さを決める（画面分割のマスなど。映像は枠いっぱいに切り取る）
  const dh = ov.h > 0 ? Math.max(2, ov.h * base) : ov.mask === 'circle' ? dw : dw * aspect;
  const cx = ov.x * W, cy = ov.y * H;
  return { ov, cx, cy, dw, dh, box: { x: cx - dw / 2, y: cy - dh / 2, w: dw, h: dh } };
}

function maskPath(ctx, ov, dw, dh) {
  ctx.beginPath();
  if (ov.mask === 'circle') ctx.ellipse(0, 0, dw / 2, dh / 2, 0, 0, Math.PI * 2);
  else if (ov.mask === 'round') roundRect(ctx, -dw / 2, -dh / 2, dw, dh, Math.min(dw, dh) * Math.min(0.5, ov.radius ?? 0.08));
  else ctx.rect(-dw / 2, -dh / 2, dw, dh);
}

function drawOverlay(ctx, W, H, ov0, t, getSource, opts) {
  if (t < ov0.start || t >= overlayEnd(ov0)) return;
  const mt = Math.min(ov0.out, ov0.in + (t - ov0.start) * (ov0.speed || 1));
  let src = getSource({ clip: ov0, overlay: true }, mt);
  if (!src || !src.width) return;
  const cut = ov0.cutout?.mode ? cutout(src, ov0.cutout, ov0.id, mt, opts) : null;
  if (cut) src = cut;
  const { ov, cx, cy, dw, dh } = overlayBox(W, H, ov0, t, src.width, src.height);
  const a = shapeAnim(ov, t);
  const alpha = (ov.opacity ?? 1) * a.alpha;
  if (alpha <= 0) return;
  const base = Math.min(W, H);
  const is3D = ov.rx || ov.ry;
  const target = is3D ? layerCanvas('ov', W, H).ctx : ctx;

  target.save();
  target.globalAlpha = alpha;
  target.translate(cx, cy + a.dy * dh);
  target.rotate(((ov.rotation || 0) + a.rot) * Math.PI / 180);
  target.scale(a.scale, a.scale);
  if (a.reveal < 1) { target.beginPath(); target.rect(-dw / 2 - 4, -dh / 2 - 4, (dw + 8) * a.reveal, dh + 8); target.clip(); }
  const shadow = () => {
    if (!ov.shadow) return;
    target.shadowColor = 'rgba(0,0,0,0.45)';
    target.shadowBlur = base * 0.03;
    target.shadowOffsetY = base * 0.01;
  };
  // 画像は枠いっぱいに（はみ出しは切る）
  const s = Math.max(dw / src.width, dh / src.height);
  const iw = src.width * s, ih = src.height * s;
  // 枠からはみ出す分のうち、どこを見せるか（panX / panY：-0.5〜0.5）
  const ix = -iw / 2 - (iw - dw) * (ov.panX || 0), iy = -ih / 2 - (ih - dh) * (ov.panY || 0);
  if (cut || (ov.mask === 'none' && !(ov.h > 0))) {
    // 切り抜き：形の影ではなく、人物の輪郭に影を付ける
    shadow();
    if (!cut && ov.mask === 'none') { target.beginPath(); target.rect(-dw / 2, -dh / 2, dw, dh); }
    target.drawImage(src.image, ix, iy, iw, ih);
    target.shadowColor = 'transparent';
  } else {
    maskPath(target, ov, dw, dh);
    shadow();
    target.fillStyle = '#000';
    target.fill();
    target.shadowColor = 'transparent';
    target.save();
    target.clip();
    target.drawImage(src.image, ix, iy, iw, ih);
    target.restore();
  }
  if (!cut && ov.border > 0) {
    maskPath(target, ov, dw, dh);
    target.lineWidth = ov.border * base;
    target.strokeStyle = ov.borderColor || '#fff';
    target.stroke();
  }
  target.restore();

  if (is3D) {
    const r = Math.hypot(dw, dh) / 2 * Math.max(1, a.scale) * 1.2 + base * 0.05;
    draw3D(ctx, target.canvas, { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, cx, cy, { rx: ov.rx, ry: ov.ry, perspective: ov.perspective, backface: true }, W, H);
  }
}

/* ---------- Motion Prompt の要素 ---------- */

function drawMotion(ctx, W, H, m0, t) {
  if (t < m0.start || t >= m0.end) return;
  const m = withMotion(m0, t);
  const a = shapeAnim(m, t);
  const alpha = (m.opacity ?? 1) * a.alpha;
  if (alpha <= 0) return;
  const el = motionElement(m.ref);
  if (!el) return;
  const b0 = motionBox(W, H, m, el.cw, el.ch);
  const mm = { ...m, scale: (m.scale ?? 1) * a.scale, rotation: (m.rotation || 0) + a.rot, y: (m.cover ? 0.5 : m.y ?? 0.5) + (a.dy * b0.dh) / H };
  // 要素は合成モードなども使うので、専用の下書きに描いてから重ねる
  const { canvas, ctx: lc } = layerCanvas('mp', W, H);
  if (!drawMotionElement(lc, W, H, mm, t)) return;
  const b = motionBox(W, H, mm, el.cw, el.ch);
  ctx.save();
  ctx.globalAlpha = alpha;
  if (a.reveal < 1) { ctx.beginPath(); ctx.rect(b.box.x, 0, b.box.w * a.reveal, H); ctx.clip(); }
  if (m.rx || m.ry) {
    const r = Math.hypot(b.dw, b.dh) / 2 * 1.05;
    draw3D(ctx, canvas, { x: b.cx - r, y: b.cy - r, w: r * 2, h: r * 2 }, b.cx, b.cy, { rx: m.rx, ry: m.ry, perspective: m.perspective, backface: true }, W, H);
  } else {
    ctx.drawImage(canvas, 0, 0);
  }
  ctx.restore();
}

/* ---------- テキスト（text.js） ---------- */

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 書き出し前にフォントを読み込んでおく */
export async function loadFonts(project) {
  if (!document.fonts) return;
  const jobs = [];
  for (const tx of project.texts) {
    const f = FONTS[tx.font] || FONTS.gothic;
    jobs.push(document.fonts.load(`${f.weight} 40px ${f.family}`, tx.text).catch(() => {}));
  }
  // 文字を描くジェネレーター（レースの名前など）
  for (const g of project.gens || []) {
    const ft = GENS[g.type]?.fontText?.(g);
    if (!ft) continue;
    for (const key of ft.fonts || ['gothic']) {
      const f = FONTS[key] || FONTS.gothic;
      jobs.push(document.fonts.load(`${f.weight} 40px ${f.family}`, ft.text).catch(() => {}));
    }
  }
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 12000))]);
}
