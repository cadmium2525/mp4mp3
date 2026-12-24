/*
 * プロジェクト JSON のチェック。手書き（AI が書いたもの）の書き間違いを、分かりやすい日本語で知らせる。
 * errors：このままだと正しく作れない / warnings：無視されるなど、意図と違うかもしれない
 */
import { TRANSITIONS, TEXT_STYLES } from './project.js';
import { SHAPES, EFFECTS, EASINGS, ANIM_PROPS, GRADIENTS } from './fx.js';
import { GRADES } from './post.js'; // 仕上げエフェクトを EFFECTS に登録
import { GENS, PALETTES, BLENDS } from './gens/index.js';
import { TEXT_ANIMS, TEXT_EXITS, TEXT_LOOPS, CHAR_ORDERS } from './text.js';
import './gens/all.js';
import { PORTRAIT_ANIMS, BUILTIN_ACCESSORIES, PORTRAIT_ACTIONS } from './portrait.js';

const ANIM_TEXT = Object.keys(TEXT_ANIMS);
const ANIM_SHAPE = ['none', 'fade', 'pop', 'slide', 'spin', 'wipe'];
const LOOPS = ['none', 'pulse', 'float', 'spin', 'blink', 'shake'];
const FONTS = ['gothic', 'rounded', 'mincho', 'mono', 'thin'];
const CUTOUT = ['person', 'object', 'chroma'];
const MOTION_MAX = 120; // Motion Prompt の要素数（取り込み時点）

const KEYS = {
  top: ['version', 'id', 'name', 'width', 'height', 'fps', 'background', 'fadeOut', 'media', 'clips', 'texts', 'audios', 'overlays', 'motions', 'shapes', 'gens', 'effects', 'motionBlur', 'updatedAt', 'speakers', 'dialogue', 'portraits'],
  motion: ['id', 'ref', 'start', 'end', 'x', 'y', 'w', 'cover', 'mode', 'hold', 'speed', 'offset', 'transparent', 'colors', 'opacity', 'rotation', 'scale', 'rx', 'ry', 'perspective', 'anim', 'animOut', 'loop', 'keys', 'to', 'ease', 'group'],
  media: ['id', 'name', 'kind', 'duration', 'width', 'height', 'hasAudio', 'silences', 'beats', 'gen', 'lips', 'voice'],
  clip: ['id', 'media', 'in', 'out', 'speed', 'volume', 'voice', 'duck', 'fit', 'fill', 'zoom', 'x', 'y', 'kenburns', 'filter', 'look', 'lookAmount', 'transition', 'cutout'],
  text: ['id', 'text', 'start', 'end', 'style', 'font', 'color', 'stroke', 'strokeWidth', 'strokes', 'bg', 'shadow', 'glow', 'extrude', 'size', 'x', 'y', 'anim', 'animOut', 'exit', 'loop', 'charDelay', 'charOrder', 'charDur', 'spacing', 'lineHeight', 'karaoke', 'opacity', 'rotation', 'scale', 'rx', 'ry', 'perspective', 'to', 'keys', 'ease', 'count', 'typeSpeed', 'cursor', 'align', 'react', 'cap', 'group', 'anchor', 'maxWidth', 'fit', 'atEnd'],
  shape: ['id', 'kind', 'start', 'end', 'x', 'y', 'w', 'h', 'rotation', 'fill', 'stroke', 'strokeWidth', 'radius', 'opacity', 'shadow', 'anim', 'animOut', 'loop', 'scale', 'rx', 'ry', 'perspective', 'to', 'keys', 'ease', 'group'],
  overlay: ['id', 'media', 'start', 'in', 'out', 'speed', 'volume', 'duck', 'voice', 'x', 'y', 'w', 'h', 'panX', 'panY', 'rotation', 'opacity', 'scale', 'rx', 'ry', 'perspective', 'mask', 'radius', 'border', 'borderColor', 'shadow', 'anim', 'animOut', 'loop', 'keys', 'to', 'ease', 'cutout', 'group', 'end'],
  gen: ['id', 'type', 'start', 'end', 'x', 'y', 'w', 'h', 'z', 'opacity', 'blend', 'rotation', 'scale', 'rx', 'ry', 'perspective', 'speed', 'offset', 'seed', 'params', 'colors', 'palette', 'mask', 'react', 'anim', 'animOut', 'loop', 'keys', 'to', 'ease', 'group'],
  effect: ['id', 'type', 'start', 'end', 'intensity', 'params', 'on', 'react', 'beat', 'keys', 'to', 'ease', 'scale', 'x', 'y', 'rotation', 'group'],
  audio: ['id', 'media', 'start', 'in', 'out', 'volume', 'fadeIn', 'fadeOut', 'loop', 'duck', 'sfx', 'song', 'compose', 'auto', 'group', 'speaker', 'end'],
  portrait: ['id', 'speaker', 'start', 'end', 'x', 'y', 'h', 'image', 'psd', 'parts', 'mouth', 'blink', 'faces', 'face', 'poses', 'pose', 'crop', 'cues', 'rig', 'trim', 'layered', 'builtin', 'flip', 'facing', 'anim', 'talk', 'idle', 'dim', 'opacity'],
  speaker: ['name', 'voicevox', 'color', 'volume', 'subtitle'],
  voicevox: ['character', 'style', 'id', 'speed', 'pitch', 'intonation', 'volume', 'pre', 'post', 'pause'],
  dialogue: ['lines', 'start', 'gap', 'sentenceGap', 'tail', 'split', 'subtitles', 'credit', 'credits', 'creditSeconds', 'creditStyle'],
  line: ['id', 'speaker', 'text', 'read', 'style', 'styleId', 'at', 'wait', 'gap', 'split', 'subtitle', 'subtitleStyle', 'speed', 'pitch', 'intonation', 'volume', 'pre', 'post', 'pause', 'face', 'pose', 'action', 'react', 'overlap'],
};

// 時刻の参照（"@セリフID" "@セリフID.end" "@end" "@last"、+0.5 のような足し引き）。tools/render.mjs が書き出し前に数字にする
const REF_RE = /^@(.+?)(?:\.(start|end))?\s*([+-]\s*\d+(?:\.\d+)?)?$/;
const TIME_FIELDS = { texts: ['start', 'end'], shapes: ['start', 'end'], effects: ['start', 'end'], gens: ['start', 'end'], motions: ['start', 'end'], portraits: ['start', 'end'], overlays: ['start', 'end'], audios: ['start', 'end'], clips: ['out'] };

/** セリフの検査と、時刻の参照を仮の数字にしたコピー（ほかの検査をそのまま使うため） */
function checkDialogue(p, err, warn, unknown) {
  const dlg = Array.isArray(p.dialogue) ? { lines: p.dialogue } : p.dialogue;
  const ids = new Set(['end', 'last']);
  if (p.speakers != null) {
    if (typeof p.speakers !== 'object' || Array.isArray(p.speakers)) err('speakers', '{ "話者ID": { "name": ..., "voicevox": ... } } の形で指定してください');
    else for (const [id, s] of Object.entries(p.speakers)) {
      unknown(s, 'speaker', `speakers.${id}`);
      const v = s.voicevox;
      if (v == null) err(`speakers.${id}.voicevox`, '声の指定が必要です（"ずんだもん"、スタイル ID の数字、{ "character": "ずんだもん", "style": "ノーマル" } のどれか）');
      else if (typeof v === 'object') { unknown(v, 'voicevox', `speakers.${id}.voicevox`); if (!v.character && !Number.isInteger(v.id)) err(`speakers.${id}.voicevox`, 'character（キャラクター名）か id（スタイル ID）が必要です'); }
      else if (typeof v !== 'string' && !Number.isInteger(v)) err(`speakers.${id}.voicevox`, '"キャラクター名" か スタイル ID（整数）で指定してください');
    }
  }
  if (dlg != null) {
    if (typeof dlg !== 'object') err('dialogue', '{ "lines": [...] } で指定してください');
    else {
      unknown(dlg, 'dialogue', 'dialogue');
      if (!Array.isArray(dlg.lines) || !dlg.lines.length) err('dialogue.lines', 'セリフの配列が必要です');
      if (dlg.credit != null && ![false, 'corner', 'end'].includes(dlg.credit)) err('dialogue.credit', '"end"（最後に少しだけ・既定）/ "corner"（ずっと右上に小さく）/ false（動画内に出さず説明欄に書く場合）');
      if (dlg.credits != null && typeof dlg.credits !== 'string' && !(Array.isArray(dlg.credits) && dlg.credits.every((x) => typeof x === 'string'))) err('dialogue.credits', 'クレジットに足す行の配列です（例 ["立ち絵：坂本アヒル"]）');
      if (dlg.creditSeconds != null && !(typeof dlg.creditSeconds === 'number' && dlg.creditSeconds > 0)) err('dialogue.creditSeconds', '最後にクレジットを出す秒数（数字）です');
      (dlg.lines || []).forEach((ln, i) => {
        const path = `dialogue.lines[${i}]`;
        unknown(ln, 'line', path);
        if (!p.speakers?.[ln.speaker]) err(`${path}.speaker`, `話者「${ln.speaker}」が speakers にありません`);
        if (typeof ln.text !== 'string' || !ln.text.trim()) err(`${path}.text`, 'セリフの文字が必要です');
        const id = ln.id ?? String(i + 1);
        if (ids.has(String(id)) && ln.id != null) err(`${path}.id`, `ID「${id}」が重複しています`);
        ids.add(String(id));
        if (ln.at != null && typeof ln.at !== 'number' && !REF_RE.test(String(ln.at))) err(`${path}.at`, '秒数か "@セリフID.end+0.5" のような参照で指定してください');
        if (ln.face != null && typeof ln.face !== 'string') err(`${path}.face`, '表情の名前（"smile" "surprise" など）で指定してください');
        if (ln.action != null && !(ln.action in PORTRAIT_ACTIONS)) err(`${path}.action`, `「${ln.action}」はありません（${Object.keys(PORTRAIT_ACTIONS).join(' / ')}）`);
        if (ln.react != null) {
          if (typeof ln.react !== 'object' || Array.isArray(ln.react)) err(`${path}.react`, '{ "話者ID": "表情" } か { "話者ID": { "face": "表情", "action": "jump" } } で指定してください');
          else for (const [who, r] of Object.entries(ln.react)) {
            if (!p.speakers?.[who]) err(`${path}.react.${who}`, `話者「${who}」が speakers にありません`);
            if (r && typeof r === 'object' && r.action != null && !(r.action in PORTRAIT_ACTIONS)) err(`${path}.react.${who}.action`, `「${r.action}」はありません（${Object.keys(PORTRAIT_ACTIONS).join(' / ')}）`);
          }
        }
      });
    }
  }
  // 参照を仮の数字に置き換える
  const hasDlg = !!dlg?.lines?.length;
  const q = { ...p };
  for (const [key, fields] of Object.entries(TIME_FIELDS)) {
    if (!Array.isArray(p[key])) continue;
    q[key] = p[key].map((it, i) => {
      let c = it;
      for (const f of fields) {
        const v = it?.[f];
        if (typeof v !== 'string') continue;
        const m = v.trim().match(REF_RE);
        if (!m) continue;
        if (!hasDlg) err(`${key}[${i}].${f}`, `時刻の参照「${v}」はセリフ（dialogue）があるときだけ使えます`);
        else if (!ids.has(m[1])) err(`${key}[${i}].${f}`, `セリフ「${m[1]}」がありません（${[...ids].join(' / ')}）`);
        c = { ...c, [f]: f === 'start' ? 0 : 100000 };
      }
      if (key === 'portraits' && Array.isArray(c.cues)) {
        c = { ...c, cues: c.cues.map((cu, j) => {
          if (typeof cu?.at !== 'string') return cu;
          const m = cu.at.trim().match(REF_RE);
          if (!m) return cu;
          if (!hasDlg) err(`${key}[${i}].cues[${j}].at`, `時刻の参照「${cu.at}」はセリフ（dialogue）があるときだけ使えます`);
          else if (!ids.has(m[1])) err(`${key}[${i}].cues[${j}].at`, `セリフ「${m[1]}」がありません`);
          return { ...cu, at: 0 };
        }) };
      }
      if (key === 'overlays' || key === 'audios') {
        if (typeof c.end === 'number') { if (typeof c.start === 'number' && c.end <= c.start) err(`${key}[${i}]`, 'end が start より前です'); c = { ...c }; delete c.end; }
      }
      return c;
    });
  }
  return q;
}

export function validateProject(p) {
  const errors = [], warnings = [];
  const err = (path, msg) => errors.push(`${path}: ${msg}`);
  const warn = (path, msg) => warnings.push(`${path}: ${msg}`);
  const list = (a) => a.join(' / ');
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  if (!p || typeof p !== 'object') return { errors: ['JSON がオブジェクトではありません'], warnings };
  const unknown = (obj, kind, path) => {
    for (const k of Object.keys(obj || {})) if (!KEYS[kind].includes(k)) warn(`${path}.${k}`, '知らない項目なので無視されます');
  };
  const enumOf = (v, opts, path) => { if (v != null && !opts.includes(v)) err(path, `「${v}」は使えません（${list(opts)}）`); };
  const num = (v, path, { min, max } = {}) => {
    if (v == null) return;
    if (!isNum(v)) return err(path, `数値で指定してください（今は ${JSON.stringify(v)}）`);
    if (min != null && v < min) warn(path, `${v} は小さすぎます（${min} 以上）`);
    if (max != null && v > max) warn(path, `${v} は大きすぎます（${max} 以下）`);
  };
  const color = (v, path) => {
    if (v == null) return;
    if (typeof v === 'string') {
      if (v.startsWith('gradient:') && !GRADIENTS[v.slice(9)]) err(path, `グラデーション「${v.slice(9)}」はありません（${list(Object.keys(GRADIENTS))}）`);
      return;
    }
    if (typeof v === 'object' && Array.isArray(v.colors)) return;
    err(path, '色は "#rrggbb"、"gradient:名前"、{ "colors": [...], "angle": 90 } のどれかで指定してください');
  };
  const timing = (it, path, end) => {
    num(it.start, `${path}.start`, { min: 0 });
    if (end != null && isNum(it.start) && isNum(end) && end <= it.start) err(path, `終わり（${end}）が始まり（${it.start}）より前です`);
  };
  const motion = (it, path, dur) => {
    if (it.to != null && typeof it.to !== 'object') err(`${path}.to`, 'オブジェクトで指定してください');
    if (it.to) for (const k of Object.keys(it.to)) if (!ANIM_PROPS.includes(k)) warn(`${path}.to.${k}`, `動かせる項目は ${list(ANIM_PROPS)} です`);
    enumOf(it.ease, Object.keys(EASINGS), `${path}.ease`);
    if (it.keys != null) {
      if (!Array.isArray(it.keys)) return err(`${path}.keys`, '配列で指定してください');
      it.keys.forEach((k, i) => {
        if (!isNum(k.t)) err(`${path}.keys[${i}].t`, 'キーの時刻 t（開始からの秒）が必要です');
        else if (dur != null && (k.t < 0 || k.t > dur + 1e-6)) warn(`${path}.keys[${i}].t`, `表示時間（0〜${dur.toFixed(2)}秒）の外です`);
        for (const key of Object.keys(k)) if (key !== 't' && key !== 'ease' && !ANIM_PROPS.includes(key)) warn(`${path}.keys[${i}].${key}`, `動かせる項目は ${list(ANIM_PROPS)} です`);
        enumOf(k.ease, Object.keys(EASINGS), `${path}.keys[${i}].ease`);
      });
    }
  };
  const media = p.media || {};
  const mediaRef = (id, path) => { if (!media[id]) err(path, `素材「${id}」が media にありません`); };
  const cutoutCheck = (c, path) => {
    if (!c) return;
    enumOf(c.mode, CUTOUT, `${path}.mode`);
    if (c.mode === 'object' && (!isNum(c.x) || !isNum(c.y))) warn(path, 'object（タップした物）は x, y（素材の中の位置 0〜1）を指定すると確実です');
  };

  unknown(p, 'top', 'project');
  p = checkDialogue(p, err, warn, unknown);
  num(p.width, 'width', { min: 16, max: 4096 });
  num(p.height, 'height', { min: 16, max: 4096 });
  if (p.fps != null && ![24, 25, 30, 50, 60].includes(p.fps)) warn('fps', '24 / 30 / 60 のどれかがおすすめです');

  for (const [id, m] of Object.entries(media)) {
    unknown(m, 'media', `media.${id}`);
    if (!m.name && !m.gen) err(`media.${id}`, 'name（ファイル名）か gen（かなでるで作る音）が必要です');
    if (m.lips != null && (!Array.isArray(m.lips) || m.lips.some((x) => !Array.isArray(x) || !isNum(x[0]) || !'aiueoN'.includes(x[1])))) err(`media.${id}.lips`, '[[秒, "a"|"i"|"u"|"e"|"o"|"N"], ...] の形で指定してください');
  }
  (p.portraits || []).forEach((x, i) => {
    const path = `portraits[${i}]`;
    unknown(x, 'portrait', path);
    if (!x.image && !x.builtin && !x.psd) err(path, 'psd（PSD の立ち絵の素材 ID）・image（立ち絵の画像の素材 ID）・builtin（組み込みキャラ）のどれかが必要です');
    if (x.image) mediaRef(x.image, `${path}.image`);
    if (x.psd) {
      mediaRef(x.psd, `${path}.psd`);
      const mm = media[x.psd];
      if (mm?.name && !/\.psd$/i.test(mm.name)) err(`${path}.psd`, `「${mm.name}」は PSD ではありません（.psd のファイルを指定してください）`);
      // PSD のとき mouth / blink / faces / parts はレイヤーの選び方（"フォルダ/選択肢" か { "フォルダ": "選択肢" }）
      const selOk = (v) => v == null || v === false || typeof v === 'string' || (typeof v === 'object' && !Array.isArray(v));
      for (const k of ['parts', 'blink']) if (!selOk(x[k])) err(`${path}.${k}`, '"フォルダ/選択肢" か { "フォルダ": "選択肢" } で指定してください');
      for (const k of ['mouth', 'faces']) {
        if (x[k] == null) continue;
        if (typeof x[k] !== 'object') { err(`${path}.${k}`, '{ "名前": "フォルダ/選択肢" または { "フォルダ": "選択肢" } } の形で指定してください'); continue; }
        for (const [kk, v] of Object.entries(x[k])) if (!selOk(v)) err(`${path}.${k}.${kk}`, '"フォルダ/選択肢" か { "フォルダ": "選択肢" } で指定してください');
      }
    } else if (x.blink) mediaRef(x.blink, `${path}.blink`);
    if (x.face != null && typeof x.face !== 'string') err(`${path}.face`, '表情の名前（"smile" など）で指定してください');
    if (x.pose != null && typeof x.pose !== 'string') err(`${path}.pose`, 'ポーズの名前（"point" など）で指定してください');
    if (x.crop != null && !(x.crop === 'face' || x.crop === 'bust' || (Array.isArray(x.crop) && x.crop.length === 4 && x.crop.every((v) => typeof v === 'number')))) err(`${path}.crop`, '"bust"（胸から上）・"face"（顔）・[x0, y0, x1, y1]（0〜1 の割合）のどれかで指定してください');
    if (x.crop != null && !x.psd) warn(`${path}.crop`, 'crop は PSD の立ち絵（psd）のときだけ使えます');
    if (x.flip != null && ![true, false, 'auto'].includes(x.flip)) err(`${path}.flip`, 'true（反転）・false（反転しない）・"auto"（向きに合わせて画面の真ん中を向く・既定）のどれかです');
    if (x.facing != null && !['left', 'right', 'front'].includes(x.facing)) err(`${path}.facing`, '"left"（絵が画面の左を向いている）・"right"・"front"（正面）のどれかです');
    if (x.poses != null && (typeof x.poses !== 'object' || Array.isArray(x.poses))) err(`${path}.poses`, '{ "ポーズ名": { "フォルダ": "選択肢" } } の形で指定してください');
    if (x.cues != null) {
      if (!Array.isArray(x.cues)) err(`${path}.cues`, '[{ "at": 秒, "face": "smile", "action": "jump" }, ...] の形で指定してください');
      else x.cues.forEach((c, j) => {
        const cp = `${path}.cues[${j}]`;
        if (typeof c?.at !== 'number' && !(typeof c?.at === 'string' && REF_RE.test(c.at))) err(`${cp}.at`, '秒数か "@セリフID" で指定してください');
        if (c?.action != null) enumOf(c.action, Object.keys(PORTRAIT_ACTIONS), `${cp}.action`);
        if (c?.face != null && typeof c.face !== 'string') err(`${cp}.face`, '表情の名前（"smile" など）で指定してください');
        if (c?.pose != null && typeof c.pose !== 'string') err(`${cp}.pose`, 'ポーズの名前（"point" など）で指定してください');
      });
    }
    if (x.mouth != null && !x.psd) {
      if (typeof x.mouth !== 'object') err(`${path}.mouth`, '{ "open": 素材ID, "half": 素材ID, "a": ..., "i": ... } の形で指定してください');
      else for (const [k, v] of Object.entries(x.mouth)) {
        if (!['open', 'half', 'closed', 'a', 'i', 'u', 'e', 'o'].includes(k)) warn(`${path}.mouth.${k}`, '口の形は open / half / closed / a / i / u / e / o です');
        else mediaRef(v, `${path}.mouth.${k}`);
      }
    }
    if (x.speaker && p.speakers && !p.speakers[x.speaker]) warn(`${path}.speaker`, `話者「${x.speaker}」が speakers にありません（口が動きません）`);
    if (!x.speaker) warn(`${path}.speaker`, 'speaker（話者 ID）がないと口が動きません');
    timing(x, path, x.end);
    num(x.x, `${path}.x`, { min: -0.5, max: 1.5 });
    num(x.y, `${path}.y`, { min: 0, max: 2 });
    num(x.h, `${path}.h`, { min: 0.05, max: 2 });
    num(x.dim, `${path}.dim`, { min: 0, max: 1 });
    enumOf(x.anim, PORTRAIT_ANIMS, `${path}.anim`);
    enumOf(x.talk, ['bounce', 'none'], `${path}.talk`);
    if (x.builtin && typeof x.builtin === 'object') {
      enumOf(x.builtin.accessory, BUILTIN_ACCESSORIES, `${path}.builtin.accessory`);
      if (x.builtin.color != null && !/^#[0-9a-f]{3,8}$/i.test(x.builtin.color)) err(`${path}.builtin.color`, '"#rrggbb" で指定してください');
    }
  });
  (p.clips || []).forEach((c, i) => {
    const path = `clips[${i}]`;
    unknown(c, 'clip', path);
    mediaRef(c.media, `${path}.media`);
    num(c.in, `${path}.in`, { min: 0 });
    if (isNum(c.in) && isNum(c.out) && c.out <= c.in) err(path, `out（${c.out}）は in（${c.in}）より後にしてください`);
    const d = media[c.media]?.duration;
    if (d && media[c.media]?.kind !== 'image' && isNum(c.out) && c.out > d + 0.05) warn(`${path}.out`, `素材の長さ（${d.toFixed(2)}秒）を超えています`);
    num(c.speed, `${path}.speed`, { min: 0.1, max: 8 });
    num(c.duck, `${path}.duck`, { min: 0.01, max: 0.99 });
    enumOf(c.fit, ['cover', 'contain'], `${path}.fit`);
    enumOf(c.fill, ['color', 'blur'], `${path}.fill`);
    enumOf(c.look, Object.keys(GRADES), `${path}.look`);
    num(c.lookAmount, `${path}.lookAmount`, { min: 0, max: 1 });
    if (c.filter) {
      num(c.filter.brightness, `${path}.filter.brightness`, { min: 0, max: 3 });
      num(c.filter.contrast, `${path}.filter.contrast`, { min: 0, max: 3 });
      num(c.filter.saturation, `${path}.filter.saturation`, { min: 0, max: 3 });
      num(c.filter.temp, `${path}.filter.temp`, { min: -1, max: 1 });
    }
    if (c.transition) enumOf(c.transition.type, Object.keys(TRANSITIONS), `${path}.transition.type`);
    cutoutCheck(c.cutout, `${path}.cutout`);
  });
  (p.texts || []).forEach((t, i) => {
    const path = `texts[${i}]`;
    unknown(t, 'text', path);
    if (typeof t.text !== 'string') err(`${path}.text`, '文字列で指定してください');
    timing(t, path, t.end);
    enumOf(t.style, Object.keys(TEXT_STYLES), `${path}.style`);
    enumOf(t.font, FONTS, `${path}.font`);
    enumOf(t.anim, ANIM_TEXT, `${path}.anim`);
    enumOf(t.exit, Object.keys(TEXT_EXITS), `${path}.exit`);
    enumOf(t.loop, Object.keys(TEXT_LOOPS), `${path}.loop`);
    enumOf(t.anchor, ['left', 'center', 'right'], `${path}.anchor`);
    enumOf(t.charOrder, Object.keys(CHAR_ORDERS), `${path}.charOrder`);
    num(t.charDelay, `${path}.charDelay`, { min: 0, max: 2 });
    num(t.charDur, `${path}.charDur`, { min: 0.05, max: 3 });
    num(t.spacing, `${path}.spacing`, { min: -0.3, max: 2 });
    num(t.lineHeight, `${path}.lineHeight`, { min: 0.6, max: 3 });
    if (t.karaoke != null && t.karaoke !== false && t.karaoke !== true) {
      if (typeof t.karaoke !== 'object') err(`${path}.karaoke`, 'true か { "color": "#ffe14d", "dur": 秒, "delay": 秒 } で指定してください');
      else { color(t.karaoke.color, `${path}.karaoke.color`); num(t.karaoke.dur, `${path}.karaoke.dur`, { min: 0.1 }); num(t.karaoke.delay, `${path}.karaoke.delay`, { min: 0 }); }
    }
    color(t.color, `${path}.color`);
    color(t.bg, `${path}.bg`);
    num(t.size, `${path}.size`, { min: 0.01, max: 0.5 });
    num(t.maxWidth, `${path}.maxWidth`, { min: 0.1, max: 1 });
    if (t.fit != null && t.fit !== true && t.fit !== false) num(t.fit, `${path}.fit`, { min: 0.3, max: 1 });
    motion(t, path, t.end - t.start);
  });
  (p.shapes || []).forEach((s, i) => {
    const path = `shapes[${i}]`;
    unknown(s, 'shape', path);
    enumOf(s.kind, Object.keys(SHAPES), `${path}.kind`);
    timing(s, path, s.end);
    enumOf(s.anim, ANIM_SHAPE, `${path}.anim`);
    enumOf(s.loop, LOOPS, `${path}.loop`);
    color(s.fill, `${path}.fill`);
    motion(s, path, s.end - s.start);
  });
  (p.overlays || []).forEach((o, i) => {
    const path = `overlays[${i}]`;
    unknown(o, 'overlay', path);
    mediaRef(o.media, `${path}.media`);
    num(o.start, `${path}.start`, { min: 0 });
    if (isNum(o.in) && isNum(o.out) && o.out <= o.in) err(path, `out（${o.out}）は in（${o.in}）より後にしてください`);
    enumOf(o.mask, ['none', 'round', 'circle'], `${path}.mask`);
    num(o.h, `${path}.h`, { min: 0.01, max: 10 });
    num(o.panX, `${path}.panX`, { min: -0.5, max: 0.5 });
    num(o.panY, `${path}.panY`, { min: -0.5, max: 0.5 });
    enumOf(o.anim, ANIM_SHAPE, `${path}.anim`);
    enumOf(o.loop, LOOPS, `${path}.loop`);
    cutoutCheck(o.cutout, `${path}.cutout`);
    const dur = isNum(o.in) && isNum(o.out) ? (o.out - o.in) / (o.speed || 1) : null;
    motion(o, path, dur);
  });
  (p.motions || []).forEach((m, i) => {
    const path = `motions[${i}]`;
    unknown(m, 'motion', path);
    const ref = String(m.ref ?? '').replace(/^#/, '');
    if (!/^\d{1,3}$/.test(ref) || +ref < 1 || +ref > MOTION_MAX) err(`${path}.ref`, `Motion Prompt の番号（1〜${MOTION_MAX}）で指定してください（今は ${JSON.stringify(m.ref)}）`);
    timing(m, path, m.end);
    enumOf(m.mode, ['loop', 'once', 'hold', 'still'], `${path}.mode`);
    if ((m.mode === 'hold' || m.mode === 'still') && !isNum(m.hold)) warn(`${path}.hold`, 'hold / still では止める位置（要素の中の秒）を hold に書いてください（省略時は1周の半分）');
    num(m.speed, `${path}.speed`, { min: 0.05, max: 10 });
    enumOf(m.anim, ANIM_SHAPE, `${path}.anim`);
    if (m.colors != null && typeof m.colors !== 'object') err(`${path}.colors`, '{ "パレットのキー": "#rrggbb" } の形で指定してください');
    motion(m, path, m.end - m.start);
  });
  (p.gens || []).forEach((g, i) => {
    const path = `gens[${i}]`;
    unknown(g, 'gen', path);
    enumOf(g.type, Object.keys(GENS), `${path}.type`);
    timing(g, path, g.end);
    enumOf(g.z, ['back', 'mid', 'top'], `${path}.z`);
    enumOf(g.blend, Object.keys(BLENDS), `${path}.blend`);
    if (typeof g.palette === 'string') enumOf(g.palette, Object.keys(PALETTES), `${path}.palette`);
    const def = GENS[g.type];
    if (def && g.params) for (const k of Object.keys(g.params)) if (!(k in def.defaults)) warn(`${path}.params.${k}`, `「${def.label}」にない項目です（${list(Object.keys(def.defaults))}）`);
    motion(g, path, g.end - g.start);
  });
  (p.effects || []).forEach((e, i) => {
    const path = `effects[${i}]`;
    unknown(e, 'effect', path);
    enumOf(e.type, Object.keys(EFFECTS), `${path}.type`);
    timing(e, path, e.end);
    num(e.intensity, `${path}.intensity`, { min: 0, max: 1 });
    if (e.beat != null) {
      if (typeof e.beat !== 'object' || !isNum(e.beat.bpm) || e.beat.bpm <= 0) err(`${path}.beat`, '{ "bpm": 120, "phase": 最初の拍の秒, "every": 何拍ごと } で指定してください');
      else { num(e.beat.phase, `${path}.beat.phase`); num(e.beat.every, `${path}.beat.every`, { min: 0.25, max: 16 }); }
    }
    // カメラワークは keys / to でズーム・移動・回転を動かす（書き方を間違えると画面が映らなくなるので確かめる）
    if (e.type === 'camera') motion(e, path, isNum(e.start) && isNum(e.end) ? e.end - e.start : null);
  });
  (p.audios || []).forEach((a, i) => {
    const path = `audios[${i}]`;
    unknown(a, 'audio', path);
    if (!a.sfx && !a.song && !a.compose) mediaRef(a.media, `${path}.media`);
    if (a.compose) {
      if (typeof a.compose !== 'object' || !a.compose.style) err(`${path}.compose`, '{ "style": "kawaii", "seconds": 30 または "@end", "seed": 1, "energy": 0.6 } で指定してください');
      else if (a.compose.seconds == null) err(`${path}.compose.seconds`, '曲の長さ（秒、または "@end"）が必要です');
      else if (typeof a.compose.seconds === 'string' && !REF_RE.test(a.compose.seconds)) err(`${path}.compose.seconds`, '秒数か "@end" で指定してください');
    }
    if (a.speaker && p.speakers && !p.speakers[a.speaker]) warn(`${path}.speaker`, `話者「${a.speaker}」が speakers にありません`);
    num(a.start, `${path}.start`, { min: 0 });
    num(a.volume, `${path}.volume`, { min: 0, max: 4 });
    num(a.duck, `${path}.duck`, { min: 0.01, max: 0.99 });
  });
  return { errors, warnings };
}
