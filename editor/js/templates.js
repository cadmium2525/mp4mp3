/*
 * つなぐ：テンプレート（オープニング・名前テロップ・区切り・強調・エンドカード）。
 * 文字・図形・エフェクト・効果音をまとめて、再生ヘッドの位置に入れる。入れた要素は group が同じになり、
 * タイムラインでどれかを動かすと一緒に動く（「グループ解除」でばらばらにできる）。
 * 形や位置は画面の比率（縦長・横長）に合わせて計算する。
 */
import { TEXT_STYLES, newText, newShape, newEffect, uid } from './engine/project.js';
import { textLayout } from './engine/text.js';
import { drawFrame, loadFonts } from './engine/render.js';
import { SFX_PRESETS } from '../../daw/js/engine/sfx.js';

export const TEMPLATE_CATS = [['open', 'オープニング'], ['lower', '名前・テロップ'], ['chapter', '区切り'], ['emph', '強調'], ['end', 'エンドカード']];

/** スタイルの見た目（装飾をいったん消してから） */
const st = (key) => {
  const { label, ...rest } = TEXT_STYLES[key];
  return { strokes: null, glow: null, extrude: null, bg: null, shadow: false, ...rest, style: key };
};
const plain = (o = {}) => ({ style: 'title', font: 'gothic', color: '#ffffff', stroke: null, strokeWidth: 0, strokes: null, glow: null, extrude: null, bg: null, shadow: false, ...o });

/*
 * build(f, G) → { texts, shapes, effects, sfx: [[効果音, 秒, 音量]] }
 * f：入力欄の文字。G：{ W, H, P: 縦長, FW / FH: 画面の幅・高さ（短い辺 = 1）, px / py: 短い辺の割合 → 画面の割合,
 *   measure(文字) → 1 行に並べたときの幅（短い辺 = 1）, fit(文字, 幅) → 幅に収まるように size を小さくした文字,
 *   lines(文字) → 画面に置いたときの行数（とても長いと、縮めきれずに折り返す）, half(文字) → 高さの半分（短い辺 = 1） }
 * 長い文字を入れても画面からはみ出さないように、決まった枠に入れる文字は fit で縮める（それ以外も最後に画面の幅で縮める）
 * 時刻（start / end / keys の t）はテンプレートの頭からの秒
 */
export const TEMPLATES = [
  /* ---------- オープニング ---------- */
  {
    id: 'open-simple', cat: 'open', label: 'シンプル', dur: 4,
    fields: [['title', 'タイトル', 'タイトル'], ['sub', 'サブタイトル', 'サブタイトル']],
    build: (f, G) => {
      const title = G.fit({ ...st('title'), text: f.title, size: G.P ? 0.12 : 0.1 }, G.FW * 0.88), size = title.size, y = 0.45;
      // 下半分の高さ（とても長くて 2 行になったときも、下線とサブタイトルが重ならないように）
      const half = size * (0.62 + 0.64 * (G.lines(title) - 1));
      return {
        texts: [
          { ...title, y, anim: 'charrise', exit: 'charfade', start: 0, end: 4, main: true },
          { ...G.fit({ ...st('title'), text: f.sub, size: 0.042, spacing: 0.15 }, G.FW * 0.88), y: y + G.py(half + 0.075), color: '#f2f2f2', anim: 'fade', exit: 'fade', start: 0.5, end: 4 },
        ],
        shapes: [{ kind: 'rect', x: 0.5, y: y + G.py(half + 0.012), w: Math.min(G.FW * 0.7, Math.max(0.3, Math.min(G.measure(title), G.FW * 0.9) * 0.8)), h: 0.006, fill: '#ffffff', anim: 'wipe', start: 0.25, end: 4 }],
        sfx: [['whoosh', 0, 0.55]],
      };
    },
  },
  {
    id: 'open-pop', cat: 'open', label: 'ポップ', dur: 3.5,
    fields: [['title', 'タイトル', 'はじまるよ!']],
    build: (f, G) => ({
      shapes: [{ kind: 'burst', x: 0.5, y: 0.5, w: 0.86, h: 0.86, fill: '#ff4f8b', anim: 'pop', loop: 'spin', start: 0, end: 3.5 }],
      texts: [{ ...G.fit({ ...st('pop3d'), text: f.title, size: G.P ? 0.13 : 0.12 }, G.FW * 0.88), y: 0.5, anim: 'charpop', exit: 'charzoom', loop: 'bounce', start: 0.1, end: 3.5, main: true }],
      effects: [{ type: 'confetti', start: 0.3, end: 3.5, intensity: 0.7 }],
      sfx: [['jajan', 0.05, 0.55]],
    }),
  },
  {
    id: 'open-cinema', cat: 'open', label: 'シネマ', dur: 5,
    fields: [['title', 'タイトル', 'ある夏の日'], ['sub', '小さい文字', 'A SHORT FILM']],
    build: (f, G) => {
      const title = G.fit({ ...st('elegant'), text: f.title, size: G.P ? 0.085 : 0.075, spacing: 0.25 }, G.FW * 0.86);
      const sub = G.fit({ ...st('elegant'), text: f.sub, size: 0.03, spacing: 0.5 }, G.FW * 0.86);
      return {
        effects: [{ type: 'letterbox', start: 0, end: 5, intensity: 1 }, { type: 'grade', start: 0, end: 5, intensity: 0.8, params: { preset: 'cinematic' } }],
        texts: [
          { ...title, y: 0.5, anim: 'charfade', charDelay: 0.09, charDur: 0.7, exit: 'fade', start: 0.3, end: 5, main: true },
          { ...sub, y: 0.5 + G.py(G.half(title) + 0.028 + G.half(sub)), color: '#d8d8d8', anim: 'fade', exit: 'fade', start: 1.4, end: 5 },
        ],
        sfx: [['braam', 0.2, 0.45]],
      };
    },
  },
  {
    id: 'open-neon', cat: 'open', label: 'ネオン', dur: 4,
    fields: [['title', 'タイトル', 'NIGHT VLOG'], ['sub', '小さい文字', 'in Tokyo']],
    build: (f, G) => {
      const title = G.fit({ ...st('neon'), text: f.title, size: G.P ? 0.12 : 0.11 }, G.FW * 0.86);
      const sub = G.fit({ ...st('neon'), text: f.sub, size: 0.05 }, G.FW * 0.86);
      return {
        shapes: [{ kind: 'rect', x: 0.5, y: 0.5, w: G.FW + 0.04, h: G.FH + 0.04, fill: '#05010f', opacity: 0.62, anim: 'fade', start: 0, end: 4 }],
        texts: [
          { ...title, y: 0.47, anim: 'charfade', charOrder: 'random', charDelay: 0.07, exit: 'charfade', start: 0.2, end: 4, main: true },
          { ...sub, y: 0.47 + G.py(G.half(title) + 0.03 + G.half(sub)), stroke: '#3ddcff', glow: { color: '#3ddcff', size: 0.5 }, anim: 'fade', exit: 'fade', start: 1, end: 4 },
        ],
        sfx: [['kiran', 0.25, 0.5]],
      };
    },
  },
  {
    id: 'open-count', cat: 'open', label: 'カウントダウン', dur: 4.4,
    fields: [['title', 'タイトル', 'スタート!']],
    build: (f, G) => ({
      shapes: [{ kind: 'ring', x: 0.5, y: 0.5, w: 0.5, h: 0.5, fill: '#ffffff', strokeWidth: 0.016, anim: 'pop', loop: 'pulse', start: 0, end: 2.4 }],
      texts: [
        ...[3, 2, 1].map((n, i) => ({ ...st('pop3d'), text: String(n), size: 0.28, y: 0.5, anim: 'stamp', exit: 'zoom', start: i * 0.8, end: i * 0.8 + 0.8 })),
        { ...G.fit({ ...st('title'), text: f.title, size: G.P ? 0.11 : 0.1 }, G.FW * 0.88), y: 0.5, anim: 'charpop', exit: 'fade', start: 2.4, end: 4.4, main: true },
      ],
      sfx: [['onebeep', 0, 0.5], ['onebeep', 0.8, 0.5], ['onebeep', 1.6, 0.5], ['jan', 2.4, 0.55]],
    }),
  },

  /* ---------- 名前・テロップ ---------- */
  {
    id: 'lower-name', cat: 'lower', label: '名前と肩書き', dur: 4.5,
    fields: [['name', '名前', '山田 花子'], ['role', '肩書き', 'カフェ店長']],
    build: (f, G) => {
      const x0 = G.P ? 0.07 : 0.05, y = G.P ? 0.72 : 0.8, bh = 0.17;
      const room = G.FW * (1 - x0 * 2) - 0.12;
      const name = G.fit(plain({ text: f.name, size: 0.062, align: 'left', anchor: 'left' }), room);
      const role = G.fit(plain({ text: f.role, size: 0.034, align: 'left', anchor: 'left', color: '#ffcc33' }), room);
      const bw = Math.max(0.5, Math.max(G.measure(name), G.measure(role)) + 0.12);
      return {
        shapes: [
          { kind: 'rect', x: x0 + G.px(bw / 2), y, w: bw, h: bh, fill: '#111111', opacity: 0.8, anim: 'wipe', start: 0, end: 4.5 },
          { kind: 'rect', x: x0 + G.px(0.007), y, w: 0.014, h: bh, fill: '#ffcc33', anim: 'fade', start: 0, end: 4.5 },
        ],
        texts: [
          { ...name, x: x0 + G.px(0.05), y: y - G.py(0.03), anim: 'charslide', exit: 'fade', start: 0.15, end: 4.5, main: true },
          { ...role, x: x0 + G.px(0.05), y: y + G.py(0.046), anim: 'fade', exit: 'fade', start: 0.45, end: 4.5 },
        ],
        sfx: [['swipe', 0, 0.5]],
      };
    },
  },
  {
    id: 'lower-news', cat: 'lower', label: '速報テロップ', dur: 5,
    fields: [['tag', '左の文字', '速報'], ['text', '見出し', '新しいお店がオープン']],
    build: (f, G) => {
      const y = G.P ? 0.76 : 0.86, bh = 0.11;
      const tag = G.fit(plain({ text: f.tag, size: 0.05, color: '#d7263d' }), G.FW * 0.3);
      const tw = Math.max(0.2, G.measure(tag) + 0.08);
      const text = G.fit(plain({ text: f.text, size: G.P ? 0.046 : 0.05, align: 'left', anchor: 'left' }), G.FW - tw - 0.08);
      return {
        shapes: [
          { kind: 'rect', x: 0.5, y, w: G.FW + 0.04, h: bh, fill: '#d7263d', anim: 'wipe', start: 0, end: 5 },
          { kind: 'rect', x: G.px(tw / 2), y, w: tw, h: bh, fill: '#ffffff', anim: 'fade', start: 0.1, end: 5 },
        ],
        texts: [
          { ...tag, x: G.px(tw / 2), y, anim: 'fade', exit: 'fade', start: 0.1, end: 5 },
          { ...text, x: G.px(tw + 0.04), y, anim: 'typewriter', exit: 'fade', start: 0.35, end: 5, main: true },
        ],
        sfx: [['chime', 0, 0.45]],
      };
    },
  },
  {
    id: 'lower-bubble', cat: 'lower', label: '吹き出し', dur: 3,
    fields: [['text', 'セリフ', 'おいしい!']],
    build: (f, G) => {
      const tx = G.fit(plain({ text: f.text, font: 'rounded', size: 0.07, color: '#111111' }), G.FW * 0.9 - 0.18);
      const w = Math.min(G.FW * 0.9, Math.max(0.42, G.measure(tx) + 0.18)), h = 0.26, y = 0.3;
      return {
        shapes: [{ kind: 'bubble', x: 0.5, y, w, h, fill: '#ffffff', stroke: '#111111', strokeWidth: 0.008, anim: 'pop', start: 0, end: 3 }],
        texts: [{ ...tx, x: 0.5, y: y - G.py(h * 0.11), anim: 'pop', exit: 'fade', start: 0.05, end: 3, main: true }],
        sfx: [['pop', 0, 0.6]],
      };
    },
  },
  {
    id: 'lower-point', cat: 'lower', label: 'ポイント', dur: 4,
    fields: [['num', '番号', '1'], ['text', '見出し', 'ここがポイント']],
    build: (f, G) => {
      const x0 = G.P ? 0.07 : 0.05, y = G.P ? 0.2 : 0.18, d = 0.13;
      const label = G.fit({ ...st('telop'), text: f.text, size: 0.062, align: 'left', anchor: 'left' }, G.FW * (1 - x0 * 2) - d - 0.035);
      const lw = G.measure(label);
      return {
        shapes: [
          { kind: 'circle', x: x0 + G.px(d / 2), y, w: d, h: d, fill: '#ff7a3d', anim: 'pop', start: 0, end: 4 },
          { kind: 'rect', x: x0 + G.px(d + 0.035 + lw / 2), y: y + G.py(0.052), w: lw + 0.02, h: 0.01, fill: '#ff7a3d', anim: 'wipe', start: 0.35, end: 4 },
        ],
        texts: [
          { ...G.fit(plain({ text: f.num, size: 0.08 }), d * 0.8), x: x0 + G.px(d / 2), y, anim: 'pop', exit: 'fade', start: 0.05, end: 4 },
          { ...label, x: x0 + G.px(d + 0.035), y, anim: 'charslide', exit: 'fade', start: 0.15, end: 4, main: true },
        ],
        sfx: [['pon', 0, 0.6]],
      };
    },
  },

  /* ---------- 区切り ---------- */
  {
    id: 'chapter-num', cat: 'chapter', label: 'チャプター', dur: 3,
    fields: [['num', '番号', '01'], ['title', '見出し', 'はじめに']],
    build: (f, G) => {
      const y = 0.44;
      const num = G.fit(plain({ text: f.num, size: 0.2, color: '#ff7a3d' }), G.FW * 0.86);
      const title = G.fit(plain({ text: f.title, size: 0.07 }), G.FW * 0.86);
      const below = G.half(num) - 0.008;
      return {
        shapes: [
          { kind: 'rect', x: 0.5, y: 0.5, w: G.FW + 0.04, h: G.FH + 0.04, fill: '#1d1d1f', anim: 'wipe', start: 0, end: 3 },
          { kind: 'rect', x: 0.5, y: y + G.py(below), w: 0.3, h: 0.008, fill: '#ff7a3d', anim: 'wipe', start: 0.3, end: 3 },
        ],
        texts: [
          { ...num, y, anim: 'charrise', exit: 'fade', start: 0.15, end: 3 },
          { ...title, y: y + G.py(below + 0.035 + G.half(title)), anim: 'charfade', exit: 'fade', start: 0.4, end: 3, main: true },
        ],
        sfx: [['whoosh', 0, 0.5]],
      };
    },
  },
  {
    id: 'chapter-slide', cat: 'chapter', label: '場面転換', dur: 1.6,
    fields: [['title', '文字', 'NEXT']],
    build: (f, G) => {
      const keys = [{ t: 0, x: -0.6 }, { t: 0.45, x: 0.5 }, { t: 1.15, x: 0.5 }, { t: 1.6, x: 1.6 }];
      return {
        shapes: [{ kind: 'rect', x: -0.6, y: 0.5, w: G.FW * 1.04, h: G.FH + 0.04, fill: '#ff7a3d', anim: 'none', loop: 'none', keys, ease: 'ease', start: 0, end: 1.6 }],
        texts: [{ ...G.fit(plain({ text: f.title, size: 0.12, color: '#1a0b03' }), G.FW * 0.86), y: 0.5, x: -0.6, anim: 'none', exit: 'none', keys, ease: 'ease', start: 0, end: 1.6, main: true }],
        sfx: [['swipe', 0, 0.55], ['swipe', 1.15, 0.45]],
      };
    },
  },

  /* ---------- 強調 ---------- */
  {
    id: 'emph-don', cat: 'emph', label: 'ドン!', dur: 1.6,
    fields: [['text', '文字', 'ドン!']],
    build: (f, G) => ({
      effects: [{ type: 'speedlines', start: 0, end: 1.6, intensity: 0.8 }, { type: 'shake', start: 0, end: 0.45, intensity: 0.5 }],
      texts: [{ ...G.fit({ ...st('yellow'), text: f.text, size: 0.17 }, G.FW * 0.86, 0.3), y: 0.4, anim: 'stamp', exit: 'fade', loop: 'shake', start: 0, end: 1.6, main: true }],
      sfx: [['dodon', 0, 0.6]],
    }),
  },
  {
    id: 'emph-shock', cat: 'emph', label: 'ガーン', dur: 2.2,
    fields: [['text', '文字', 'ガーン…']],
    build: (f, G) => ({
      effects: [{ type: 'mono', start: 0, end: 2.2, intensity: 0.85 }, { type: 'vignette', start: 0, end: 2.2, intensity: 0.8 }],
      texts: [{ ...G.fit(plain({ text: f.text, font: 'mincho', color: '#d6e4ff', stroke: '#0d1b3d', strokeWidth: 0.14, size: 0.13 }), G.FW * 0.86), y: 0.38, anim: 'drop', exit: 'fade', start: 0, end: 2.2, main: true }],
      sfx: [['gaan', 0, 0.6]],
    }),
  },
  {
    id: 'emph-idea', cat: 'emph', label: 'ひらめき', dur: 2.5,
    fields: [['text', '文字', 'なるほど!']],
    build: (f, G) => {
      const text = G.fit({ ...st('pop'), text: f.text, size: 0.1 }, G.FW * 0.86);
      return {
        effects: [{ type: 'sparkle', start: 0, end: 2.5, intensity: 0.5 }],
        texts: [
          plain({ text: '💡', size: 0.16, y: 0.3, shadow: true, anim: 'pop', exit: 'fade', loop: 'float', start: 0, end: 2.5 }),
          { ...text, y: 0.3 + G.py(0.11 + G.half(text)), anim: 'charpop', exit: 'fade', start: 0.15, end: 2.5, main: true },
        ],
        sfx: [['hirameki', 0, 0.6]],
      };
    },
  },

  /* ---------- エンドカード ---------- */
  {
    id: 'end-thanks', cat: 'end', label: 'ご視聴ありがとう', dur: 6,
    fields: [['title', '大きい文字', 'ご視聴ありがとうございました'], ['sub', 'お願い', 'チャンネル登録よろしくお願いします']],
    build: (f, G) => {
      const boxes = G.P
        ? [[0.5, 0.6, 0.8, 0.36], [0.5, 0.83, 0.8, 0.36]]
        : [[0.29, 0.69, 0.74, 0.42], [0.71, 0.69, 0.74, 0.42]];
      return {
        shapes: [
          { kind: 'rect', x: 0.5, y: 0.5, w: G.FW + 0.04, h: G.FH + 0.04, fill: '#000000', opacity: 0.6, anim: 'fade', start: 0, end: 6 },
          ...boxes.map(([x, y, w, h], i) => ({ kind: 'round', x, y, w, h, radius: 0.12, fill: '#ffffff', opacity: 0.16, stroke: '#ffffff', strokeWidth: 0.004, anim: 'pop', start: 0.9 + i * 0.15, end: 6 })),
        ],
        texts: [
          { ...G.fit({ ...st('title'), text: f.title, size: G.P ? 0.066 : 0.065 }, G.FW * 0.88), y: G.P ? 0.25 : 0.2, anim: 'charrise', exit: 'fade', start: 0, end: 6, main: true },
          { ...G.fit({ ...st('label'), text: f.sub, size: 0.042 }, G.FW * 0.84), y: G.P ? 0.36 : 0.33, anim: 'pop', loop: 'pulse', exit: 'fade', start: 0.7, end: 6 },
          ...boxes.map(([x, y], i) => plain({ text: 'おすすめの動画', size: 0.032, x, y, color: '#ffffffcc', anim: 'fade', exit: 'fade', start: 1.1 + i * 0.15, end: 6 })),
        ],
        sfx: [['kiran', 0, 0.45]],
      };
    },
  },
  {
    id: 'end-follow', cat: 'end', label: 'フォローしてね', dur: 4,
    fields: [['text', '文字', 'フォローしてね!']],
    build: (f, G) => ({
      shapes: [{ kind: 'arrow', x: 0.5, y: G.P ? 0.6 : 0.66, w: 0.28, h: 0.15, rotation: 90, fill: '#ff4f8b', stroke: '#ffffff', strokeWidth: 0.008, anim: 'pop', loop: 'float', start: 0.4, end: 4 }],
      texts: [{ ...G.fit({ ...st('pop'), text: f.text, size: G.P ? 0.1 : 0.09 }, G.FW * 0.86), y: G.P ? 0.44 : 0.4, anim: 'charpop', loop: 'wave', exit: 'fade', start: 0, end: 4, main: true }],
      effects: [{ type: 'hearts', start: 0.3, end: 4, intensity: 0.6 }],
      sfx: [['pirorin', 0, 0.5]],
    }),
  },
];

/** 画面の大きさから G を作る */
export function geometry(W, H) {
  const base = Math.min(W, H);
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  return {
    W, H, P: H > W, FW: W / base, FH: H / base,
    px: (v) => (v * base) / W,
    py: (v) => (v * base) / H,
    measure: (tx) => natural(tx),
    lines: (tx) => textLayout(ctx, W, H, { ...newText(0), ...tx, x: 0.5, scale: 1 }).lines.length,
    /** 文字のかたまりの高さの半分（短い辺 = 1）。上下に並べる文字の間をあけるのに使う */
    half: (tx) => (tx.size || 0.075) * 0.64 * textLayout(ctx, W, H, { ...newText(0), ...tx, x: 0.5, scale: 1 }).lines.length,
    fit: (tx, maxW, min = 0.45) => {
      let w = natural(tx);
      if (w <= maxW || !(maxW > 0)) return tx;
      // 縮めても 1 行に入らないときは、真ん中あたりで 2 行に分ける（最後の 1 文字だけが次の行に落ちないように）
      if (maxW / w < min && !String(tx.text).includes('\n')) {
        const text = balance(String(tx.text));
        if (text !== tx.text) { tx = { ...tx, text }; w = natural(tx); if (w <= maxW) return tx; }
      }
      return { ...tx, size: (tx.size || 0.075) * Math.max(min, (maxW / w) * 0.99) };
    },
  };
  /** 1 行に並べたときの幅（短い辺 = 1）。改行はそのまま、自動の折り返しはしない */
  function natural(tx) {
    return textLayout(ctx, base * 1000, base, { ...newText(0), ...tx, x: 0.5, scale: 1 }).bw / base;
  }
}

/** 文を 2 行に分ける位置を選ぶ（真ん中に近く、読点・空白・カッコの前後を優先） */
function balance(text) {
  const g = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text)].map((x) => x.segment) : Array.from(text);
  const n = g.length;
  if (n < 6) return text;
  const after = /[、。，．,.!！?？）)」』】〜ー・ 　]/, before = /[（(「『【 　]/;
  let best = -1, score = Infinity;
  for (let i = Math.ceil(n * 0.3); i <= Math.floor(n * 0.7); i++) {
    const good = after.test(g[i - 1]) || before.test(g[i]);
    const sc = Math.abs(i - n / 2) - (good ? n * 0.18 : 0);
    if (sc < score) { score = sc; best = i; }
  }
  return best > 0 ? `${g.slice(0, best).join('').trimEnd()}\n${g.slice(best).join('').trimStart()}` : text;
}

/** 画面からはみ出す文字を縮める（x と anchor から、使える幅を出す）。動く文字（keys）はそのまま */
function fitScreen(tx, G) {
  if (tx.keys?.length) return tx;
  const x = tx.x ?? 0.5, m = 0.03;
  const room = tx.anchor === 'left' ? (1 - x) * G.FW - m : tx.anchor === 'right' ? x * G.FW - m : 2 * Math.min(x, 1 - x) * G.FW - m * 2;
  return room > 0.05 ? G.fit(tx, room) : tx;
}

/** 要素を作る（時刻は T 秒から）。group を付けて返す */
export function buildTemplate(tpl, fields, W, H, T = 0) {
  const f = Object.fromEntries(tpl.fields.map(([k, , def]) => [k, fields?.[k] ?? def]));
  const G = geometry(W, H);
  const r = tpl.build(f, G);
  const group = uid('g');
  const at = (x) => ({ ...x, start: T + x.start, end: T + x.end, group });
  let mainId = null;
  const texts = (r.texts || []).map((x) => {
    const { main, ...rest } = x;
    const tx = fitScreen({ ...newText(0), anim: 'none', ...at(rest) }, G);
    if (main || !mainId) mainId = main ? tx.id : mainId || tx.id;
    return tx;
  });
  const shapes = (r.shapes || []).map((x) => ({ ...newShape(0, x.kind), shadow: false, ...at(x) }));
  const effects = (r.effects || []).map((x) => ({ ...newEffect(0, x.type), ...at(x) }));
  const sfx = (r.sfx || []).filter(([k]) => SFX_PRESETS[k]).map(([preset, t, volume]) => ({ preset, t: T + t, volume }));
  return { group, texts, shapes, effects, sfx, dur: tpl.dur, mainId };
}

/** テンプレートの見本を描く（背景 bg の上に、t 秒の姿。エフェクトは背景にもかかる） */
export function drawTemplatePreview(ctx, w, h, built, t, bg) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (bg) ctx.drawImage(bg, 0, 0, w, h);
  else { const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#4a5a7a'); g.addColorStop(1, '#2b2f3d'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  ctx.restore();
  // 背景色を透明にすると、いま描いた背景の上に重なる
  const project = { width: w, height: h, background: 'rgba(0,0,0,0)', clips: [], texts: built.texts, shapes: built.shapes, effects: built.effects, overlays: [], motions: [], gens: [], audios: [], media: {} };
  drawFrame(ctx, project, [], t, () => null, { preview: true });
}

export const templateFonts = () => loadFonts({ texts: TEMPLATES.flatMap((tp) => tp.fields.map(([, , d]) => ({ font: 'gothic', text: d }))).concat(Object.values(TEXT_STYLES).map((s) => ({ font: s.font, text: 'あ' }))) });

/* ================= 画面 ================= */

export function installTemplates(App, { h, toast }) {
  const P = App.prototype;

  /** 見本の背景：今のプレビュー（なければ null） */
  const backdrop = (app) => {
    const src = app.player?.canvas;
    if (!src || !src.width) return null;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0);
    return c;
  };

  P.templateDialog = function () {
    const p = this.project;
    const bg = backdrop(this);
    const tw = p.width >= p.height ? 160 : 96, th = Math.round((tw * p.height) / p.width);
    this.openSheet('テンプレート', (body) => {
      const cards = [];
      for (const [cat, label] of TEMPLATE_CATS) {
        const grid = h('div', { class: p.width >= p.height ? 'tpl-grid' : 'tpl-grid narrow' });
        for (const tpl of TEMPLATES.filter((x) => x.cat === cat)) {
          const cv = h('canvas', { width: String(tw * 2), height: String(th * 2) });
          const b = h('button', { type: 'button', class: 'tpl-card' }, cv, h('span', {}, tpl.label));
          b.addEventListener('click', () => this.templateEditor(tpl, bg));
          grid.append(b);
          cards.push([cv, tpl]);
        }
        body.append(h('div', { class: 'sec' }, h('div', { class: 'lbl' }, h('span', {}, label)), grid));
      }
      body.append(h('p', { class: 'note' }, '再生ヘッドの位置に、文字・図形・エフェクト・効果音をまとめて入れます。入れたものは一緒に動きます（「グループ解除」でばらばらにできます）。'));
      const paint = () => {
        for (const [cv, tpl] of cards) {
          const built = buildTemplate(tpl, null, tw * 2, th * 2, 0);
          drawTemplatePreview(cv.getContext('2d'), cv.width, cv.height, built, tpl.id === 'chapter-slide' ? 0.8 : tpl.id === 'open-count' ? 0.5 : tpl.dur * 0.6, bg);
        }
      };
      paint();
      templateFonts().then(() => { if (body.isConnected && cards[0][0].isConnected) paint(); }).catch(() => {});
    }, { tall: true });
  };

  P.templateEditor = function (tpl, bg) {
    const p = this.project;
    const fields = Object.fromEntries(tpl.fields.map(([k, , d]) => [k, d]));
    let sfx = true;
    this.openSheet(tpl.label, (body) => {
      const pw = p.width >= p.height ? 320 : 180, ph = Math.round((pw * p.height) / p.width);
      const cv = h('canvas', { width: String(pw * 2), height: String(ph * 2), class: 'tpl-live' });
      let built = buildTemplate(tpl, fields, cv.width, cv.height, 0);
      const t0 = performance.now();
      const loop = () => {
        if (!cv.isConnected) return;
        const t = (((performance.now() - t0) / 1000) % (tpl.dur + 0.6));
        drawTemplatePreview(cv.getContext('2d'), cv.width, cv.height, built, Math.min(t, tpl.dur - 0.01), bg);
        requestAnimationFrame(loop);
      };
      const inputs = tpl.fields.map(([k, label]) => {
        const inp = h('input', { type: 'text', value: fields[k], 'aria-label': label });
        inp.addEventListener('input', () => { fields[k] = inp.value; built = buildTemplate(tpl, fields, cv.width, cv.height, 0); });
        return h('div', { class: 'sec' }, h('div', { class: 'lbl' }, h('span', {}, label)), inp);
      });
      const go = h('button', { class: 'btn primary wide', type: 'button' }, '再生ヘッドの位置に入れる');
      go.addEventListener('click', async () => {
        go.disabled = true;
        await this.insertTemplate(tpl, fields, { sfx });
      });
      body.append(
        h('div', { class: 'tpl-stage' }, cv),
        ...inputs,
        this.toggle('効果音も入れる', sfx, (v) => { sfx = v; }),
        h('div', { class: 'sec' }, go),
        h('div', { class: 'sec' }, h('button', { class: 'btn wide', type: 'button', onclick: () => { this.closeSheet(); this.templateDialog(); } }, '← ほかのテンプレート')),
      );
      requestAnimationFrame(loop);
      templateFonts().then(() => { built = buildTemplate(tpl, fields, cv.width, cv.height, 0); }).catch(() => {});
    }, { tall: true });
  };

  /** テンプレートを再生ヘッドの位置に入れる（元に戻すは 1 回で全部消える） */
  P.insertTemplate = async function (tpl, fields, { sfx = true, at } = {}) {
    const p = this.project;
    await templateFonts().catch(() => {});
    const T = at ?? Math.max(0, Math.min(this.player.t, this.player.duration > 0.5 ? this.player.duration - 0.3 : 0));
    const built = buildTemplate(tpl, fields, p.width, p.height, T);
    if (sfx && built.sfx.length) toast('効果音を作っています…', 15000);
    this.beginEdit();
    try {
      p.texts.push(...built.texts);
      p.shapes.push(...built.shapes);
      p.effects.push(...built.effects);
      if (sfx) {
        for (const s of built.sfx) {
          try {
            const a = await this.addGenerated({ sfx: { preset: s.preset, seed: 1 } }, `効果音_${SFX_PRESETS[s.preset].label}.wav`, s.t, { volume: s.volume });
            a.group = built.group;
          } catch (err) { console.warn('効果音を作れませんでした', err); }
        }
      }
    } finally {
      this.endEdit();
    }
    this.closeSheet();
    if (built.mainId) this.select({ type: 'text', id: built.mainId });
    toast('入れました。文字はタップして「編集」で直せます', 3500);
    this.player.playRange(T, T + built.dur);
    return built;
  };
}
