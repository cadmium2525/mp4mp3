/*
 * つなぐ：見た目と素材（クリップのルック・静止画の保存・フリーズ・スタンプ・画面分割）。
 * App のメソッドとして取り付ける（installVisual）。どれも端末の中だけで動く。
 */
import { layoutClips, newClip, newOverlay, newText, uid, TEXT_STYLES } from './engine/project.js';
import { GRADES, LOOKS, applyLook } from './engine/post.js';
import { drawText, loadFonts } from './engine/render.js';
import * as store from './store.js';

// ルックの見本に付ける短い名前
const SHORT = { cinematic: 'シネマ', fade: 'フェード', noir: 'ノワール', mono: 'モノクロ', warm: 'あたたか' };

/* ---------- スタンプ ---------- */

const EMOJI = [
  ['顔', '😂 🤣 😊 😍 🥰 😎 🤔 😳 😱 😭 😤 😡 🥺 🤯 🥳 😇 🙄 😏 🤫 😴'],
  ['手', '👍 👎 👏 🙏 👉 👈 👆 👇 ✌️ 👌 💪 🙌 🤝 ✋ 🫶 🤞'],
  ['しるし', '❗ ❓ ‼️ ⁉️ 💯 ✨ 💥 💢 💦 💨 🔥 ⭐ 🌟 ❤️ 💔 💕 ✅ ❌ ⭕ ⚠️ 🎵 💡 💤 🆕 🆗 ➡️ ⬅️ ⬆️ ⬇️'],
  ['もの', '🎉 🎁 🏆 👑 💰 📣 📌 📷 🎬 🎮 ⏰ 🚀 💎 🍀 🌈 ☀️ 🌙 ⚡ 🍰 🍣 🍜 ☕ 🐶 🐱 🐰 🐻 🐼 🐧'],
];

// ことばのスタンプ（スタイル・出かた・ずっと続く動き）
const WORDS = [
  { text: 'えっ!?', style: 'yellow', anim: 'stamp', loop: 'shake' },
  { text: 'なるほど', style: 'pop', anim: 'pop', loop: 'float' },
  { text: 'www', style: 'double', anim: 'charpop', loop: 'bounce' },
  { text: '最高!', style: 'pop3d', anim: 'stamp', loop: 'pulse' },
  { text: 'ここ!', style: 'label', anim: 'pop', loop: 'pulse' },
  { text: '注目', style: 'yellow', anim: 'zoom', loop: 'pulse' },
  { text: 'NEW', style: 'neon', anim: 'pop', loop: 'pulse' },
  { text: 'SALE', style: 'gold', anim: 'stamp', loop: 'swing' },
  { text: 'まさかの…', style: 'elegant', anim: 'typewriter', loop: 'none' },
  { text: 'いいね!', style: 'pop', anim: 'charpop', loop: 'float' },
  { text: '続きは↓', style: 'telop', anim: 'slide', loop: 'float' },
  { text: 'チャンネル登録\nよろしく!', style: 'label', anim: 'pop', loop: 'pulse' },
  { text: 'Before', style: 'subtitle', anim: 'fade', loop: 'none' },
  { text: 'After', style: 'subtitle', anim: 'fade', loop: 'none' },
  { text: '本日の主役', style: 'gold', anim: 'charzoom', loop: 'none' },
  { text: '〜完〜', style: 'elegant', anim: 'fade', loop: 'none' },
];

/* ---------- 画面分割 ---------- */

const SPLITS = {
  lr: { label: '左右', cells: [[0, 0, 0.5, 1], [0.5, 0, 1, 1]] },
  tb: { label: '上下', cells: [[0, 0, 1, 0.5], [0, 0.5, 1, 1]] },
  g4: { label: '4分割', cells: [[0, 0, 0.5, 0.5], [0.5, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]] },
  t12: { label: '上1・下2', cells: [[0, 0, 1, 0.5], [0, 0.5, 0.5, 1], [0.5, 0.5, 1, 1]] },
  t3: { label: '縦に3つ', cells: [[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 2 / 3], [0, 2 / 3, 1, 1]] },
  l3: { label: '横に3つ', cells: [[0, 0, 1 / 3, 1], [1 / 3, 0, 2 / 3, 1], [2 / 3, 0, 1, 1]] },
};

export function installVisual(App, { h, toast, downloadBlob }) {
  const P = App.prototype;

  const clipAtPlayhead = (app) => {
    const t = app.player.t;
    return layoutClips(app.project).find((x) => t >= x.start && t < x.end) || null;
  };

  /** 素材の 1 コマ（クリップの再生位置。写真ならその画像） */
  async function frameOf(app, clip, mt, maxSide = 1920) {
    const m = app.project.media[clip.media];
    if (!m) return null;
    const reader = app.lib.frameReader(clip.media, [Math.max(0, mt)], Math.min(maxSide, m.width || maxSide), Math.min(maxSide, m.height || maxSide));
    try { return await reader.next(); } finally { reader.close(); }
  }

  /* ===== ルック（クリップの色） ===== */

  /** 色調整のシートに出す、ルックの見本（今のコマで作る） */
  P.lookPicker = function (c, reopen) {
    const grid = h('div', { class: 'look-grid' });
    const cur = c.look && GRADES[c.look] ? c.look : '';
    const keys = ['', ...LOOKS];
    const cells = keys.map((k) => {
      const cv = h('canvas', { width: '120', height: '160' });
      const b = h('button', { type: 'button', class: 'look-chip' + (k === cur ? ' on' : '') }, cv, h('span', {}, k ? SHORT[k] || GRADES[k].label : 'なし'));
      b.addEventListener('click', () => {
        this.change(() => {
          if (k) { c.look = k; if (c.lookAmount == null) c.lookAmount = 0.8; } else { delete c.look; delete c.lookAmount; }
        });
        reopen();
      });
      grid.append(b);
      return { k, cv };
    });
    // 見本の絵：再生ヘッドの位置（クリップの外なら最初のコマ）
    const L = layoutClips(this.project).find((x) => x.clip === c);
    const t = this.player.t;
    const mt = L && t >= L.start && t < L.end ? c.in + (t - L.start) * (c.speed || 1) : c.in + 0.05;
    frameOf(this, c, mt, 320).then((src) => {
      if (!src || !grid.isConnected) return;
      const w = 120, hh = 160;
      const base = document.createElement('canvas');
      base.width = w; base.height = hh;
      const bx = base.getContext('2d');
      const s = Math.max(w / src.width, hh / src.height);
      bx.drawImage(src.image, (w - src.width * s) / 2, (hh - src.height * s) / 2, src.width * s, src.height * s);
      for (const { k, cv } of cells) {
        const g = applyLook(base, { look: k || undefined, lookAmount: 1, filter: c.filter }, w, hh);
        cv.getContext('2d').drawImage(g || base, 0, 0);
      }
    }).catch(() => {});
    return [
      h('div', { class: 'sec' }, h('div', { class: 'lbl' }, h('span', {}, 'ルック（フィルター）')), grid),
      cur ? this.slider('ルックの強さ', c.lookAmount ?? 1, 0, 1, 0.01, (v) => `${Math.round(v * 100)}%`, (v) => { c.lookAmount = v; }) : null,
    ];
  };

  /** 色（ルック・明るさなど）を全部のクリップにそろえる */
  P.copyColorToAll = function (c) {
    let n = 0;
    this.change(() => {
      for (const x of this.project.clips) {
        if (x === c) continue;
        x.filter = { ...(c.filter || {}) };
        if (c.look) { x.look = c.look; x.lookAmount = c.lookAmount ?? 1; } else { delete x.look; delete x.lookAmount; }
        n++;
      }
    });
    toast(n ? `${n} 本のクリップを同じ色にしました` : 'ほかのクリップがありません');
  };

  /* ===== 今のコマを画像で保存 ===== */

  P.saveStill = async function () {
    const p = this.project;
    this.player.pause();
    await new Promise((r) => setTimeout(r, 120));
    let cv;
    try { cv = this.player.renderStill(p.width, p.height); } catch (err) { return toast(`画像を作れませんでした：${err.message}`, 4000); }
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
    if (!blob) return toast('画像を作れませんでした');
    const sec = this.player.t.toFixed(1).replace('.', '_');
    const file = new File([blob], `${p.name}_${sec}秒.png`, { type: 'image/png' });
    const url = URL.createObjectURL(file);
    this.openSheet('今のコマを画像で保存', (body) => {
      const canShare = navigator.canShare?.({ files: [file] });
      body.append(
        h('img', { src: url, alt: '今のコマ', style: `width:100%;max-height:46vh;object-fit:contain;border-radius:8px;background:#000` }),
        h('p', { class: 'note' }, `${p.width} × ${p.height}（PNG）。文字や図形も入った、書き出しと同じ見た目です。サムネイル作りに。`),
        h('div', { class: 'row-btns' },
          canShare ? h('button', { class: 'btn primary', type: 'button', onclick: () => navigator.share({ files: [file] }).catch(() => {}) }, '共有・写真に保存') : null,
          h('button', { class: 'btn', type: 'button', onclick: () => downloadBlob(file, file.name) }, 'ダウンロード')),
      );
    }, { tall: true });
  };

  /* ===== フリーズ（今のコマで止める） ===== */

  P.freezeFrame = async function (clipId, dur = 2) {
    const p = this.project;
    const L = layoutClips(p).find((x) => x.clip.id === clipId);
    if (!L) return;
    const c = L.clip;
    const media = p.media[c.media];
    if (media?.kind !== 'video') return toast('動画のクリップで使えます');
    const t = this.player.t;
    if (t < L.start - 1e-3 || t > L.end + 1e-3) return toast('クリップの中に再生ヘッドを合わせてください');
    this.player.pause();
    const sp = c.speed || 1;
    const mt = Math.min(c.out - 0.02, Math.max(c.in, c.in + (t - L.start) * sp));
    toast('静止画を作っています…', 20000);
    let meta, file;
    try {
      const src = await frameOf(this, c, mt);
      if (!src) throw new Error('この位置の映像を取り出せませんでした');
      const s = Math.min(1, 1920 / Math.max(src.width, src.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(src.width * s);
      cv.height = Math.round(src.height * s);
      cv.getContext('2d').drawImage(src.image, 0, 0, cv.width, cv.height);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));
      file = new File([blob], `フリーズ_${media.name.replace(/\.[^.]+$/, '')}_${mt.toFixed(1)}.jpg`, { type: 'image/jpeg' });
      meta = await this.lib.add(file);
      await store.putMedia(p.id, meta, file);
    } catch (err) {
      return toast(err.message || '静止画を作れませんでした', 4000);
    }
    let still;
    this.change(() => {
      p.media[meta.id] = meta;
      const keep = ['fit', 'zoom', 'x', 'y', 'fill', 'look', 'lookAmount', 'cutout'];
      still = newClip(meta, { out: dur, kenburns: false, filter: { ...(c.filter || {}) } });
      for (const k of keep) if (c[k] != null) still[k] = JSON.parse(JSON.stringify(c[k]));
      const i = p.clips.indexOf(c);
      if (t - L.start < 0.05) {
        // 先頭：静止画を前に入れる（切り替え効果は静止画へ移す）
        still.transition = c.transition;
        c.transition = { type: 'none', duration: c.transition?.duration ?? 0.5 };
        p.clips.splice(i, 0, still);
      } else if (L.end - t < 0.05) {
        p.clips.splice(i + 1, 0, still);
      } else {
        const b = JSON.parse(JSON.stringify(c));
        b.id = uid('c');
        b.in = mt;
        b.transition = { type: 'none', duration: 0.5 };
        c.out = mt;
        p.clips.splice(i + 1, 0, still, b);
      }
    });
    this.select({ type: 'clip', id: still.id });
    toast(`${dur} 秒止めました（長さはブロックの端で変えられます）`, 3500);
  };

  /* ===== スタンプ ===== */

  P.addSticker = function (spec) {
    const p = this.project;
    const t = Math.min(this.player.t, Math.max(0, this.player.duration - 0.5));
    const jitter = () => (Math.random() - 0.5);
    const tx = newText(t, { end: t + 2.5 });
    if (spec.emoji) {
      Object.assign(tx, { text: spec.emoji, style: 'title', font: 'gothic', color: '#ffffff', stroke: null, strokeWidth: 0, strokes: null, bg: null, shadow: true, glow: null, extrude: null, size: 0.16, anim: 'pop', loop: 'float', x: 0.5 + jitter() * 0.3, y: 0.4 + jitter() * 0.2 });
    } else {
      const { label, ...st } = TEXT_STYLES[spec.style] || TEXT_STYLES.telop;
      Object.assign(tx, { strokes: null, glow: null, extrude: null, bg: null, shadow: false }, st, { style: spec.style, text: spec.text, anim: spec.anim, loop: spec.loop, x: 0.5 + jitter() * 0.2, y: 0.32 + jitter() * 0.16 });
      tx.size = Math.max(st.size || 0.08, 0.085);
    }
    this.change(() => p.texts.push(tx));
    this.select({ type: 'text', id: tx.id });
    return tx;
  };

  P.stickerDialog = function () {
    this.openSheet('スタンプ', (body) => {
      const words = h('div', { class: 'style-grid' });
      const chips = [];
      for (const w of WORDS) {
        const cv = h('canvas', { width: '184', height: '104' });
        const b = h('button', { type: 'button', class: 'style-chip', 'aria-label': w.text }, cv);
        b.addEventListener('click', () => { this.closeSheet(); this.addSticker(w); });
        words.append(b);
        chips.push([cv, w]);
      }
      const paint = () => {
        for (const [cv, w] of chips) {
          const ctx = cv.getContext('2d');
          ctx.clearRect(0, 0, cv.width, cv.height);
          const { label, ...st } = TEXT_STYLES[w.style];
          drawText(ctx, 184, 104, { ...newText(0), ...st, text: w.text, x: 0.5, y: 0.5, size: w.text.includes('\n') ? 0.2 : 0.28, anim: 'none', loop: 'none', end: 1 }, 0.5);
        }
      };
      paint();
      setTimeout(() => loadFonts({ texts: WORDS.map((w) => ({ font: TEXT_STYLES[w.style].font, text: w.text })) }).then(() => { if (words.isConnected) paint(); }), 0);
      body.append(h('div', { class: 'sec' }, h('div', { class: 'lbl' }, h('span', {}, 'ことば')), words));
      for (const [label, list] of EMOJI) {
        const grid = h('div', { class: 'emoji-grid' });
        for (const e of list.split(' ')) {
          grid.append(h('button', { type: 'button', class: 'emoji', onclick: () => { this.closeSheet(); this.addSticker({ emoji: e }); } }, e));
        }
        body.append(h('div', { class: 'sec' }, h('div', { class: 'lbl' }, h('span', {}, label)), grid));
      }
      body.append(h('p', { class: 'note' }, 'スタンプは文字と同じように、ドラッグで動かしたり、ピンチで大きさを変えたりできます。「動き」で出かたも変えられます。'));
    }, { tall: true });
  };

  /* ===== 画面分割 ===== */

  /** files の動画・写真をマスに入れる。useClip なら 1 つ目のマスは今のクリップ */
  P.makeSplit = async function (key, files, { useClip = true, gap = 0.006, color = '#ffffff' } = {}) {
    const p = this.project;
    const def = SPLITS[key];
    if (!def) return 0;
    const W = p.width, H = p.height, base = Math.min(W, H);
    const L = clipAtPlayhead(this);
    const start = L ? L.start : Math.min(this.player.t, Math.max(0, this.player.duration - 0.5));
    const dur = L ? L.end - L.start : 5;
    const metas = [];
    for (const f of files) {
      toast(`読み込み中… ${f.name}`, 60000);
      try {
        const meta = await this.lib.add(f);
        if (meta.kind === 'audio') throw new Error('動画か写真を選んでください');
        await store.putMedia(p.id, meta, f);
        metas.push(meta);
      } catch (err) {
        toast(`${f.name}：${err.message}`, 4000);
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
    const sources = [];
    if (useClip && L) sources.push({ clip: L.clip });
    for (const m of metas) sources.push({ meta: m });
    if (!sources.length) { toast('マスに入れる動画・写真がありません'); return 0; }
    const made = [];
    this.change(() => {
      for (const m of metas) p.media[m.id] = m;
      def.cells.forEach(([x0, y0, x1, y1], i) => {
        const s = sources[i % sources.length];
        const geo = {
          x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: ((x1 - x0) * W) / base, h: ((y1 - y0) * H) / base,
          scale: 1, rotation: 0, mask: 'round', radius: 0, border: gap, borderColor: color, shadow: false, anim: 'none', loop: 'none',
        };
        let o;
        if (s.clip) {
          const c = s.clip;
          o = newOverlay(p.media[c.media], start, { ...geo, in: c.in, out: c.out, speed: c.speed || 1, volume: 0 });
        } else {
          const m = s.meta;
          o = newOverlay(m, start, { ...geo, in: 0, out: m.kind === 'image' ? dur : Math.min(m.duration, dur), volume: i < sources.length ? 1 : 0 });
        }
        p.overlays.push(o);
        made.push(o);
      });
    });
    toast(`${made.length} マスの画面分割にしました（マスをタップすると、中身の位置や音量を変えられます）`, 4500);
    return made.length;
  };

  P.splitScreenDialog = function (st = {}) {
    const p = this.project;
    const L = clipAtPlayhead(this);
    let key = st.key || 'tb', useClip = st.useClip ?? !!L, gap = st.gap ?? 0.006, color = st.color || '#ffffff';
    const need = () => SPLITS[key].cells.length - (useClip && L ? 1 : 0);
    this.openSheet('画面分割', (body) => {
      const grid = h('div', { class: 'split-grid' });
      const info = h('p', { class: 'note big' }, '');
      const go = h('button', {
        class: 'btn primary wide', type: 'button', onclick: () => {
          if (need() > 0) picker.click();
          else { this.closeSheet(); this.makeSplit(key, [], { useClip, gap, color }); }
        },
      });
      const upd = () => {
        info.textContent = need() > 0 ? `次の画面で、動画・写真を ${need()} つ選んでください（少ないときはくり返して入れます）` : '今のクリップだけで並べます';
        go.textContent = need() > 0 ? '動画・写真を選ぶ' : '並べる';
      };
      for (const [k, d] of Object.entries(SPLITS)) {
        const cv = h('canvas', { width: String(p.width >= p.height ? 64 : 40), height: String(p.width >= p.height ? 40 : 64) });
        const x = cv.getContext('2d');
        x.fillStyle = '#555';
        x.fillRect(0, 0, cv.width, cv.height);
        d.cells.forEach(([x0, y0, x1, y1], i) => { x.fillStyle = i === 0 && useClip && L ? '#ff9a5c' : '#8aa4d6'; x.fillRect(x0 * cv.width + 1.5, y0 * cv.height + 1.5, (x1 - x0) * cv.width - 3, (y1 - y0) * cv.height - 3); });
        const b = h('button', { type: 'button', class: k === key ? 'on' : '' }, cv, h('span', {}, d.label));
        b.addEventListener('click', () => { key = k; for (const c of grid.children) c.classList.toggle('on', c === b); upd(); });
        grid.append(b);
      }
      const picker = h('input', { type: 'file', accept: 'video/*,image/*', multiple: '', style: 'display:none' });
      picker.addEventListener('change', async () => {
        const files = [...picker.files];
        picker.value = '';
        this.closeSheet();
        await this.makeSplit(key, files, { useClip, gap, color });
      });
      body.append(
        h('div', { class: 'sec' }, h('div', { class: 'lbl' }, h('span', {}, '並べ方')), grid),
        L ? this.toggle('1つ目のマス（オレンジ）に今のクリップを使う', useClip, (v) => { setTimeout(() => { this.closeSheet(); this.splitScreenDialog({ key, useClip: v, gap, color }); }); }) : null,
        this.seg('すき間', [[0, 'なし'], [0.006, '細い'], [0.014, '太い']], gap, (v) => { gap = v; }),
        this.seg('すき間の色', [['#ffffff', '白'], ['#000000', '黒'], ['#ffe14d', '黄']], color, (v) => { color = v; }),
        info,
        h('div', { class: 'sec' }, go),
        h('p', { class: 'note' }, '並べた映像はワイプと同じです。タップして「編集」で、マスの中の位置（左右・上下）や音量を変えられます。'),
        picker,
      );
      upd();
    });
  };
}
