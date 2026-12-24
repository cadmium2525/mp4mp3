#!/usr/bin/env node
/*
 * つなぐ：セリフ（dialogue）を VOICEVOX で音声にして、音声・字幕・時刻をプロジェクトに展開する。
 * tools/render.mjs が書き出しの前に自動で使う。単体でも使える：
 *
 *   node editor/tools/voice.mjs --list        使える声（キャラクター・スタイル・ID）の一覧
 *   node editor/tools/voice.mjs project.json [--bake baked.json] [--media 素材フォルダ] [--voicevox URL]
 *     → セリフを合成して、何秒から何秒に誰が何を言うかの表を出す。--bake で展開後の JSON を書き出す（音声の WAV は素材フォルダにコピー）
 *
 * 音声合成エンジン（上から順に使えるものを使う）：
 *   1. VOICEVOX ENGINE 互換の HTTP API（--voicevox か環境変数 VOICEVOX_URL。既定 http://127.0.0.1:50021。VOICEVOX アプリ・AivisSpeech なども可）
 *   2. tools/voicevox/setup.sh で入れた VOICEVOX CORE（環境変数 TSUNAGU_VOICEVOX_DIR、既定 ~/.cache/tsunagu/voicevox）
 * 合成した音声はキャッシュ（既定 ~/.cache/tsunagu/voice）に保存し、同じセリフ・同じ声なら作り直さない。
 */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { lipsFromQuery, queryDuration } from '../js/engine/lips.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const VV_DIR = () => process.env.TSUNAGU_VOICEVOX_DIR || join(homedir(), '.cache', 'tsunagu', 'voicevox');
const CACHE_DIR = () => process.env.TSUNAGU_VOICE_CACHE || join(homedir(), '.cache', 'tsunagu', 'voice');

/* ---------- 時刻の参照（"@id" "@id.end" "@end" "+0.5"） ---------- */

export const REF_RE = /^@(.+?)(?:\.(start|end))?\s*([+-]\s*\d+(?:\.\d+)?)?$/;
export const isRef = (v) => typeof v === 'string' && REF_RE.test(v.trim());

/* ---------- WAV ---------- */

function wavSeconds(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  let p = 12, byteRate = 0;
  while (p + 8 <= buf.length) {
    const id = buf.toString('ascii', p, p + 4), size = buf.readUInt32LE(p + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(p + 16);
    if (id === 'data' && byteRate) return Math.min(size, buf.length - p - 8) / byteRate;
    p += 8 + size + (size & 1);
  }
  return null;
}

/* ---------- 合成エンジン ---------- */

class HttpEngine {
  constructor(url) { this.url = url.replace(/\/$/, ''); this.kind = `VOICEVOX ENGINE（${this.url}）`; }
  async ok() {
    try {
      const r = await fetch(`${this.url}/version`, { signal: AbortSignal.timeout(1500) });
      return r.ok;
    } catch { return false; }
  }
  async speakers() {
    const r = await fetch(`${this.url}/speakers`);
    if (!r.ok) throw new Error(`/speakers が失敗しました（${r.status}）`);
    return (await r.json()).map((c) => ({ name: c.name, styles: (c.styles || []).filter((s) => !s.type || /talk/.test(s.type)).map((s) => ({ name: s.name, id: s.id })) }));
  }
  async tts(text, style, params, out) {
    const q = await fetch(`${this.url}/audio_query?text=${encodeURIComponent(text)}&speaker=${style}`, { method: 'POST' });
    if (!q.ok) throw new Error(`audio_query が失敗しました（${q.status}）: ${await q.text()}`);
    const query = applyParams(await q.json(), params);
    const s = await fetch(`${this.url}/synthesis?speaker=${style}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(query) });
    if (!s.ok) throw new Error(`synthesis が失敗しました（${s.status}）: ${await s.text()}`);
    const buf = Buffer.from(await s.arrayBuffer());
    writeFileSync(out, buf);
    return { query, duration: wavSeconds(buf) ?? queryDuration(query) };
  }
  close() {}
}

class CoreEngine {
  constructor(dir) {
    this.dir = dir;
    this.kind = `VOICEVOX CORE（${dir}）`;
    this.pending = [];
  }
  static installed(dir) {
    return existsSync(join(dir, 'models')) && (existsSync(join(dir, 'venv')) || existsSync(join(dir, 'py')));
  }
  async start() {
    if (this.proc) return;
    const venvPy = [join(this.dir, 'venv', 'bin', 'python'), join(this.dir, 'venv', 'Scripts', 'python.exe')].find(existsSync);
    const env = { ...process.env, TSUNAGU_VOICEVOX_DIR: this.dir };
    if (!venvPy) env.PYTHONPATH = join(this.dir, 'py');
    this.proc = spawn(venvPy || 'python3', [join(HERE, 'voicevox', 'vvcore.py'), '--batch'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
    const rl = createInterface({ input: this.proc.stdout });
    const ready = new Promise((res, rej) => {
      this.proc.once('exit', (code) => rej(new Error(`VOICEVOX CORE が止まりました（終了コード ${code}）`)));
      rl.on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.ready) return res();
        this.pending.shift()?.(msg);
      });
    });
    await ready;
  }
  async call(req) {
    await this.start();
    return new Promise((res, rej) => {
      this.pending.push((msg) => (msg.ok ? res(msg) : rej(new Error(msg.error))));
      this.proc.stdin.write(JSON.stringify(req) + '\n');
    });
  }
  async speakers() { return (await this.call({ op: 'speakers' })).speakers; }
  async tts(text, style, params, out) {
    const r = await this.call({ op: 'tts', text, style, params, out });
    return { query: r.query, duration: r.duration };
  }
  close() { this.proc?.stdin.end(); }
}

/** 使える合成エンジンを探す */
async function findEngine(opts) {
  const url = opts.voicevox || process.env.VOICEVOX_URL;
  const http = new HttpEngine(url || 'http://127.0.0.1:50021');
  if (await http.ok()) return http;
  if (url) throw new Error(`VOICEVOX ENGINE（${url}）につながりません。起動しているか確認してください`);
  const dir = opts.voicevoxDir || VV_DIR();
  if (CoreEngine.installed(dir)) return new CoreEngine(dir);
  throw new Error([
    'セリフを音声にするための VOICEVOX が見つかりません。次のどちらかを用意してください（どちらも無料）：',
    '  ・bash editor/tools/voicevox/setup.sh --accept-terms   （VOICEVOX CORE を入れる。Linux / macOS）',
    '  ・VOICEVOX アプリを起動しておく（http://127.0.0.1:50021。別の場所なら --voicevox URL か VOICEVOX_URL）',
  ].join('\n'));
}

/* ---------- 声の指定 ---------- */

const PARAM_KEYS = { speed: 'speedScale', pitch: 'pitchScale', intonation: 'intonationScale', volume: 'volumeScale', pre: 'prePhonemeLength', post: 'postPhonemeLength', pause: 'pauseScale' };

/** speakers の voicevox 指定をそろえる（"ずんだもん" / 3 / { character, style, id, speed... }） */
function voiceSpec(v) {
  if (v == null) return null;
  if (typeof v === 'number') return { id: v };
  if (typeof v === 'string') return { character: v };
  return { ...v };
}

function paramsOf(...specs) {
  const out = {};
  for (const s of specs) {
    if (!s) continue;
    for (const [k, q] of Object.entries(PARAM_KEYS)) if (s[k] != null) out[q] = s[k];
  }
  return out;
}

function applyParams(query, params) {
  const q = { ...query };
  for (const [k, v] of Object.entries(params || {})) {
    if (k === 'pauseScale') {
      q.accent_phrases = (q.accent_phrases || []).map((ap) => (ap.pause_mora ? { ...ap, pause_mora: { ...ap.pause_mora, vowel_length: ap.pause_mora.vowel_length * v } } : ap));
    } else if (v != null) q[k] = v;
  }
  return q;
}

/** スタイル ID を決める（名前で書かれていたら、エンジンの一覧から探す） */
async function resolveStyle(spec, speakers, where) {
  if (Number.isInteger(spec.id)) {
    const c = speakers?.find((x) => x.styles.some((s) => s.id === spec.id));
    const s = c?.styles.find((x) => x.id === spec.id);
    return { id: spec.id, character: c?.name || spec.character || null, styleName: s?.name || spec.style || null };
  }
  if (!speakers) throw new Error('声の一覧が取れません');
  const name = spec.character;
  const c = speakers.find((x) => x.name === name) || speakers.find((x) => name && (x.name.includes(name) || name.includes(x.name)));
  if (!c) throw new Error(`${where}: 声「${name}」がありません（使える声: ${speakers.map((x) => x.name).join(' / ')}）`);
  const want = spec.style || 'ノーマル';
  const s = c.styles.find((x) => x.name === want) || (spec.style ? null : c.styles[0]);
  if (!s) throw new Error(`${where}: 「${c.name}」にスタイル「${want}」がありません（${c.styles.map((x) => `${x.name}=${x.id}`).join(' / ')}）`);
  return { id: s.id, character: c.name, styleName: s.name };
}

/* ---------- クレジット ---------- */

function termsText() {
  try { return readFileSync(join(VV_DIR(), 'TERMS.txt'), 'utf8'); } catch { return ''; }
}

/** クレジット表記（「VOICEVOX:ずんだもん」など。キャラごとに決まった書き方があれば TERMS.txt から取る） */
function creditOf(character) {
  const all = [...termsText().matchAll(/「(VOICEVOX[: ][^」]+)」/g)].map((m) => m[1]);
  const bare = character.replace(/さん$/, '');
  return all.find((c) => c.slice(9) === character)
    || all.find((c) => c.slice(9).replace(/[（(].*$/, '') === bare)
    || `VOICEVOX:${character}`;
}

/** 商用利用などに制限のある声なら、その注意を返す（TERMS.txt の各キャラの項から判断） */
function termsNote(character) {
  const terms = termsText();
  if (!terms) return null;
  const sec = terms.split(/^## /m).find((x) => x.split('\n')[0].trim() === character);
  if (!sec || /商用・非商用で利用可能/.test(sec)) return null;
  return `「${character}」は利用条件に制限があります（${join(VV_DIR(), 'TERMS.txt')} の「## ${character}」を確認してください）`;
}

/* ---------- 展開 ---------- */

const hash = (o) => createHash('sha1').update(JSON.stringify(o)).digest('hex').slice(0, 16);
const r3 = (x) => Math.round(x * 1000) / 1000;

/** 文ごとに分ける（。！？で区切る。区切りは前の文に付ける） */
function sentences(text) {
  const parts = String(text).match(/[^。！？!?\n]+[。！？!?]*[」』）)]*|\n/g) || [String(text)];
  return parts.map((s) => s.trim()).filter((s) => s && s !== '\n');
}

/**
 * セリフを合成して展開する。
 * @returns {{ project, files: string[], lines: {id, speaker, start, end, text}[], credits: string[], end: number, engine: string|null }}
 */
export async function prepareVoices(project0, opts = {}) {
  const log = opts.log || ((s) => process.stderr.write(s + '\n'));
  let dialogue = project0.dialogue;
  if (Array.isArray(dialogue)) dialogue = { lines: dialogue };
  const project = structuredClone(project0);
  delete project.dialogue;
  const files = [];
  const linesOut = [];
  const credits = new Set();
  const notes = new Set();
  let engine = null;
  const cacheDir = opts.cacheDir || CACHE_DIR();
  const refs = new Map(); // id → { start, end }
  let endTime = null;
  let creditModeOut = null;

  try {
    if (dialogue?.lines?.length) {
      const speakersCfg = project.speakers || {};
      const W = project.width || 1080, H = project.height || 1920, P = H > W;
      mkdirSync(cacheDir, { recursive: true });
      let engSpeakers = null;
      const getEngine = async () => {
        if (!engine) { engine = await findEngine(opts); log(`音声合成: ${engine.kind}`); }
        return engine;
      };
      const needSpeakers = async () => {
        if (!engSpeakers) engSpeakers = await (await getEngine()).speakers();
        return engSpeakers;
      };

      // 1. 合成（キャッシュになければ作る）
      const jobs = [];
      dialogue.lines.forEach((ln, i) => {
        const where = `dialogue.lines[${i}]`;
        const sp = speakersCfg[ln.speaker];
        if (!sp) throw new Error(`${where}: speaker「${ln.speaker}」が speakers にありません（${Object.keys(speakersCfg).join(' / ') || 'speakers が空です'}）`);
        const base = voiceSpec(sp.voicevox);
        if (!base) throw new Error(`speakers.${ln.speaker}: voicevox（声の指定）がありません。例 "voicevox": { "character": "ずんだもん", "style": "ノーマル" }`);
        const spec = { ...base, ...(ln.style ? { style: ln.style, id: undefined } : {}), ...(Number.isInteger(ln.styleId) ? { id: ln.styleId } : {}) };
        const params = paramsOf(base, ln);
        const shown = ln.text ?? '';
        const read = ln.read ?? shown;
        if (!String(read).trim()) throw new Error(`${where}: text が空です`);
        const doSplit = ln.split ?? dialogue.split ?? true;
        let pieces = [{ text: shown, read }];
        if (doSplit) {
          const a = sentences(shown), b = sentences(read);
          if (a.length > 1 && a.length === b.length) pieces = a.map((t, k) => ({ text: t, read: b[k] }));
        }
        jobs.push({ ln, i, where, sp, spec, params, pieces });
      });

      for (const job of jobs) {
        for (const pc of job.pieces) {
          const key = hash({ v: 1, spec: { character: job.spec.character, style: job.spec.style, id: job.spec.id }, text: pc.read, params: job.params });
          const wav = join(cacheDir, `vv_${key}.wav`), meta = join(cacheDir, `vv_${key}.json`);
          let info = null;
          if (existsSync(wav) && existsSync(meta)) info = JSON.parse(readFileSync(meta, 'utf8'));
          if (!info) {
            const eng = await getEngine();
            const st = await resolveStyle(job.spec, Number.isInteger(job.spec.id) ? await needSpeakers().catch(() => null) : await needSpeakers(), job.where);
            const r = await eng.tts(pc.read, st.id, job.params, wav);
            // 口の形の時刻を、実際の WAV の長さに合わせる（VOICEVOX は音素ごとに長さを丸めるので少しずれる）
            const k = r.duration / Math.max(0.01, queryDuration(r.query));
            const lips = lipsFromQuery(r.query).map(([t, v]) => [r3(t * k), v]);
            info = { text: pc.read, style: st.id, character: st.character, styleName: st.styleName, params: job.params, duration: r3(r.duration), lips };
            writeFileSync(meta, JSON.stringify(info));
            log(`  合成: ${st.character || ''}（${st.styleName || st.id}）「${pc.read.slice(0, 24)}${pc.read.length > 24 ? '…' : ''}」 ${info.duration.toFixed(2)}秒`);
          }
          pc.key = key; pc.wav = wav; pc.info = info;
          if (info.character) {
            credits.add(creditOf(info.character));
            const note = termsNote(info.character);
            if (note) notes.add(note);
          }
        }
      }

      // 2. 時刻を決める
      let t = num(dialogue.start, 0.3);
      const gap = num(dialogue.gap, 0.25), sgap = num(dialogue.sentenceGap, 0.12);
      const all = [];
      for (const job of jobs) {
        const { ln, i } = job;
        const id = ln.id ?? String(i + 1);
        if (ln.at != null) {
          const at = resolveTime(ln.at, refs, endTime, `dialogue.lines[${i}].at`);
          // 前のセリフがまだ終わっていなければ、終わるのを待つ（overlap: true なら重ねる＝割り込み）
          const prev = linesOut[linesOut.length - 1];
          if (prev && at < prev.end && !ln.overlap) {
            notes.add(`セリフ「${id}」は at ${at.toFixed(2)} 秒ですが、前のセリフ「${prev.id}」が ${prev.end.toFixed(2)} 秒まで続くので、そのあとにずらしました（重ねるなら "overlap": true）`);
            t = prev.end + 0.1;
          } else t = at;
        }
        t += num(ln.wait, 0);
        const start = t;
        job.pieces.forEach((pc, k) => {
          pc.start = r3(t);
          pc.end = r3(t + pc.info.duration);
          all.push({ job, pc, k, id });
          t = pc.end + (k < job.pieces.length - 1 ? sgap : 0);
        });
        const end = job.pieces[job.pieces.length - 1].end;
        refs.set(id, { start: r3(start), end: r3(end) });
        if (ln.id == null) refs.set(String(i + 1), { start: r3(start), end: r3(end) });
        linesOut.push({ id, speaker: ln.speaker, start: r3(start), end: r3(end), text: ln.text });
        t = end + num(ln.gap, gap);
      }
      const lastEnd = Math.max(...linesOut.map((l) => l.end));
      endTime = r3(lastEnd + num(dialogue.tail, 1.0));
      refs.set('last', { start: linesOut[linesOut.length - 1].start, end: lastEnd });

      // 3. 素材・音声・字幕を足す
      project.media = { ...(project.media || {}) };
      project.audios = [...(project.audios || [])];
      project.texts = [...(project.texts || [])];
      const subCfg = dialogue.subtitles === false ? null : { ...(typeof dialogue.subtitles === 'object' ? dialogue.subtitles : {}) };
      const hold = subCfg?.hold ?? true;
      // 縦長の画面で立ち絵が下に並ぶときは、字幕を立ち絵の頭の上に出す（横長では立ち絵は左右の端なので下でよい）
      let subY = P ? 0.8 : 0.87;
      const tops = (project.portraits || []).map((x) => (x.y ?? 1) - (x.h ?? 0.5));
      if (P && tops.length) subY = Math.max(0.3, Math.min(0.8, Math.min(...tops) - 0.07));
      all.forEach(({ job, pc, k, id }, n) => {
        const mid = `vv_${pc.key}`;
        const name = `${mid}.wav`;
        project.media[mid] = { name, kind: 'audio', duration: pc.info.duration, lips: pc.info.lips, voice: { engine: 'voicevox', character: pc.info.character, style: pc.info.styleName, id: pc.info.style, text: pc.read } };
        if (!files.includes(pc.wav)) files.push(pc.wav);
        const group = `dlg_${id}`;
        project.audios.push({ id: `vo_${id}_${k + 1}`, media: mid, start: pc.start, in: 0, out: pc.info.duration, volume: num(job.sp.volume, 1), fadeIn: 0, fadeOut: 0.02, speaker: job.ln.speaker, group });
        const shown = job.ln.subtitle === false ? null : typeof job.ln.subtitle === 'string' && job.pieces.length === 1 ? job.ln.subtitle : pc.text;
        if (subCfg && shown) {
          const next = all[n + 1];
          let end = pc.end + 0.25;
          if (hold && next && next.pc.start - pc.end < 1.2) end = next.pc.start;
          const color = job.sp.color || '#3a7bd5';
          const { hold: _h, ...look } = subCfg;
          project.texts.push({
            id: `sub_${id}_${k + 1}`,
            text: shown,
            start: pc.start, end: r3(Math.max(end, pc.start + 0.3)),
            style: 'telop', font: 'rounded', color: '#ffffff', stroke: color, strokeWidth: 0.2, strokes: [{ color: '#ffffff', width: 0.36 }, { color: '#1a1a1a', width: 0.46 }],
            bg: null, shadow: false, size: P ? 0.058 : 0.056, x: 0.5, y: r3(subY), maxWidth: 0.86, fit: 0.8, anim: 'none', exit: 'none',
            ...look, ...(job.sp.subtitle || {}), ...(job.ln.subtitleStyle || {}),
            group,
          });
        }
      });

      // 4. クレジット（「VOICEVOX:ずんだもん」＋ credits に書いたもの）
      //    既定 "end"：最後のセリフのあと、動画の終わりに少しだけ（creditSeconds 秒、足りなければ動画を延ばす）
      //    "corner"：最初から最後まで右上に小さく / false：動画内に出さない（説明欄に書く）
      const creditMode = dialogue.credit ?? 'end';
      creditModeOut = creditMode;
      for (const x of Array.isArray(dialogue.credits) ? dialogue.credits : dialogue.credits ? [dialogue.credits] : []) if (String(x).trim()) credits.add(String(x).trim());
      if (creditMode && credits.size) {
        const text = [...credits].join('\n');
        let c;
        if (creditMode === 'end') {
          const st = r3(lastEnd + 0.3), secs = Math.max(1.5, num(dialogue.creditSeconds, 3));
          // メインの映像（ゲームの録画など）があるときは、映像の最後の secs 秒に出す（atEnd。書き出しのときに映像の長さから決まる）
          const onClips = !!project.clips?.length;
          if (!onClips) endTime = Math.max(endTime, r3(st + secs));
          // 背景が何でも読めるように、半透明の黒い板に載せる
          c = { start: st, end: onClips ? r3(st + secs) : endTime, ...(onClips ? { atEnd: true } : {}), x: 0.5, y: r3(subCfg?.y ?? subY), size: P ? 0.028 : 0.03, lineHeight: 1.35, bg: 'rgba(8,10,18,0.8)', stroke: null, strokeWidth: 0, anim: 'fade', exit: 'none' };
        } else c = { start: 0, end: endTime, x: 0.985, y: P ? 0.03 : 0.04, anchor: 'right', align: 'right', size: 0.024, anim: 'none', exit: 'none', opacity: 0.85 };
        project.texts.push({ id: 'voicevox_credit', text, style: 'telop', font: 'gothic', color: '#ffffff', stroke: '#000000', strokeWidth: 0.14, bg: null, shadow: false, lineHeight: 1.2, ...c, ...(typeof dialogue.creditStyle === 'object' ? dialogue.creditStyle : {}) });
      }
    }

    // 5. 終わりを書いていない立ち絵は、セリフの最後（"@end"）まで出す
    //    （メインの映像 clips があるときは、映像の最後まで出す＝ end を書かない）
    if (endTime != null && !project.clips?.length) for (const p of project.portraits || []) if (p.end == null) p.end = endTime;
    // 表情とリアクション：セリフの face / pose / action / react を、その話者の立ち絵の cues にする
    // face・pose はその人が次に話し始めるまで続く（書いていない行では元に戻る）
    if (dialogue?.lines?.length && project.portraits?.length) {
      const cuesBy = new Map();
      const add = (who, cue) => { if (!cuesBy.has(who)) cuesBy.set(who, []); cuesBy.get(who).push(cue); };
      dialogue.lines.forEach((ln, i) => {
        const at = linesOut[i].start;
        add(ln.speaker, { at, face: ln.face ?? null, pose: ln.pose ?? null, ...(ln.action ? { action: ln.action } : {}) });
        for (const [who, r] of Object.entries(ln.react || {})) {
          const rr = typeof r === 'string' ? { face: r } : r || {};
          add(who, { at: r3(at + num(rr.delay, 0)), ...('face' in rr ? { face: rr.face } : {}), ...('pose' in rr ? { pose: rr.pose } : {}), ...(rr.action ? { action: rr.action } : {}) });
        }
      });
      for (const p of project.portraits) {
        const extra = cuesBy.get(p.speaker);
        if (extra) p.cues = [...(p.cues || []), ...extra];
      }
    }
    // 6. "@id" の時刻を数字にする
    resolveRefs(project, refs, endTime);
    expandCompose(project);
    return { project, files, lines: linesOut, credits: [...credits], notes: [...notes], creditMode: creditModeOut, end: endTime, engine: engine?.kind || null };
  } finally {
    engine?.close();
  }
}

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function resolveTime(v, refs, endTime, where = '') {
  if (typeof v === 'number') return v;
  if (!isRef(v)) throw new Error(`${where}: 時刻「${v}」が読めません（数字か "@セリフID" "@セリフID.end" "@end"、+0.5 のように足し引きも可）`);
  const [, id, which, off] = v.trim().match(REF_RE);
  let base;
  if (id === 'end' && !refs.has('end')) {
    if (endTime == null) throw new Error(`${where}: "@end" はセリフ（dialogue）があるときだけ使えます`);
    base = endTime;
  } else {
    const r = refs.get(id);
    if (!r) throw new Error(`${where}: セリフ「${id}」がありません（${[...refs.keys()].join(' / ') || 'dialogue がありません'}）`);
    base = which === 'end' ? r.end : r.start;
  }
  return r3(Math.max(0, base + (off ? Number(off.replace(/\s/g, '')) : 0)));
}

/** プロジェクトの中の "@..." を数字にする */
function resolveRefs(p, refs, endTime) {
  const T = (v, where) => (isRef(v) ? resolveTime(v, refs, endTime, where) : v);
  for (const key of ['texts', 'shapes', 'effects', 'gens', 'motions', 'portraits']) {
    (p[key] || []).forEach((it, i) => {
      if (it.start != null) it.start = T(it.start, `${key}[${i}].start`);
      if (it.end != null) it.end = T(it.end, `${key}[${i}].end`);
      if (Array.isArray(it.cues)) it.cues = it.cues.map((c, j) => ({ ...c, at: T(c.at, `${key}[${i}].cues[${j}].at`) }));
    });
  }
  // ワイプ・音：end を書いたら out にする（画像・ループ用）
  for (const key of ['overlays', 'audios']) {
    (p[key] || []).forEach((it, i) => {
      if (it.start != null) it.start = T(it.start, `${key}[${i}].start`);
      if (it.end != null) {
        const end = T(it.end, `${key}[${i}].end`);
        if (typeof end === 'number' && typeof it.start === 'number') it.out = r3((it.in || 0) + (end - it.start) * (it.speed || 1));
        delete it.end;
      }
    });
  }
  (p.clips || []).forEach((c, i) => { if (isRef(c.out)) c.out = T(c.out, `clips[${i}].out`); });
  for (const a of p.audios || []) if (a.compose && isRef(a.compose.seconds)) a.compose = { ...a.compose, seconds: T(a.compose.seconds, 'audios.compose.seconds') };
}

/** audios の { compose: { style, seconds } } は書き出しページで作曲する（seconds を数字にしておく） */
function expandCompose(p) {
  for (const a of p.audios || []) {
    if (a.compose && a.compose.seconds == null) throw new Error('audios の compose には seconds（曲の長さ。"@end" も可）が必要です');
  }
}

/** 展開した JSON を書き出し、音声の WAV を素材フォルダにコピーする */
export function bake(result, outPath, mediaDir) {
  writeFileSync(outPath, JSON.stringify(result.project, null, 2));
  if (mediaDir) {
    mkdirSync(mediaDir, { recursive: true });
    for (const f of result.files) copyFileSync(f, join(mediaDir, basename(f)));
  }
}

/** セリフの表（エージェントが時刻を確かめる用） */
export function linesTable(result) {
  const rows = result.lines.map((l) => `  ${l.start.toFixed(2).padStart(7)} → ${l.end.toFixed(2).padStart(7)}  @${l.id}  ${l.speaker}: ${String(l.text).replace(/\n/g, ' ')}`);
  return [`セリフ ${result.lines.length} 行（全体 ${result.end?.toFixed(2)} 秒まで。"@end" = ${result.end?.toFixed(2)}）`, ...rows, ...(result.credits.length ? [`クレジット（${result.creditMode === false ? '動画内には表示しない設定。投稿の説明欄に書くこと' : result.creditMode === 'corner' ? '右上にずっと表示' : '動画の最後に表示'}）: ${result.credits.join(' / ')}`] : []), ...(result.notes || []).map((n) => `△ ${n}`)].join('\n');
}

/* ---------- コマンドとして ---------- */

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (name) => { const i = args.indexOf(name); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
  const bakeTo = flag('--bake'), mediaDir = flag('--media'), voicevox = flag('--voicevox');
  if (args.includes('--list')) {
    // 使える声の一覧（キャラクター名・スタイル名・スタイル ID）
    try {
      const eng = await findEngine({ voicevox });
      const sp = await eng.speakers();
      eng.close();
      console.log(`使える声（${eng.kind}）:`);
      for (const c of sp) console.log(`  ${c.name}: ${c.styles.map((s) => `${s.name}=${s.id}`).join(' / ')}`);
      console.log('JSON では "voicevox": { "character": "キャラクター名", "style": "スタイル名" } か、スタイル ID の数字で指定します');
      process.exit(0);
    } catch (e) {
      console.error(`✗ ${e.message}`);
      process.exit(1);
    }
  }
  const [projPath] = args;
  if (!projPath) {
    console.error('使い方: node editor/tools/voice.mjs project.json [--bake baked.json] [--media 素材フォルダ] [--voicevox URL]\n       node editor/tools/voice.mjs --list');
    process.exit(2);
  }
  try {
    const project = JSON.parse(readFileSync(projPath, 'utf8'));
    const r = await prepareVoices(project, { voicevox });
    console.log(linesTable(r));
    if (bakeTo) {
      bake(r, bakeTo, mediaDir || dirname(resolve(bakeTo)));
      console.log(`展開した JSON: ${bakeTo}（音声 ${r.files.length} 個を ${mediaDir || dirname(resolve(bakeTo))} にコピー）`);
    }
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
