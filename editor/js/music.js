/*
 * つなぐ：音楽に合わせる編集（ビート検出・ビートの印・ビートに合わせた切れ目・分割・効果）。
 * App のメソッドとして取り付ける（installMusic）。どれも端末の中だけで動く。
 */
import { layoutClips, newEffect, uid } from './engine/project.js';
import { detectBeats, songBeats, beatTimeline, halveBeats, doubleBeats } from './engine/beats.js';

const EVERY = [[1, '毎拍'], [2, '2拍'], [4, '1小節'], [8, '2小節']];
const BEAT_FX = [['zoompulse', 'ズーム'], ['flash', 'フラッシュ'], ['shake', '手ぶれ'], ['glitch', 'グリッチ'], ['rgbsplit', 'RGBずれ'], ['chroma', '色収差'], ['zoomblur', 'ズームブラー']];

export function installMusic(App, { h, toast }) {
  const P = App.prototype;
  const memo = new Map(); // 素材 id → 見つけた拍（元に戻すで消えても、すぐ戻せるように）
  const running = new Map();

  /** BGM として扱う音（効果音ではなく、ある程度長いもの） */
  const isMusic = (p, a) => !a.sfx && (a.loop || a.out - a.in >= 6) && p.media[a.media]?.kind !== 'image';

  /** 素材の拍を用意する（かなでるの曲は曲データから、そのほかは解析） */
  P.ensureBeats = function (mediaId) {
    const p = this.project;
    const m = p.media[mediaId];
    if (!m) return Promise.resolve(null);
    if (m.beats) return Promise.resolve(m.beats);
    if (memo.has(mediaId)) { m.beats = memo.get(mediaId); return Promise.resolve(m.beats); }
    if (running.has(mediaId)) return running.get(mediaId);
    const job = (async () => {
      let b = null;
      if (m.gen?.song) b = songBeats(m.gen.song, m.duration || 0);
      else {
        const buf = await this.lib.previewAudio(mediaId).catch(() => null);
        if (buf) b = await detectBeats(buf).catch(() => null);
      }
      running.delete(mediaId);
      if (!b) return null;
      memo.set(mediaId, b);
      const cur = this.project.media[mediaId];
      if (cur && !cur.beats) {
        cur.beats = b;
        this.scheduleSave?.();
        this.timeline?.render();
      }
      return b;
    })();
    running.set(mediaId, job);
    return job;
  };

  /** BGM の拍がまだなければ、裏で調べる */
  P.autoBeats = function () {
    const p = this.project;
    if (!p) return;
    for (const a of p.audios) if (isMusic(p, a) && !p.media[a.media]?.beats) this.ensureBeats(a.media);
  };

  /** タイムラインに出すビートの印（動画全体の時刻） */
  P.beatMarks = function () {
    const p = this.project;
    return p ? beatTimeline(p, this.player.duration) : [];
  };

  /** 切れ目に使う拍の時刻（every 拍ごと。2 拍以上は小節の頭から数える） */
  P.beatGridTimes = function (every = 1) {
    const marks = this.beatMarks();
    if (every <= 1) return marks.map((b) => b.t);
    const i0 = Math.max(0, marks.findIndex((b) => b.down));
    return marks.filter((_, i) => i >= i0 && (i - i0) % every === 0).map((b) => b.t);
  };

  /** 全クリップの切れ目を拍に合わせる（各クリップの長さを、いちばん近い拍まで伸ばす・縮める） */
  P.alignCutsToBeats = function (every = 1) {
    const p = this.project;
    const grid = this.beatGridTimes(every);
    if (grid.length < 2) return 0;
    let n = 0;
    for (let i = 0; i < p.clips.length; i++) {
      const L = layoutClips(p)[i];
      const c = L.clip;
      const sp = c.speed || 1;
      const media = p.media[c.media];
      const isImg = media?.kind === 'image';
      const maxEnd = isImg ? Infinity : L.start + (media.duration - c.in) / sp;
      let best = null;
      for (const g of grid) {
        if (g < L.start + 0.3 || g > maxEnd + 1e-6) continue;
        if (best == null || Math.abs(g - L.end) < Math.abs(best - L.end)) best = g;
      }
      if (best == null || Math.abs(best - L.end) < 0.005) continue;
      c.out = Math.round((c.in + (best - L.start) * sp) * 1000) / 1000;
      n++;
    }
    return n;
  };

  /** クリップを拍ごとに分割する */
  P.splitClipByBeats = function (clipId, every = 1) {
    const p = this.project;
    const L = layoutClips(p).find((x) => x.clip.id === clipId);
    if (!L) return 0;
    const c = L.clip;
    const sp = c.speed || 1;
    const cuts = this.beatGridTimes(every).filter((g) => g > L.start + 0.2 && g < L.end - 0.2);
    if (!cuts.length) return 0;
    const bounds = [L.start, ...cuts, L.end];
    const pieces = [];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const n = JSON.parse(JSON.stringify(c));
      n.id = i === 0 ? c.id : uid('c');
      n.in = Math.round((c.in + (bounds[i] - L.start) * sp) * 1000) / 1000;
      n.out = Math.round((c.in + (bounds[i + 1] - L.start) * sp) * 1000) / 1000;
      if (i > 0) n.transition = { type: 'none', duration: c.transition?.duration ?? 0.5 };
      pieces.push(n);
    }
    p.clips.splice(p.clips.indexOf(c), 1, ...pieces);
    return pieces.length - 1;
  };

  /** 音楽の区間に、拍に合わせて脈打つ効果を付ける */
  P.addBeatEffect = function (audio, type, every = 1) {
    const p = this.project;
    const b = p.media[audio.media]?.beats;
    if (!b) return null;
    const total = this.player.duration;
    const end = audio.loop ? total : Math.min(total, audio.start + (audio.out - audio.in));
    const marks = beatTimeline({ ...p, audios: [audio] }, total);
    if (marks.length < 2) return null;
    const down = marks.find((x) => x.down) || marks[0];
    const e = newEffect(Math.max(0, audio.start), type, { end: Math.max(audio.start + 0.5, end) });
    e.beat = { bpm: b.bpm, phase: down.t, every };
    if (type === 'flash') e.intensity = 0.45;
    p.effects.push(e);
    return e;
  };

  /* ---------- 画面 ---------- */

  P.beatDialog = function (audioId) {
    const a = this.findItem('audio', audioId);
    if (!a) return;
    const p = this.project;
    const m = p.media[a.media];
    const reopen = () => { if (this.findItem('audio', audioId)) { this.closeSheet(); this.beatDialog(audioId); } };
    if (!m?.beats) {
      this.openSheet('ビート', (body) => body.append(h('p', { class: 'note big' }, 'ビート（拍）を調べています…')));
      this.ensureBeats(a.media).then((b) => { if (!b) { this.closeSheet(); toast('ビートが見つかりませんでした（リズムのはっきりしない曲では見つからないことがあります）', 5000); } else reopen(); });
      return;
    }
    const b = m.beats;
    let every = 2, fx = 'zoompulse', fxEvery = 1;
    this.openSheet('ビート', (body) => {
      body.append(
        h('p', { class: 'note big' }, `テンポ ${b.bpm} BPM・拍 ${b.times.length} 個（${b.exact ? 'かなでるの曲データ' : '自動で検出'}）`),
        h('div', { class: 'sec' }, h('div', { class: 'row-btns' },
          h('button', { class: 'btn', type: 'button', onclick: () => { this.change(() => { m.beats = halveBeats(b); memo.set(a.media, m.beats); }); reopen(); } }, 'テンポを半分に'),
          h('button', { class: 'btn', type: 'button', onclick: () => { this.change(() => { m.beats = doubleBeats(b); memo.set(a.media, m.beats); }); reopen(); } }, 'テンポを倍に'))),
        h('p', { class: 'note' }, 'タイムラインの上の目盛りに、拍（小さい印）と小節の頭（大きい印）が出ます。ブロックの端をドラッグすると拍に吸い付きます。'),
        this.seg('切れ目の間隔', EVERY, every, (v) => { every = v; }),
        h('div', { class: 'sec' }, h('button', {
          class: 'btn primary wide', type: 'button', onclick: () => {
            let n = 0;
            this.change(() => { n = this.alignCutsToBeats(every); });
            this.closeSheet();
            toast(n ? `${n} 本のクリップの長さを、拍に合わせました` : '合わせられるクリップがありませんでした', 4000);
          },
        }, '全部のクリップの切れ目を拍に合わせる')),
        h('p', { class: 'note' }, '写真のスライドショーや、ショート動画のテンポよい切り替えに。動画は素材の長さを超えない範囲で合わせます。'),
        this.seg('拍に合わせた効果', BEAT_FX, fx, (v) => { fx = v; }),
        this.seg('効果の間隔', EVERY.slice(0, 3), fxEvery, (v) => { fxEvery = v; }),
        h('div', { class: 'sec' }, h('button', {
          class: 'btn wide', type: 'button', onclick: () => {
            let e = null;
            this.change(() => { e = this.addBeatEffect(a, fx, fxEvery); });
            this.closeSheet();
            if (e) { this.select({ type: 'effect', id: e.id }); this.player.playRange(e.start, Math.min(e.end, e.start + 4)); toast('拍に合わせた効果を付けました（効果のブロックで強さを変えられます）', 4000); }
          },
        }, 'この曲の間、拍に合わせて効果を付ける')),
      );
    });
  };

  /** クリップを選んでいるときのビートの画面 */
  P.beatClipDialog = function (clipId) {
    const p = this.project;
    const music = p.audios.filter((a) => isMusic(p, a));
    if (!music.length) return toast('先に「音楽・音」で BGM を入れてください');
    if (!music.some((a) => p.media[a.media]?.beats)) {
      toast('ビートを調べています…', 2500);
      Promise.all(music.map((a) => this.ensureBeats(a.media))).then(() => { if (this.beatMarks().length) this.beatClipDialog(clipId); else toast('ビートが見つかりませんでした', 4000); });
      return;
    }
    let every = 1;
    this.openSheet('ビートに合わせる', (body) => {
      body.append(
        this.seg('間隔', EVERY, every, (v) => { every = v; }),
        h('div', { class: 'sec' }, h('button', {
          class: 'btn primary wide', type: 'button', onclick: () => {
            let n = 0;
            this.change(() => { n = this.splitClipByBeats(clipId, every); });
            this.closeSheet();
            this.select(null);
            toast(n ? `拍に合わせて ${n} か所で分割しました（あとから並べ替えたり、間を消したりできます）` : 'このクリップの中に拍がありません', 4000);
          },
        }, 'このクリップを拍ごとに分割')),
        h('div', { class: 'sec' }, h('button', {
          class: 'btn wide', type: 'button', onclick: () => {
            let n = 0;
            this.change(() => { n = this.alignCutsToBeats(every); });
            this.closeSheet();
            toast(n ? `${n} 本のクリップの長さを、拍に合わせました` : '合わせられるクリップがありませんでした', 4000);
          },
        }, '全部のクリップの切れ目を拍に合わせる')),
        h('p', { class: 'note' }, '分割したあと、いらない所を消したり「前へ」「後ろへ」で並べ替えると、音楽に合わせたテンポのよい編集になります。'),
      );
    });
  };
}
