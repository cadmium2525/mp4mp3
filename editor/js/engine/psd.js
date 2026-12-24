/*
 * PSD の立ち絵：レイヤーを読み込んで、表情・口・目を選んで合成する。
 * PSDTool の約束ごとに対応（ずんだもん・四国めたんなどの立ち絵素材の多くがこの形）：
 *   - 名前が「*」で始まるレイヤー：同じフォルダの「*」の中から 1 つだけ表示（ラジオボタン）
 *   - 名前が「!」で始まるレイヤー：いつも表示
 *   - 名前の終わりが「:flipx」などのレイヤー：左右反転したときだけ使う差し替え
 * クリッピング・レイヤーマスク・描画モード（乗算・スクリーンなど）・不透明度も反映する。
 *
 * 選び方（selection）は { "目": "にっこり", "口": "ほあー", "汗": true } のような形。
 * キーはフォルダ（またはレイヤー）の名前、値はその中の「*」の名前（先頭の ! * は書かなくてよい）。
 * 同じ名前のフォルダが複数あるときは "体/腕" のように親の名前から書く。
 */
import { readPsd } from '../../lib/ag-psd/ag-psd-reader.js';

const BLEND = {
  normal: 'source-over', 'pass through': 'source-over', dissolve: 'source-over',
  multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken', lighten: 'lighten',
  'color dodge': 'color-dodge', 'color burn': 'color-burn', 'hard light': 'hard-light', 'soft light': 'soft-light',
  difference: 'difference', exclusion: 'exclusion', hue: 'hue', saturation: 'saturation', color: 'color', luminosity: 'luminosity',
  'linear dodge': 'lighter', 'linear burn': 'multiply', 'darker color': 'darken', 'lighter color': 'lighten',
  'vivid light': 'hard-light', 'linear light': 'hard-light', 'pin light': 'hard-light', 'hard mix': 'hard-light', subtract: 'difference', divide: 'color-dodge',
};

/** レイヤー名から ! * と :flip を取った名前 */
export const plainName = (s) => String(s ?? '').trim().replace(/^[!*]+/, '').replace(/:flip(x|y|xy)$/i, '').trim();
const flipOf = (s) => (String(s).match(/:flip(x|y|xy)$/i)?.[1] || '').toLowerCase();

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
}

/** ImageData 相当（{ width, height, data }）を canvas に。mask があれば明るさを不透明度として掛ける */
function toCanvas(img, mask, rect) {
  const c = makeCanvas(img.width, img.height);
  const data = new Uint8ClampedArray(img.data.buffer ? img.data : img.data);
  if (mask?.imageData && !mask.disabled) {
    const m = mask.imageData, mx = (mask.left ?? 0) - rect.left, my = (mask.top ?? 0) - rect.top, def = mask.defaultColor ?? 0;
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const u = x - mx, v = y - my;
        const g = u >= 0 && v >= 0 && u < m.width && v < m.height ? m.data[(v * m.width + u) * 4] : def;
        const i = (y * img.width + x) * 4 + 3;
        data[i] = (data[i] * g) / 255;
      }
    }
  }
  c.getContext('2d').putImageData(new ImageData(data, img.width, img.height), 0, 0);
  return c;
}

let seq = 0;

/** PSD を読み込む → PsdDoc（images: false ならレイヤーの名前と構造だけ。Node の道具用） */
export function loadPsd(buffer, { images = true } = {}) {
  const psd = readPsd(buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer, { useImageData: true, skipThumbnail: true, skipLinkedFilesData: true, skipCompositeImageData: true, skipLayerImageData: !images });
  const nodes = [];
  const build = (l, parent) => {
    const n = {
      id: nodes.length, raw: l.name ?? '', name: plainName(l.name), parent,
      radio: String(l.name ?? '').trim().startsWith('*'), forced: String(l.name ?? '').trim().startsWith('!'), flip: flipOf(l.name ?? ''),
      visible: !l.hidden, opacity: l.opacity ?? 1, blend: BLEND[l.blendMode] || 'source-over', clipping: !!l.clipping,
      left: l.left ?? 0, top: l.top ?? 0, canvas: null, children: null,
    };
    nodes.push(n);
    if (l.children) n.children = l.children.map((c) => build(c, n));
    else if (images && l.imageData && l.imageData.width > 0 && l.imageData.height > 0) n.canvas = toCanvas(l.imageData, l.mask, { left: n.left, top: n.top });
    return n;
  };
  const root = { id: -1, name: '', raw: '', parent: null, children: [], visible: true, forced: true, opacity: 1, blend: 'source-over' };
  root.children = (psd.children || []).map((c) => build(c, root));
  // ラジオボタン（*）で、ファイルの中でどれも表示されていなければ最初のものを表示
  for (const n of [root, ...nodes]) {
    if (!n.children) continue;
    const radios = n.children.filter((c) => c.radio && !c.flip);
    if (radios.length && !radios.some((c) => c.visible)) radios[0].visible = true;
  }
  const doc = { key: `psd${++seq}`, width: psd.width, height: psd.height, root, nodes, cache: new Map(), bbox: null };
  if (images) doc.bbox = layerBox(doc) || trimBox(doc);
  return doc;
}

/** 名前の道すじ（親から） */
export function pathOf(n) {
  const out = [];
  for (let p = n; p && p.id >= 0; p = p.parent) out.unshift(p.name);
  return out.join('/');
}

/** "体/腕" のような道すじに合うノード（後ろから合わせる。完全一致を優先） */
export function findNode(doc, path, { group = null } = {}) {
  const want = String(path).split('/').map(plainName).filter(Boolean);
  if (!want.length) return null;
  const match = (n, exact) => {
    let p = n;
    for (let i = want.length - 1; i >= 0; i--, p = p.parent) {
      if (!p || p.id < 0) return false;
      if (exact ? p.name !== want[i] : !p.name.includes(want[i])) return false;
    }
    return true;
  };
  const ok = (n) => !n.flip && (group == null || !!n.children === group);
  return doc.nodes.find((n) => ok(n) && match(n, true)) || doc.nodes.find((n) => ok(n) && match(n, false)) || null;
}

/** フォルダ folder の中から「*」の選択肢 name を探す */
function findOption(folder, name) {
  const want = plainName(name);
  const kids = (folder.children || []).filter((c) => !c.flip);
  return kids.find((c) => c.name === want) || kids.find((c) => c.name.includes(want)) || null;
}

/**
 * 選び方を表示状態（Map: node.id → true/false）に足す。見つからない名前は missing に入れる
 * sel: { "目": "にっこり", "汗": true, "口/ほあー": true } / "目/にっこり" の文字列
 */
export function applySelection(doc, vis, sel, missing = []) {
  if (!sel) return vis;
  if (typeof sel === 'string') {
    const i = sel.lastIndexOf('/');
    sel = i > 0 ? { [sel.slice(0, i)]: sel.slice(i + 1) } : { [sel]: true };
  }
  for (const [k, v] of Object.entries(sel)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string') {
      const folder = findNode(doc, k, { group: true });
      const opt = folder && findOption(folder, v);
      if (!opt) { missing.push(`${k}/${v}`); continue; }
      choose(vis, opt);
    } else {
      const n = findNode(doc, k);
      if (!n) { missing.push(k); continue; }
      if (n.radio && v) choose(vis, n);
      else vis.set(n.id, !!v);
    }
  }
  return vis;
}

/** ラジオボタン n を選ぶ（同じフォルダの他の * を消す）。親フォルダも表示する */
function choose(vis, n) {
  for (const s of n.parent?.children || []) if (s.radio && s !== n) vis.set(s.id, false);
  vis.set(n.id, true);
  for (let p = n.parent; p && p.id >= 0; p = p.parent) if (!p.forced) vis.set(p.id, true);
}

/** そのノードを描くか（! はいつも表示、:flip は反転のときだけ） */
function shown(n, vis, flipped) {
  if (n.flip) return false;
  if (n.forced) return true;
  return vis.has(n.id) ? vis.get(n.id) : n.visible;
}

/** 反転したときの差し替え（name:flipx）があればそれを使う */
function variant(n, flipped) {
  if (!flipped || !n.parent) return n;
  return n.parent.children.find((s) => s.flip && (s.flip === 'x' || s.flip === 'xy') && s.name === n.name && !!s.children === !!n.children) || n;
}

/** フォルダの中身を ctx に合成する（scale：縮小率） */
function drawChildren(ctx, list, vis, flipped, s, W, H) {
  for (let i = 0; i < list.length; i++) {
    const n0 = list[i];
    if (n0.clipping) continue; // クリッピングは下のレイヤー（ベース）と一緒に描く
    const clips = [];
    for (let j = i + 1; j < list.length && list[j].clipping; j++) clips.push(list[j]);
    if (!shown(n0, vis, flipped)) continue;
    const n = variant(n0, flipped);
    const visibleClips = clips.filter((c) => shown(c, vis, flipped)).map((c) => variant(c, flipped));
    if (!n.children && !visibleClips.length) {
      // ふつうのレイヤー
      if (!n.canvas) continue;
      ctx.globalAlpha = n.opacity;
      ctx.globalCompositeOperation = n.blend;
      ctx.drawImage(n.canvas, n.left * s, n.top * s, n.canvas.width * s, n.canvas.height * s);
      continue;
    }
    // フォルダ、またはクリッピングのあるレイヤー：いったん別の canvas に描く
    const tmp = makeCanvas(W, H), g = tmp.getContext('2d');
    if (n.children) drawChildren(g, n.children, vis, flipped, s, W, H);
    else if (n.canvas) g.drawImage(n.canvas, n.left * s, n.top * s, n.canvas.width * s, n.canvas.height * s);
    for (const c of visibleClips) {
      if (c.blend === 'source-over') {
        // ふつうの描画モード：ベースの形の中だけに描く（source-atop はベースの不透明度を保つ）
        g.globalCompositeOperation = 'source-atop';
        g.globalAlpha = c.opacity;
        if (c.children) { const t2 = makeCanvas(W, H); drawChildren(t2.getContext('2d'), c.children, vis, flipped, s, W, H); g.drawImage(t2, 0, 0); }
        else if (c.canvas) g.drawImage(c.canvas, c.left * s, c.top * s, c.canvas.width * s, c.canvas.height * s);
      } else {
        // 乗算などは、ベースの形で切り抜いてから、その描画モードで重ねる
        const t2 = makeCanvas(W, H), g2 = t2.getContext('2d');
        if (c.children) drawChildren(g2, c.children, vis, flipped, s, W, H);
        else if (c.canvas) g2.drawImage(c.canvas, c.left * s, c.top * s, c.canvas.width * s, c.canvas.height * s);
        g2.globalCompositeOperation = 'destination-in';
        g2.drawImage(tmp, 0, 0);
        g.globalCompositeOperation = c.blend;
        g.globalAlpha = c.opacity;
        g.drawImage(t2, 0, 0);
      }
    }
    ctx.globalAlpha = n.opacity;
    ctx.globalCompositeOperation = n.blend;
    ctx.drawImage(tmp, 0, 0);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/** 表示状態で合成した canvas（PSD 全体の大きさ × scale） */
export function composeRaw(doc, vis = new Map(), { scale = 1, flip = false } = {}) {
  const W = Math.max(1, Math.round(doc.width * scale)), H = Math.max(1, Math.round(doc.height * scale));
  const c = makeCanvas(W, H);
  drawChildren(c.getContext('2d'), doc.root.children, vis, flip, scale, W, H);
  return c;
}

/**
 * 絵のある範囲：すべてのレイヤー（隠れている差分も含む）の範囲を合わせたもの。すべての表情で同じ範囲を使う。
 * 画面全体をおおうレイヤー（背景など）は除く。そういうレイヤーしかなければ null
 */
function layerBox(doc) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const area = doc.width * doc.height;
  for (const n of doc.nodes) {
    if (!n.canvas || n.canvas.width * n.canvas.height > area * 0.85) continue;
    x0 = Math.min(x0, n.left); y0 = Math.min(y0, n.top);
    x1 = Math.max(x1, n.left + n.canvas.width); y1 = Math.max(y1, n.top + n.canvas.height);
  }
  if (!(x1 > x0)) return null;
  const pad = 0.01 * Math.max(doc.width, doc.height);
  const x = Math.max(0, x0 - pad), y = Math.max(0, y0 - pad);
  return { x, y, w: Math.min(doc.width, x1 + pad) - x, h: Math.min(doc.height, y1 + pad) - y };
}

/** 既定の表示で、絵のある範囲（透明な余白を除く） */
function trimBox(doc) {
  const s = Math.min(1, 400 / Math.max(doc.width, doc.height));
  const c = composeRaw(doc, new Map(), { scale: s });
  const { data, width, height } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (data[(y * width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return { x: 0, y: 0, w: doc.width, h: doc.height };
  // 腕を上げた差分などがはみ出さないよう、少し広めに
  const pad = 0.03 * Math.max(doc.width, doc.height);
  const x = Math.max(0, x0 / s - pad), y = Math.max(0, y0 / s - pad);
  return { x, y, w: Math.min(doc.width, (x1 + 1) / s + pad) - x, h: Math.min(doc.height, (y1 + 1) / s + pad) - y };
}

/**
 * 選び方の一覧（後ろのものが優先）で合成した絵。結果はキャッシュする
 * → { image, width, height }（余白を除いた範囲。height は高さ hPx に合わせた縮小）
 */
export function composePsd(doc, sels, { height = null, flip = false, trim = true, box: crop = null } = {}) {
  const vis = new Map();
  for (const s of sels) applySelection(doc, vis, s);
  let box = crop || (trim ? doc.bbox : { x: 0, y: 0, w: doc.width, h: doc.height });
  // 反転するときは切り抜く範囲も左右を入れかえる
  if (crop && flip) box = { ...box, x: doc.width - box.x - box.w };
  // 高さを 32px 刻みに丸めてキャッシュを効かせる（大きすぎる縮小は画質が落ちるので、必要な大きさで合成）
  const want = height ? Math.min(box.h, Math.ceil(height / 32) * 32) : box.h;
  const scale = want / box.h;
  const key = `${[...vis].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}${v ? '+' : '-'}`).join('')}|${flip ? 1 : 0}|${Math.round(want)}|${trim ? 1 : 0}|${crop ? [box.x, box.y, box.w, box.h].map(Math.round).join(',') : ''}`;
  let hit = doc.cache.get(key);
  if (!hit) {
    const full = composeRaw(doc, vis, { scale, flip });
    const c = makeCanvas(Math.round(box.w * scale), Math.round(box.h * scale));
    c.getContext('2d').drawImage(full, -box.x * scale, -box.y * scale);
    hit = { image: c, width: c.width, height: c.height };
    doc.cache.set(key, hit);
    // 古いものから捨てる
    if (doc.cache.size > 48) doc.cache.delete(doc.cache.keys().next().value);
  } else {
    doc.cache.delete(key);
    doc.cache.set(key, hit);
  }
  return hit;
}

/** いくつかのフォルダ（"目" "口" など）のレイヤーが占める範囲（PSD の座標）。見つからなければ null */
export function partsBox(doc, folders) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const want = folders.filter(Boolean).map((f) => String(f));
  for (const n of doc.nodes) {
    if (n.children || n.flip) continue;
    const path = pathOf(n);
    if (!want.some((f) => path === f || path.startsWith(f + '/'))) continue;
    // 画像を読まないとき（Node）は PSD に書かれた範囲を使う
    const w = n.canvas ? n.canvas.width : (n.raw.right ?? 0) - (n.raw.left ?? 0);
    const h = n.canvas ? n.canvas.height : (n.raw.bottom ?? 0) - (n.raw.top ?? 0);
    if (!(w > 0 && h > 0)) continue;
    x0 = Math.min(x0, n.left); y0 = Math.min(y0, n.top);
    x1 = Math.max(x1, n.left + w); y1 = Math.max(y1, n.top + h);
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * 切り抜く範囲：crop = "face"（顔）/ "bust"（胸から上）/ [x0, y0, x1, y1]（絵のある範囲に対する割合 0〜1）
 * face = 目・口・眉のフォルダの範囲（faceFolders）
 */
export function cropBox(doc, crop, faceFolders = []) {
  const b = doc.bbox;
  if (!crop) return null;
  if (Array.isArray(crop) && crop.length === 4) {
    const [a, c, d, e] = crop.map(Number);
    return { x: b.x + b.w * a, y: b.y + b.h * c, w: b.w * Math.max(0.02, d - a), h: b.h * Math.max(0.02, e - c) };
  }
  const f = partsBox(doc, faceFolders);
  if (!f) return crop === 'bust' ? { x: b.x, y: b.y, w: b.w, h: b.h * 0.5 } : { x: b.x, y: b.y, w: b.w, h: b.h * 0.3 };
  const cx = f.x + f.w / 2;
  if (crop === 'face') {
    const s = Math.max(f.w, f.h) * 1.9;
    const y = Math.max(b.y, f.y + f.h / 2 - s * 0.55);
    return { x: cx - s / 2, y, w: s, h: s };
  }
  // bust：頭のてっぺんから胸のあたりまで。横は顔を中心に（しっぽや広げた腕で横長にならないように）
  const fh = Math.max(f.h, f.w * 0.8);
  const bottom = Math.min(b.y + b.h, f.y + f.h + fh * 1.9);
  const h = bottom - b.y;
  const w = Math.min(b.w, h * 0.95);
  const x = Math.max(b.x, Math.min(b.x + b.w - w, cx - w / 2));
  return { x, y: b.y, w, h };
}

/** 選び方の中で見つからなかった名前（検査用） */
export function missingNames(doc, sels) {
  const missing = [];
  const vis = new Map();
  for (const s of sels) applySelection(doc, vis, s, missing);
  return missing;
}

/** レイヤーの木（道具・説明用）：[{ path, name, radio, forced, visible, group, depth }] */
export function psdTree(doc) {
  const out = [];
  const walk = (list, depth) => {
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i];
      out.push({ path: pathOf(n), name: n.name, raw: n.raw, radio: n.radio, forced: n.forced, flip: n.flip, visible: n.visible, group: !!n.children, depth });
      if (n.children) walk(n.children, depth + 1);
    }
  };
  walk(doc.root.children, 0);
  return out;
}

/** ラジオボタン（*）のあるフォルダと選択肢 → [{ folder: "目", path: "顔/目", options: ["普通目", ...], current }] */
export function radioGroups(doc) {
  const out = [];
  for (const n of [doc.root, ...doc.nodes]) {
    if (!n.children) continue;
    const opts = n.children.filter((c) => c.radio && !c.flip);
    if (opts.length < 2) continue;
    out.push({ folder: n.name || '(いちばん上)', path: pathOf(n), options: opts.map((c) => c.name), current: opts.find((c) => c.visible)?.name ?? null });
  }
  return out;
}
