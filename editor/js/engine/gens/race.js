/*
 * つなぐ：ビー玉レース（実況動画の「ゲーム」。素材なしで作れる）
 * 計算は js/engine/racesim.js（決まった結果になる）。出来事の一覧は node editor/tools/race.mjs で見られる。
 *
 * params: { n: 玉の数, names: ["ずんだもん", "めたん"], colors: ["#7bc74d", "#e25b9c"], sections: 区間の数, hold: スタートまでの秒,
 *           panel: true（順位表）, labels: true（玉の上の名前）, title: "見出し" }
 */
import { registerGen } from './index.js';
import { FONTS } from '../fonts.js';
import { simulateRace, rankingAt, RACE_W, MARBLE_R, DEFAULT_NAMES, DEFAULT_COLORS } from '../racesim.js';

const cache = new Map();
/** 同じ設定のレースは 1 回だけ計算する */
export function raceOf(p, seed) {
  const key = JSON.stringify([p.n, seed, p.sections, p.hold]);
  let r = cache.get(key);
  if (!r) {
    r = simulateRace({ n: p.n, seed, sections: p.sections, hold: p.hold });
    cache.set(key, r);
    if (cache.size > 8) cache.delete(cache.keys().next().value);
  }
  return r;
}

const lighten = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.round(v + (255 - v) * k);
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};

registerGen('race', {
  label: 'ビー玉レース', cat: 'algo', desc: '玉がコースを転がって競争する（実況用。結果はシードで決まる）',
  defaults: { n: 4, sections: 6, hold: 2, names: null, colors: null, title: '', panel: true, labels: true, align: 'center', speed: 1 },
  params: [
    { key: 'n', label: '玉の数', min: 2, max: 8, step: 1 },
    { key: 'sections', label: '区間の数', min: 3, max: 12, step: 1 },
    { key: 'hold', label: 'スタートまで（秒）', min: 0, max: 60, step: 0.5 },
  ],
  fontText: (g) => ({ text: `${(g.params?.names || DEFAULT_NAMES).join('')}${g.params?.title || ''}順位ゴールよーいスタート！位秒差先頭0123456789.`, fonts: ['gothic', 'rounded'] }),
  draw(c) {
    const { ctx, W, H, p } = c;
    const n = Math.max(2, Math.min(8, Math.round(p.n)));
    const race = raceOf({ ...p, n }, c.seed);
    const names = Array.from({ length: n }, (_, i) => p.names?.[i] ?? DEFAULT_NAMES[i]);
    const colors = Array.from({ length: n }, (_, i) => p.colors?.[i] ?? c.item.colors?.[i] ?? DEFAULT_COLORS[i]);
    const t = Math.max(0, c.t);
    const kf = Math.min(race.frames.length - 1.001, t * race.fps);
    const k0 = Math.floor(kf), fr = kf - k0;
    const F0 = race.frames[k0], F1 = race.frames[Math.min(race.frames.length - 1, k0 + 1)];
    const pos = (i) => [F0[i * 2] + (F1[i * 2] - F0[i * 2]) * fr, F0[i * 2 + 1] + (F1[i * 2 + 1] - F0[i * 2 + 1]) * fr];

    // 配置：横長ならコースをまん中（align: "left" なら左）、順位表を右に。縦長ならコースを全面に
    const wide = W / H > 1.05;
    const showPanel = p.panel !== false;
    const left = p.align === 'left';
    const cw = wide ? Math.min(W * (left ? 0.6 : 0.42), H * 0.78) : W;
    const ch = H;
    const ox = wide ? (left ? W * 0.03 : (W - cw) / 2) : 0;
    const s = cw / RACE_W;
    const viewH = ch / s;
    const cam = race.camera[k0] + (race.camera[Math.min(race.camera.length - 1, k0 + 1)] - race.camera[k0]) * fr;
    let top = cam - viewH * 0.42;
    top = Math.max(-4, Math.min(race.course.length - viewH, top));
    const X = (x) => ox + x * s, Y = (y) => (y - top) * s;
    const font = FONTS.gothic, rfont = FONTS.rounded;

    // コースの背景
    ctx.save();
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(ox, 0, cw, ch, Math.min(cw, ch) * 0.03) : ctx.rect(ox, 0, cw, ch);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#1c2440'); bg.addColorStop(1, '#121831');
    ctx.fillStyle = bg; ctx.fillRect(ox, 0, cw, ch);
    // 目もり（動きがわかるように）
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = Math.max(1, s * 0.3);
    for (let y = Math.floor(top / 10) * 10; y < top + viewH; y += 10) { ctx.beginPath(); ctx.moveTo(ox, Y(y)); ctx.lineTo(ox + cw, Y(y)); ctx.stroke(); }
    // ゴール
    const fy = Y(race.course.finishY);
    const sq = s * 2.5;
    for (let i = 0; i * sq < cw; i++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#ffffff' : '#20263a';
      ctx.fillRect(ox + i * sq, fy - sq + j * sq, sq, sq);
    }
    ctx.fillStyle = '#ffd23d';
    ctx.font = `${rfont.weight} ${Math.round(s * 5)}px ${rfont.family}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText('GOAL', ox + cw / 2, fy - sq - s);
    // 坂・段
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#c9d4f2'; ctx.lineWidth = s * 1.8;
    for (const g of race.course.segs) {
      if (Math.max(g[1], g[3]) < top - 5 || Math.min(g[1], g[3]) > top + viewH + 5) continue;
      ctx.beginPath(); ctx.moveTo(X(g[0]), Y(g[1])); ctx.lineTo(X(g[2]), Y(g[3])); ctx.stroke();
    }
    // ピン・バンパー
    for (const q of race.course.pegs) {
      if (q[1] < top - 8 || q[1] > top + viewH + 8) continue;
      ctx.beginPath(); ctx.arc(X(q[0]), Y(q[1]), q[2] * s, 0, Math.PI * 2);
      if (q[3] > 0.9) {
        ctx.fillStyle = '#ff5c8a'; ctx.fill();
        ctx.lineWidth = s * 0.8; ctx.strokeStyle = '#ffd1df'; ctx.stroke();
      } else { ctx.fillStyle = '#8fa3d9'; ctx.fill(); }
    }
    // 風車
    const rt = Math.max(0, t - race.hold);
    for (const sp of race.course.spinners) {
      if (Math.abs(sp.y - (top + viewH / 2)) > viewH) continue;
      const a = sp.w * rt, cx = Math.cos(a) * sp.len, sy = Math.sin(a) * sp.len;
      ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = s * 2;
      ctx.beginPath(); ctx.moveTo(X(sp.x - cx), Y(sp.y - sy)); ctx.lineTo(X(sp.x + cx), Y(sp.y + sy)); ctx.stroke();
      ctx.beginPath(); ctx.arc(X(sp.x), Y(sp.y), s * 1.6, 0, Math.PI * 2); ctx.fillStyle = '#ff9a3d'; ctx.fill();
    }
    // 区間の名前
    ctx.font = `${font.weight} ${Math.round(s * 3.2)}px ${font.family}`;
    ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    for (const z of race.course.zones) {
      if (z.y1 < top || z.y0 > top + viewH) continue;
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(ox, Y(z.y0), cw, Math.max(1, s * 0.4));
      const zw = ctx.measureText(z.name).width;
      ctx.fillStyle = 'rgba(8,12,28,0.6)';
      ctx.fillRect(ox + s * 0.8, Y(z.y0) + s * 0.6, zw + s * 1.4, s * 4.2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText(z.name, ox + s * 1.5, Y(z.y0) + s * 1);
    }
    // スタートの門
    if (t < race.hold) {
      ctx.strokeStyle = '#ff5c5c'; ctx.lineWidth = s * 1.4;
      ctx.beginPath(); ctx.moveTo(X(4), Y(12 + MARBLE_R + 1)); ctx.lineTo(X(96), Y(12 + MARBLE_R + 1)); ctx.stroke();
    }
    // 玉（軌跡 → 玉 → 名前）
    const R = MARBLE_R * s;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      for (let k = Math.max(0, k0 - 10); k <= k0; k++) {
        const f = race.frames[k];
        const x = X(f[i * 2]), y = Y(f[i * 2 + 1]);
        k === Math.max(0, k0 - 10) ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.strokeStyle = colors[i]; ctx.globalAlpha = 0.3; ctx.lineWidth = R * 0.9; ctx.stroke(); ctx.globalAlpha = 1;
    }
    const rank = rankingAt(race, t);
    const finishedAt = (i) => race.finish.find((f) => f.who === i);
    // 名前の札が重ならないよう、近い玉どうしは上下にずらす
    const lab = new Map();
    if (p.labels !== false) {
      ctx.font = `${font.weight} ${Math.round(s * 3)}px ${font.family}`;
      const placed = [];
      for (const who of rank) {
        const [x0, y0] = pos(who);
        const label = names[who].length > 6 ? names[who].slice(0, 6) : names[who];
        const tw = ctx.measureText(label).width + s * 2;
        let ly = Y(y0) - R - s * 1.2;
        for (let k = 0; k < 6; k++) {
          const hit = placed.find((q) => Math.abs(q.x - X(x0)) < (q.w + tw) / 2 && Math.abs(q.y - ly) < s * 3.9);
          if (!hit) break;
          ly = hit.y - s * 4.1;
        }
        placed.push({ x: X(x0), y: ly, w: tw });
        lab.set(who, { label, ly, tw: tw - s * 2 });
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      const who = rank[i];
      const [x0, y0] = pos(who);
      const x = X(x0), y = Y(y0);
      const gr = ctx.createRadialGradient(x - R * 0.35, y - R * 0.35, R * 0.1, x, y, R);
      gr.addColorStop(0, lighten(colors[who], 0.7)); gr.addColorStop(0.5, colors[who]); gr.addColorStop(1, lighten(colors[who], -0.0));
      ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
      ctx.fillStyle = gr; ctx.fill();
      ctx.lineWidth = Math.max(1, s * 0.35); ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.stroke();
      if (lab.has(who)) {
        const { label, ly, tw } = lab.get(who);
        ctx.font = `${font.weight} ${Math.round(s * 3)}px ${font.family}`;
        const lx = x;
        if (ly < y - R - s * 1.5) { ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = Math.max(1, s * 0.25); ctx.beginPath(); ctx.moveTo(x, y - R); ctx.lineTo(x, ly); ctx.stroke(); }
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(lx - tw / 2 - s, ly - s * 3.6, tw + s * 2, s * 3.8, s * 1.2) : ctx.rect(lx - tw / 2 - s, ly - s * 3.6, tw + s * 2, s * 3.8);
        ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
        ctx.fillText(label, lx, ly);
      }
    }
    // スタートの合図
    // スタートの合図（スタートの 2 秒前から。hold を長くすると、その間はスタート前の画面で待つ＝前置きのトークに使える）
    if (t < race.hold + 0.9 && race.hold - t <= 2) {
      const go = t >= race.hold;
      const txt = go ? 'スタート！' : 'よーい…';
      const k = go ? 1 + (t - race.hold) * 0.4 : 1;
      ctx.font = `${rfont.weight} ${Math.round(s * 11 * k)}px ${rfont.family}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = s * 2; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineJoin = 'round';
      ctx.globalAlpha = go ? Math.max(0, 1 - (t - race.hold) / 0.9) : 1;
      ctx.strokeText(txt, ox + cw / 2, ch * 0.62);
      ctx.fillStyle = go ? '#ffd23d' : '#ffffff';
      ctx.fillText(txt, ox + cw / 2, ch * 0.62);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // コースの枠
    ctx.lineWidth = Math.max(2, s * 0.6); ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(ox, 0, cw, ch, Math.min(cw, ch) * 0.03) : ctx.rect(ox, 0, cw, ch); ctx.stroke();

    // 順位表
    if (!showPanel) return;
    const px = wide ? ox + cw + W * 0.02 : W * 0.03;
    const pw = wide ? Math.min(W - px - W * 0.02, H * 0.6) : W * 0.5;
    const rowH = wide ? Math.min(H * 0.072, (H * 0.6) / n) : Math.min(H * 0.045, (H * 0.3) / n);
    const py = wide ? H * 0.04 : H * 0.02;
    const fs = rowH * 0.48;
    ctx.save();
    ctx.globalAlpha = wide ? 1 : 0.92;
    ctx.fillStyle = 'rgba(10,14,30,0.78)';
    const ph = rowH * (n + (p.title ? 1.9 : 1.2)) + rowH * 0.3;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(px, py, pw, ph, rowH * 0.3) : ctx.rect(px, py, pw, ph); ctx.fill();
    let yy = py + rowH * 0.25;
    ctx.textBaseline = 'middle';
    if (p.title) {
      ctx.fillStyle = '#ffd23d'; ctx.font = `${rfont.weight} ${Math.round(fs * 1.1)}px ${rfont.family}`; ctx.textAlign = 'left';
      ctx.fillText(p.title, px + rowH * 0.35, yy + rowH * 0.4, pw - rowH * 0.7);
      yy += rowH * 0.85;
    }
    ctx.fillStyle = '#9fb0d9'; ctx.font = `${font.weight} ${Math.round(fs * 0.8)}px ${font.family}`; ctx.textAlign = 'left';
    ctx.fillText('順位', px + rowH * 0.35, yy + rowH * 0.35);
    yy += rowH * 0.75;
    const leadY = pos(rank[0])[1];
    rank.forEach((who, k) => {
      const y = yy + k * rowH + rowH / 2;
      const fin = finishedAt(who);
      const done = fin.time != null && fin.time <= t;
      ctx.fillStyle = k === 0 ? '#ffd23d' : k === 1 ? '#d9e1f2' : k === 2 ? '#e0a370' : '#8090b0';
      ctx.font = `${rfont.weight} ${Math.round(fs * 1.05)}px ${rfont.family}`; ctx.textAlign = 'center';
      ctx.fillText(String(k + 1), px + rowH * 0.6, y);
      ctx.beginPath(); ctx.arc(px + rowH * 1.35, y, rowH * 0.26, 0, Math.PI * 2); ctx.fillStyle = colors[who]; ctx.fill();
      // 右側（ゴールの時間・先頭との差）を先に測って、名前はその残りの幅に収める
      ctx.font = `${font.weight} ${Math.round(fs * 0.72)}px ${font.family}`;
      const info = done ? `${(fin.time - race.hold).toFixed(2)}秒` : k > 0 && t > race.hold ? `-${Math.max(0, leadY - pos(who)[1]).toFixed(0)}m` : '';
      const iw = info ? ctx.measureText(info).width + rowH * 0.3 : 0;
      ctx.textAlign = 'right';
      if (info) { ctx.fillStyle = done ? '#ffd23d' : '#9fb0d9'; ctx.fillText(info, px + pw - rowH * 0.3, y); }
      ctx.fillStyle = '#ffffff'; ctx.font = `${font.weight} ${Math.round(fs)}px ${font.family}`; ctx.textAlign = 'left';
      ctx.fillText(names[who], px + rowH * 1.85, y, Math.max(rowH, pw - rowH * 2.15 - iw));
      if (done) { ctx.font = `${Math.round(fs * 0.9)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText(k === 0 ? '👑' : '', px + rowH * 1.35, y - rowH * 0.42); }
    });
    // 進み具合（下の線）
    const by = py + ph - rowH * 0.25;
    const bx0 = px + rowH * 0.4, bx1 = px + pw - rowH * 0.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = rowH * 0.08;
    ctx.beginPath(); ctx.moveTo(bx0, by); ctx.lineTo(bx1, by); ctx.stroke();
    for (let i = 0; i < n; i++) {
      const prog = Math.max(0, Math.min(1, (pos(i)[1] - 12) / (race.course.finishY - 12)));
      ctx.beginPath(); ctx.arc(bx0 + (bx1 - bx0) * prog, by, rowH * 0.13, 0, Math.PI * 2); ctx.fillStyle = colors[i]; ctx.fill();
    }
    ctx.restore();
  },
});
