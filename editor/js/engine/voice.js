/*
 * つなぐ：話し声の解析。
 * 無音カット（ジャンプカット）・台本から字幕のタイミング合わせ・BGM の自動ダッキング・声を聞きやすく・音量そろえに使う。
 * すべて端末の中で計算する（外部サービスなし）。
 *
 * 声の有無は「その素材の中で、静かな所（下位 10%）と大きな所（上位 5%）の差」から自動で決めるので、
 * 録音の音量やマイクが違っても同じ設定で使える。
 */

const HOP = 0.02; // 20ms ごとに大きさを測る
const cache = new WeakMap();

/** 20ms ごとの音の大きさ（dB）。低いうなり（エアコン・風）を除くため 120Hz 以下を落としてから測る。同じ AudioBuffer は 1 回だけ計算 */
export function levels(buf) {
  let L = cache.get(buf);
  if (L) return L;
  const sr = buf.sampleRate;
  const hop = Math.max(1, Math.round(sr * HOP));
  const n = Math.ceil(buf.length / hop);
  const db = new Float32Array(n);
  const sum = new Float64Array(n);
  const rc = 1 / (2 * Math.PI * 120), dt = 1 / sr, a = rc / (rc + dt);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    let px = 0, py = 0;
    for (let i = 0; i < d.length; i++) {
      const y = a * (py + d[i] - px);
      px = d[i]; py = y;
      sum[(i / hop) | 0] += y * y;
    }
  }
  const ch = buf.numberOfChannels;
  for (let i = 0; i < n; i++) {
    const cnt = Math.min(hop, buf.length - i * hop) * ch;
    db[i] = 10 * Math.log10(sum[i] / Math.max(1, cnt) + 1e-12);
  }
  L = { db, hop: HOP, duration: buf.duration };
  cache.set(buf, L);
  return L;
}

function percentile(arr, p) {
  const a = Float32Array.from(arr).sort();
  return a[Math.min(a.length - 1, Math.max(0, Math.round(p * (a.length - 1))))];
}

/** 無音カットの強さ */
export const CUT_LEVELS = {
  loose: { label: 'ゆるめ', minSilence: 0.9, padBefore: 0.18, padAfter: 0.3, k: 0.3 },
  normal: { label: 'ふつう', minSilence: 0.55, padBefore: 0.12, padAfter: 0.2, k: 0.35 },
  tight: { label: 'しっかり', minSilence: 0.32, padBefore: 0.07, padAfter: 0.12, k: 0.4 },
};

/**
 * 素材の from〜to 秒の中を調べる。
 * @returns {{ ranges: number[][] | null, floor: number, peak: number, speechDb: number }}
 *   ranges：話している区間 [[開始, 終了], ...]（素材の中の秒）。声がはっきりしない（無音・ずっと同じ音）ときは null
 */
export function analyzeSpeech(buf, { from = 0, to = buf.duration, minSilence = 0.55, padBefore = 0.12, padAfter = 0.2, k = 0.35, minSpeech = 0.12 } = {}) {
  const L = levels(buf);
  const i0 = Math.max(0, Math.floor(from / L.hop)), i1 = Math.min(L.db.length, Math.ceil(to / L.hop));
  if (i1 - i0 < 10) return { ranges: null, floor: -120, peak: -120, speechDb: -120 };
  const seg = L.db.subarray(i0, i1);
  const floor = percentile(seg, 0.1), peak = percentile(seg, 0.95);
  const th = floor + (peak - floor) * k;
  let s2 = 0, n2 = 0;
  for (const v of seg) if (v > th) { s2 += v; n2++; }
  const speechDb = n2 ? s2 / n2 : peak;
  // ほとんど無音、または大きさの差が小さい（ずっと鳴っている音・BGM）ときは判断しない
  if (peak < -50 || peak - floor < 14) return { ranges: null, floor, peak, speechDb };
  const raw = [];
  let s = -1;
  for (let i = 0; i < seg.length; i++) {
    const loud = seg[i] > th;
    if (loud && s < 0) s = i;
    if (!loud && s >= 0) { raw.push([s, i]); s = -1; }
  }
  if (s >= 0) raw.push([s, seg.length]);
  // 短い切れ目（言葉の途中の息つぎなど）はつなぐ
  const gap = Math.round(minSilence / L.hop);
  const merged = [];
  for (const r of raw) {
    const p = merged[merged.length - 1];
    if (p && r[0] - p[1] < gap) p[1] = r[1];
    else merged.push([...r]);
  }
  // 短すぎる音（クリック・物音）は声とみなさない
  const keep = merged.filter(([a, b]) => (b - a) * L.hop >= minSpeech);
  const out = [];
  for (const [a, b] of keep) {
    const x = Math.max(from, (i0 + a) * L.hop - padBefore);
    const y = Math.min(to, (i0 + b) * L.hop + padAfter);
    const p = out[out.length - 1];
    if (p && x <= p[1] + 0.04) p[1] = y;
    else out.push([x, y]);
  }
  const r3 = (v) => Math.round(v * 1000) / 1000;
  return { ranges: out.map(([a, b]) => [r3(a), r3(b)]), floor, peak, speechDb };
}

export function speechRanges(buf, opts) {
  return analyzeSpeech(buf, opts).ranges;
}

/** 区間の一覧をまとめる（gap 秒より近いものはつなぐ） */
export function mergeRanges(list, gap = 0) {
  const a = list.filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const r of a) {
    const p = out[out.length - 1];
    if (p && r[0] <= p[1] + gap) p[1] = Math.max(p[1], r[1]);
    else out.push([...r]);
  }
  return out;
}

/**
 * 動画全体の中で「声が鳴っている」時刻の一覧 [[開始, 終了], ...]（タイムラインの秒）。
 * メインの映像とワイプの音を調べる。音量 0 のもの、声がはっきりしないものは除く。
 */
export function voiceTimeline(project, layout, getBuffer, opts = {}) {
  const out = [];
  const addFrom = (buf, mIn, mOut, start, speed) => {
    const r = speechRanges(buf, { ...opts, from: mIn, to: mOut });
    if (!r) return;
    for (const [a, b] of r) out.push([start + (a - mIn) / speed, start + (b - mIn) / speed]);
  };
  // duck を付けた映像の音（実況のゲーム音など）は、声ではないので数えない
  const isDucked = (x) => x.duck > 0 && x.duck < 1;
  for (const L of layout) {
    const c = L.clip;
    if (!(c.volume > 0) || isDucked(c)) continue;
    const buf = getBuffer(c.media);
    if (buf) addFrom(buf, c.in, c.out, L.start, c.speed || 1);
  }
  for (const o of project.overlays || []) {
    if (!(o.volume > 0) || isDucked(o)) continue;
    const buf = getBuffer(o.media);
    if (buf) addFrom(buf, o.in, o.out, o.start, o.speed || 1);
  }
  // セリフの音声（speaker 付きの音）も声として扱う（BGM の duck が効く）
  for (const a of project.audios || []) {
    if (!a.speaker || !(a.volume > 0)) continue;
    const lips = project.media?.[a.media]?.lips;
    if (lips?.length) {
      // 口の形のデータがあれば、最初に口が開いてから最後に閉じるまでが話している範囲
      const i0 = lips.findIndex((x) => x[1] !== 'N');
      if (i0 < 0) continue;
      let i1 = i0;
      for (let i = i0; i < lips.length; i++) if (lips[i][1] !== 'N') i1 = i;
      const from = Math.max(a.in || 0, lips[i0][0]), to = Math.min(a.out, lips[i1 + 1]?.[0] ?? a.out);
      if (to > from) out.push([a.start + from - (a.in || 0), a.start + to - (a.in || 0)]);
      continue;
    }
    const buf = getBuffer(a.media);
    if (buf) addFrom(buf, a.in || 0, a.out, a.start, 1);
  }
  return mergeRanges(out, 0.05);
}

/**
 * 声に合わせて下げる音量カーブ（[時刻, 倍率] の折れ線）。声の間は amount 倍、そのほかは 1 倍。
 * 声の少し前から下げ始め、話し終わってから少し待って戻す。短い間（0.8 秒未満）は下げたままにする
 */
export function duckPoints(voice, amount, { attack = 0.18, release = 0.55, hold = 0.25 } = {}) {
  const v = mergeRanges(voice, attack + release + hold + 0.1);
  const pts = [[0, 1]];
  for (const [a, b] of v) {
    pts.push([Math.max(0, a - attack), 1], [Math.max(0, a), amount], [b + hold, amount], [b + hold + release, 1]);
  }
  return pts;
}

/** 声の間（話していない所）を下げる音量カーブ（簡単なノイズ対策） */
export function gatePoints(ranges, amount, start, end) {
  const pts = [[start, ranges.length ? amount : 1]];
  for (const [a, b] of ranges) pts.push([Math.max(start, a - 0.06), amount], [Math.max(start, a), 1], [Math.min(end, b), 1], [Math.min(end, b + 0.12), amount]);
  pts.push([end, amount]);
  return pts;
}

/**
 * 声の大きさ（話している所の平均 dB）。音量をそろえるのに使う。声がはっきりしないときは全体の大きい所の値
 */
export function speechLevel(buf, from, to) {
  const a = analyzeSpeech(buf, { from, to });
  return a.ranges ? a.speechDb : a.peak;
}
