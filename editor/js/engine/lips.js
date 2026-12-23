/*
 * 口パクのデータ（lips）。ブラウザと Node（tools/voice.mjs）の両方で使う。DOM を使わない。
 *
 * lips = [[秒, 口の形], ...]（時刻順。その時刻から次の時刻まで、その口の形）
 *   口の形："a" "i" "u" "e" "o"（母音）、"N"（閉じる：ん・っ・息つぎ・無音）
 * 素材（media）に付けておくと、立ち絵（portraits）がその音声に合わせて口を動かす。
 */

const VOWEL = { a: 'a', i: 'i', u: 'u', e: 'e', o: 'o', A: 'i', I: 'i', U: 'u', E: 'e', O: 'o', N: 'N', cl: 'N', pau: 'N' };
// 唇を閉じる子音（ま行・ば行・ぱ行）
const BILABIAL = /^(m|my|b|by|p|py)$/;

const r3 = (x) => Math.round(x * 1000) / 1000;

/** 同じ口の形が続くところをまとめる */
function compact(list) {
  const out = [];
  for (const [t, v] of list) {
    if (out.length && out[out.length - 1][1] === v) continue;
    if (out.length && Math.abs(out[out.length - 1][0] - t) < 1e-4) { out[out.length - 1][1] = v; continue; }
    out.push([r3(t), v]);
  }
  // 前と同じになったものをもう一度まとめる
  return out.filter((x, i) => i === 0 || x[1] !== out[i - 1][1]);
}

/**
 * VOICEVOX の AudioQuery（ENGINE と同じ JSON）から、口の形の時刻を作る。
 * 子音の間は次の母音の形（ま行・ば行・ぱ行は閉じる）。読点の間・前後の無音は閉じる。
 */
export function lipsFromQuery(q) {
  const sp = q.speedScale > 0 ? q.speedScale : 1;
  let t = (q.prePhonemeLength || 0) / sp;
  const list = [[0, 'N']];
  for (const ap of q.accent_phrases || []) {
    for (const m of ap.moras || []) {
      const v = VOWEL[m.vowel] || 'a';
      const c = (m.consonant_length || 0) / sp;
      if (c > 0) list.push([t, BILABIAL.test(m.consonant || '') ? 'N' : v]);
      t += c;
      list.push([t, v]);
      t += (m.vowel_length || 0) / sp;
    }
    if (ap.pause_mora) {
      list.push([t, 'N']);
      t += (ap.pause_mora.vowel_length || 0) / sp;
    }
  }
  list.push([t, 'N']);
  return compact(list);
}

/** AudioQuery から音声の長さ（秒）を計算する（WAV が読めないときの予備） */
export function queryDuration(q) {
  const sp = q.speedScale > 0 ? q.speedScale : 1;
  let t = (q.prePhonemeLength || 0) + (q.postPhonemeLength || 0);
  for (const ap of q.accent_phrases || []) {
    for (const m of ap.moras || []) t += (m.consonant_length || 0) + (m.vowel_length || 0);
    if (ap.pause_mora) t += ap.pause_mora.vowel_length || 0;
  }
  return t / sp;
}

/**
 * 音量から口の形を作る（VOICEVOX 以外の音声用）。大きいと "a"、中くらいは "i"、小さいと閉じる。
 * samples：モノラルの Float32Array、sr：サンプリング周波数
 */
export function lipsFromSamples(samples, sr) {
  const hop = Math.max(1, Math.round(sr * 0.02));
  const n = Math.floor(samples.length / hop);
  if (n < 1) return [[0, 'N']];
  const rms = new Float32Array(n);
  let peak = 1e-6;
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * hop, e = i + hop; i < e; i++) s += samples[i] * samples[i];
    rms[k] = Math.sqrt(s / hop);
    if (rms[k] > peak) peak = rms[k];
  }
  // 声の大きさの基準：上位 10% あたり
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const ref = Math.max(sorted[Math.floor(n * 0.9)] || peak, peak * 0.3, 1e-4);
  const list = [];
  let cur = 'N';
  for (let k = 0; k < n; k++) {
    const x = rms[k] / ref;
    // 行ったり来たりしないように、開くときと閉じるときでしきい値を変える
    let v = cur;
    if (cur === 'N') v = x > 0.5 ? 'a' : x > 0.22 ? 'i' : 'N';
    else if (cur === 'a') v = x < 0.14 ? 'N' : x < 0.38 ? 'i' : 'a';
    else v = x < 0.14 ? 'N' : x > 0.6 ? 'a' : 'i';
    if (v !== cur || k === 0) list.push([(k * hop) / sr, v]);
    cur = v;
  }
  return compact(list.length ? list : [[0, 'N']]);
}

/**
 * セリフの音声（speaker 付きの audios）の素材に lips がなければ、音量から作って付ける。
 * decode(素材ID) → AudioBuffer（または null）
 */
export async function ensureLips(project, decode) {
  const ids = new Set((project.audios || []).filter((a) => a.speaker && !project.media?.[a.media]?.lips).map((a) => a.media));
  for (const id of ids) {
    const buf = await decode(id).catch(() => null);
    if (!buf || !project.media?.[id]) continue;
    project.media[id] = { ...project.media[id], lips: lipsFromSamples(buf.getChannelData(0), buf.sampleRate) };
  }
}

/** lips の時刻 t の口の形 */
export function lipAt(lips, t) {
  if (!lips?.length || t < lips[0][0]) return 'N';
  let lo = 0, hi = lips.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lips[mid][0] <= t) lo = mid; else hi = mid - 1;
  }
  return lips[lo][1];
}

/** lips の中で口が開いている最初と最後の時刻（話している範囲） */
function talkSpan(lips) {
  let a = null, b = null;
  for (let i = 0; i < lips.length; i++) {
    if (lips[i][1] !== 'N') {
      if (a == null) a = lips[i][0];
      b = lips[i + 1]?.[0] ?? lips[i][0] + 0.1;
    }
  }
  return a == null ? null : [a, b];
}

const spanCache = new WeakMap();

/**
 * 話者 speaker の時刻 t の様子。
 * → { v: 口の形, speaking: 話している最中か, since: その音声が始まってからの秒, until: 終わるまでの秒 }
 * audios のうち speaker が同じもの（セリフの音声）を見る。素材に lips がなければ口は動かない
 */
export function mouthAt(project, speaker, t) {
  const res = { v: 'N', speaking: false, since: Infinity, until: 0 };
  if (!speaker) return res;
  for (const a of project.audios || []) {
    if (a.speaker !== speaker || !(a.volume > 0)) continue;
    const len = (a.out ?? 0) - (a.in ?? 0);
    if (!(t >= a.start && t < a.start + len)) continue;
    const m = project.media?.[a.media];
    const lips = m?.lips;
    if (!lips) continue;
    const lt = (a.in || 0) + (t - a.start);
    let span = spanCache.get(lips);
    if (span === undefined) { span = talkSpan(lips); spanCache.set(lips, span); }
    const v = lipAt(lips, lt);
    if (v !== 'N') res.v = v;
    if (span && lt >= span[0] - 0.05 && lt <= span[1] + 0.12) {
      res.speaking = true;
      res.since = Math.min(res.since, lt - span[0]);
      res.until = Math.max(res.until, span[1] - lt);
    }
  }
  return res;
}

const turnCache = new WeakMap();

/**
 * 時刻 t に「話す番」の話者 ID（最後に話し始めた人）。次の人が話し始めるか、話し終えて hold 秒たつまで続く。
 * 文の切れ目やセリフの間で、立ち絵の明るさがちらつかないようにするため
 */
export function turnAt(project, t, hold = 0.8) {
  const list = project.audios || [];
  let c = turnCache.get(list);
  if (!c || c.len !== list.length) {
    const turns = list.filter((a) => a.speaker && a.volume > 0)
      .map((a) => ({ s: a.start, e: a.start + ((a.out ?? 0) - (a.in ?? 0)), sp: a.speaker }))
      .sort((x, y) => x.s - y.s);
    c = { len: list.length, turns };
    turnCache.set(list, c);
  }
  let cur = null;
  for (const x of c.turns) {
    if (x.s > t) break;
    if (!cur || x.sp !== cur.sp) cur = { sp: x.sp, e: x.e };
    else cur.e = Math.max(cur.e, x.e);
  }
  return cur && t - cur.e <= hold ? cur.sp : null;
}
