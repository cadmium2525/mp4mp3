/*
 * つなぐ：話す動画の自動化（無音カット・台本から字幕・音量そろえ）。
 * App のメソッドとして取り付ける（installTalk）。どれも端末の中だけで動く。
 */
import { layoutClips, newText, TEXT_STYLES, uid } from './engine/project.js';
import { analyzeSpeech, CUT_LEVELS, voiceTimeline, speechLevel } from './engine/voice.js';
import { splitScript, alignCaptions } from './engine/captions.js';

/** 字幕の見た目 */
export const CAPTION_LOOKS = {
  simple: { label: 'シンプル', style: 'subtitle', opts: { anim: 'none', exit: 'none' } },
  telop: { label: 'テロップ', style: 'telop', opts: { anim: 'none', exit: 'none' }, size: 0.062 },
  pop: { label: 'ポップ', style: 'pop', opts: { anim: 'charpop', exit: 'none', charDelay: 0.025, charDur: 0.25 }, size: 0.062 },
  karaoke: { label: 'カラオケ', style: 'telop', opts: { anim: 'none', exit: 'none' }, size: 0.062, karaoke: true },
};

export function installTalk(App, { h, toast }) {
  const P = App.prototype;

  /** プレビュー用の音（解析に使う）を用意して、取り出す関数を返す */
  P.voiceBuffers = async function (ids) {
    await Promise.all([...new Set(ids)].map((id) => this.lib.previewAudio(id).catch(() => null)));
    return (id) => this.lib.get(id)?.previewBuf || null;
  };

  /** 音のあるクリップか */
  P.clipHasVoice = function (c) {
    const m = this.project.media[c.media];
    return m && m.kind === 'video' && m.hasAudio !== false && c.volume > 0;
  };

  /* ---------- 無音カット ---------- */

  /**
   * 無音カットの計画を立てる（まだ変えない）
   * @returns {{ plans: { clip, pieces: number[][] }[], before: number, after: number, cuts: number, unclear: number }}
   */
  P.planSilenceCut = function (clipIds, level, getBuf) {
    const opt = CUT_LEVELS[level] || CUT_LEVELS.normal;
    const plans = [];
    let before = 0, after = 0, cuts = 0, unclear = 0;
    for (const id of clipIds) {
      const c = this.findItem('clip', id);
      if (!c || !this.clipHasVoice(c)) continue;
      const buf = getBuf(c.media);
      if (!buf) continue;
      const sp = c.speed || 1;
      const { ranges } = analyzeSpeech(buf, { ...opt, from: c.in, to: c.out });
      before += (c.out - c.in) / sp;
      if (!ranges || !ranges.length) { unclear++; after += (c.out - c.in) / sp; continue; }
      const kept = ranges.reduce((s, [a, b]) => s + (b - a), 0);
      if (kept > (c.out - c.in) - 0.15) { after += (c.out - c.in) / sp; continue; }
      plans.push({ clip: c, pieces: ranges });
      after += kept / sp;
      cuts += ranges.length - 1 + (ranges[0][0] > c.in + 0.01 ? 1 : 0) + (ranges[ranges.length - 1][1] < c.out - 0.01 ? 1 : 0);
    }
    return { plans, before, after, cuts, unclear };
  };

  /** 計画どおりにカットして、文字・図形・効果などの時刻も詰める */
  P.applySilenceCut = function (plan) {
    if (!plan.plans.length) return 0;
    const p = this.project;
    const oldLayout = layoutClips(p);
    const pieceOf = new Map(); // 新しいクリップ id → { oldL, a }
    const next = [];
    for (const c of p.clips) {
      const pl = plan.plans.find((x) => x.clip === c);
      if (!pl) { next.push(c); continue; }
      const L = oldLayout.find((x) => x.clip === c);
      pl.pieces.forEach(([a, b], i) => {
        const n = JSON.parse(JSON.stringify(c));
        n.id = i === 0 ? c.id : uid('c');
        n.in = a;
        n.out = b;
        if (i > 0) n.transition = { type: 'none', duration: c.transition?.duration ?? 0.5 };
        pieceOf.set(n.id, { L, a });
        next.push(n);
      });
    }
    p.clips = next;
    const newLayout = layoutClips(p);
    // 古い時刻 → 新しい時刻 の対応（残した区間ごと）
    const segs = [];
    for (const NL of newLayout) {
      const pc = pieceOf.get(NL.clip.id);
      const sp = NL.clip.speed || 1;
      if (pc) segs.push({ o0: pc.L.start + (pc.a - pc.L.clip.in) / sp, len: NL.dur, n0: NL.start });
      else {
        const OL = oldLayout.find((x) => x.clip.id === NL.clip.id);
        if (OL) segs.push({ o0: OL.start, len: OL.dur, n0: NL.start });
      }
    }
    segs.sort((x, y) => x.o0 - y.o0);
    const map = (t) => {
      if (!segs.length || t <= segs[0].o0) return t;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (t < s.o0 + s.len) return s.n0 + Math.max(0, t - s.o0);
        const nx = segs[i + 1];
        if (nx && t < nx.o0) return nx.n0; // 切り取った所 → 次の始まりへ
      }
      const l = segs[segs.length - 1];
      return l.n0 + (t - l.o0);
    };
    const r3 = (v) => Math.round(v * 1000) / 1000;
    const span = (it) => {
      const d = it.end - it.start;
      it.start = r3(map(it.start));
      it.end = r3(Math.max(it.start + Math.min(d, 0.5), map(it.end)));
    };
    for (const k of ['texts', 'shapes', 'gens', 'effects', 'motions']) for (const it of p[k] || []) span(it);
    for (const o of p.overlays || []) o.start = r3(map(o.start));
    for (const a of p.audios || []) a.start = r3(map(a.start));
    return plan.cuts;
  };

  P.silenceCutDialog = async function (clipId) {
    const ids = this.project.clips.filter((c) => this.clipHasVoice(c)).map((c) => c.id);
    if (!ids.length) return toast('音声のある動画クリップがありません');
    let scope = clipId && ids.includes(clipId) ? 'one' : 'all';
    let level = 'normal';
    toast('声を調べています…', 1500);
    const getBuf = await this.voiceBuffers(this.project.clips.map((c) => c.media));
    const targets = () => (scope === 'one' ? [clipId] : ids);
    this.openSheet('無音カット', (body) => {
      const info = h('p', { class: 'note big' }, '');
      const go = h('button', { class: 'btn primary wide', type: 'button' }, 'カットする');
      const update = () => {
        const pl = this.planSilenceCut(targets(), level, getBuf);
        const saved = pl.before - pl.after;
        if (!pl.plans.length) {
          info.textContent = pl.unclear ? '声と無音の差がはっきりしないため、カットする所が見つかりませんでした（BGM や雑音が大きい動画では使えないことがあります）' : '話していない所は見つかりませんでした';
          go.disabled = true;
        } else {
          info.textContent = `${pl.before.toFixed(1)} 秒 → ${pl.after.toFixed(1)} 秒（${saved.toFixed(1)} 秒短く・${pl.cuts} か所をカット）`;
          go.disabled = false;
        }
        return pl;
      };
      go.onclick = () => {
        const pl = update();
        if (!pl.plans.length) return;
        let n = 0;
        this.change(() => { n = this.applySilenceCut(pl); });
        this.closeSheet();
        this.select(null);
        toast(`${n} か所をカットしました（文字や効果の位置も詰めました。戻すときは「元に戻す」）`, 4500);
      };
      body.append(
        h('p', { class: 'note' }, '話していない「間」を見つけて自動でカットします（ジャンプカット）。テンポのよい話す動画になります。'),
        clipId && ids.includes(clipId) ? this.seg('カットするクリップ', [['one', 'このクリップ'], ['all', 'すべてのクリップ']], scope, (v) => { scope = v; update(); }) : null,
        this.seg('カットの強さ', Object.entries(CUT_LEVELS).map(([k, d]) => [k, d.label]), level, (v) => { level = v; update(); }),
        info,
        h('div', { class: 'sec' }, go),
        h('p', { class: 'note' }, '「ゆるめ」は長い間だけ、「しっかり」は短い間も詰めます。言葉の前後には少し余白を残します。'),
      );
      update();
    });
  };

  /* ---------- 台本から字幕 ---------- */

  P.captionDialog = function () {
    let look = 'simple', pos = 'bottom';
    const old = this.project.texts.filter((t) => t.cap).length;
    this.openSheet('字幕（台本から）', (body) => {
      const ta = h('textarea', { rows: '8', placeholder: '話している内容を貼り付けてください。\n例）\nこんにちは！今日は新しいカフェに来ました。\nさっそく入ってみましょう。' });
      ta.value = this.lastScript || '';
      const go = h('button', { class: 'btn primary wide', type: 'button' }, '字幕を作る');
      go.onclick = async () => {
        const script = ta.value.trim();
        if (!script) return toast('台本を入れてください');
        this.lastScript = ta.value;
        go.disabled = true;
        go.textContent = '声の切れ目を調べています…';
        try {
          const n = await this.makeCaptions(script, { look, pos });
          this.closeSheet();
          toast(`${n} 枚の字幕を作りました。ずれた所は文字のブロックをドラッグして直せます`, 5000);
        } catch (err) {
          toast('作れませんでした：' + err.message, 5000);
          go.disabled = false;
          go.textContent = '字幕を作る';
        }
      };
      body.append(
        h('div', { class: 'sec' }, ta),
        this.seg('見た目', Object.entries(CAPTION_LOOKS).map(([k, d]) => [k, d.label]), look, (v) => { look = v; }),
        this.seg('位置', [['bottom', '下'], ['center', '中央'], ['top', '上']], pos, (v) => { pos = v; }),
        old ? h('p', { class: 'note' }, `前に作った字幕 ${old} 枚は、新しいものに置き換えます。`) : null,
        h('div', { class: 'sec' }, go),
        h('p', { class: 'note' }, '台本を字幕の長さに区切り、声の切れ目に合わせて自動で並べます（音声は端末の外に送りません）。改行したところは必ず区切ります。'),
      );
    }, { tall: true });
  };

  P.makeCaptions = async function (script, { look = 'simple', pos = 'bottom' } = {}) {
    const p = this.project;
    const getBuf = await this.voiceBuffers([...p.clips.map((c) => c.media), ...(p.overlays || []).map((o) => o.media)]);
    const layout = layoutClips(p);
    const total = this.player.duration || layout.reduce((d, L) => Math.max(d, L.end), 0);
    const voice = voiceTimeline(p, layout, getBuf, { minSilence: 0.18, padBefore: 0.02, padAfter: 0.05, k: 0.35 });
    const L = CAPTION_LOOKS[look] || CAPTION_LOOKS.simple;
    const st = { ...TEXT_STYLES[L.style] };
    delete st.label;
    const size = L.size || st.size;
    const W = p.width, H = p.height;
    // 1 行に入る文字数（横長は読みやすさのため 24 文字まで）
    const maxChars = Math.max(8, Math.min(W > H ? 24 : 16, Math.floor((0.88 * W) / (size * Math.min(W, H)))));
    const chunks = splitScript(script, maxChars);
    if (!chunks.length) throw new Error('台本が空です');
    const timed = alignCaptions(chunks, voice, total);
    const y = pos === 'top' ? 0.16 : pos === 'center' ? 0.5 : W > H ? 0.86 : 0.76;
    this.change(() => {
      p.texts = p.texts.filter((t) => !t.cap);
      for (const c of timed) {
        const tx = newText(c.start, { ...st, ...L.opts, size, style: L.style, text: c.text, end: c.end, y, cap: true });
        if (L.karaoke) tx.karaoke = { color: '#ffe14d', dur: Math.max(0.3, (c.end - c.start) * 0.92) };
        p.texts.push(tx);
      }
    });
    return timed.length;
  };

  /* ---------- 音量そろえ ---------- */

  /** 話している所の大きさがそろうように、クリップの音量を決める（目安 -20dB） */
  P.normalizeVoices = async function () {
    const p = this.project;
    const list = p.clips.filter((c) => this.clipHasVoice(c));
    if (!list.length) return toast('音声のある動画クリップがありません');
    const getBuf = await this.voiceBuffers(list.map((c) => c.media));
    let n = 0;
    this.change(() => {
      for (const c of list) {
        const buf = getBuf(c.media);
        if (!buf) continue;
        const lv = speechLevel(buf, c.in, c.out);
        if (!(lv > -80)) continue;
        const g = Math.pow(10, (-20 - lv) / 20);
        c.volume = Math.round(Math.max(0.25, Math.min(2, g)) * 100) / 100;
        n++;
      }
    });
    toast(n ? `${n} 個のクリップの声の大きさをそろえました` : '声の大きさを調べられませんでした');
  };

}
