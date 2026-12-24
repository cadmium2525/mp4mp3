/*
 * PSD 立ち絵の「口・目・表情」の割り当て（リグ）。
 * レイヤー名から、口パク用の口（あ・い・う・え・お・閉じ）、まばたき用の閉じた目、よく使う表情を自動で探す。
 * 立ち絵ごとに名前は違うので、合わないときは portraits の mouth / blink / faces / parts で上書きする。
 * （どれも「フォルダ名/選択肢名」の文字列か、{ "フォルダ名": "選択肢名" } の形）
 */
import { radioGroups } from './psd.js';

/** 表情の名前（dialogue の face と、組み込みキャラの表情に共通） */
export const FACES = ['normal', 'smile', 'happy', 'surprise', 'shock', 'angry', 'sad', 'cry', 'troubled', 'panic', 'smug', 'shy', 'doubt'];
/** ない表情は近いもので代用する */
export const FACE_FALLBACK = { shock: 'surprise', cry: 'sad', panic: 'troubled', doubt: 'smug', happy: 'smile', smile: 'happy', troubled: 'sad', sad: 'troubled' };
/** ポーズ（腕）の名前 */
export const POSES = ['normal', 'point', 'point_up', 'raise', 'banzai', 'think', 'mouth', 'fold', 'hips', 'mic', 'hush', 'chop', 'palm', 'hold'];

/**
 * よく使われる無料の立ち絵素材のための、手で合わせた割り当て（レイヤーの名前で見分ける）。
 * 名前で自動に探すより、口パク・表情がきれいに合う。
 */
export const PRESETS = [
  {
    id: 'ahiru-zundamon-v3',
    label: '坂本アヒル式ずんだもん V3.x（基本版・上向き版）',
    facing: 'left', // 顔と体が少し画面の左を向いている
    match: (g) => g('枝豆') && g('口')?.options.includes('むふ') && g('口')?.options.includes('ほあー') && g('目')?.options.includes('閉じ目'),
    rig: {
      parts: { 口: 'むふ', 目: g0('基本目', '普通目'), 眉: '基本眉', 顔色: 'ほっぺ基本', 枝豆: '枝豆通常', 左腕: '基本', 右腕: '基本' },
      mouth: { closed: { 口: 'むふ' }, a: { 口: 'ほあー' }, i: { 口: 'んえー' }, u: { 口: 'お' }, e: { 口: 'えへ' }, o: { 口: 'ほう' }, half: { 口: 'ほあ' }, open: { 口: 'ほあー' } },
      blink: { 目: '閉じ目' },
      faces: {
        smile: { 目: 'にっこり', 口: 'ほほえみ', 眉: '基本眉' },
        happy: { 目: '^^', 口: 'あは', 眉: '上がり眉', 枝豆: '枝豆立ち' },
        surprise: { 目: '〇〇', 口: 'お', 眉: '上がり眉', 枝豆: '枝豆立ち' },
        shock: { 目: '〇〇', 口: 'うわー', 眉: '困り眉', 顔色: '青ざめ', 枝豆: '枝豆立ち片折れ', '記号など/汗': true },
        angry: { 目: 'ジト目', 口: 'むくー', 眉: '怒り眉' },
        sad: { 目: '基本目', 口: 'うへえ', 眉: '困り眉', 枝豆: '枝豆萎え' },
        cry: { 目: '><', 口: 'うわー', 眉: '困り眉', 枝豆: '枝豆萎え', '記号など/涙': true },
        troubled: { 目: '基本目', 口: 'うへえ', 眉: '困り眉', '記号など/汗': true },
        panic: { 目: '><', 口: 'うわー', 眉: '困り眉', '記号など/汗多め': true },
        smug: { 目: 'ジト目', 口: 'にやり', 眉: '上がり眉' },
        shy: { 目: '細め目', 口: 'むふ', 眉: '困り眉', 顔色: '赤面' },
        doubt: { 目: 'ジト目', 口: 'んー', 眉: '基本眉' },
      },
      poses: {
        normal: { 左腕: '基本', 右腕: '基本' },
        hips: { 左腕: '腰', 右腕: '腰' },
        point: { 左腕: '基本', 右腕: '指差し横' },
        point_up: { 左腕: '基本', 右腕: '指差し上' },
        raise: { 左腕: '基本', 右腕: '手を挙げる' },
        banzai: { 左腕: '手を挙げる', 右腕: '手を挙げる' },
        think: { 左腕: 'あごに指', 右腕: '基本' },
        mouth: { 左腕: '口元', 右腕: '口元' },
        fold: { 左腕: '腕組み(右腕は非表示に)', 右腕: '(非表示)' },
        chop: { 左腕: '基本', 右腕: 'チョップ' },
        palm: { 左腕: '横', 右腕: '横' },
      },
    },
  },
  {
    id: 'ahiru-metan-2',
    label: '坂本アヒル式四国めたん 2.x',
    facing: 'left',
    match: (g, doc) => g('口')?.options.includes('わあー') && g('口')?.options.includes('ほほえみ') && doc.nodes.some((n) => /ツインドリル/.test(n.name)),
    rig: {
      parts: { 口: 'ほほえみ', 目: '目セット', '目セット/黒目': 'カメラ目線', 眉: 'ごきげん', 顔色: '普通2', 左腕: '普通', 右腕: '普通' },
      mouth: { closed: { 口: 'ほほえみ' }, a: { 口: 'わあー' }, i: { 口: 'いー' }, u: { 口: 'お' }, e: { 口: '▽' }, o: { 口: 'お' }, half: { 口: '▽' }, open: { 口: 'わあー' } },
      blink: { 目: '目閉じ' },
      faces: {
        smile: { 目: '目閉じ2', 口: 'ほほえみ', 眉: 'ごきげん' },
        happy: { 目: '目閉じ2', 口: '▽', 眉: 'ごきげん' },
        surprise: { 目: '○○', 口: 'お', 眉: 'ごきげん' },
        shock: { 目: '目セット', '目セット': '見開き白目', 口: 'わあー', 眉: 'こまり', 顔色: '青ざめ', '記号など/汗': true },
        angry: { 口: 'いー', 眉: 'おこ' },
        sad: { 口: 'む', 眉: 'こまり', '目セット/黒目': '目そらし' },
        cry: { 目: '><', 口: 'うえー', 眉: 'こまり', '記号など/涙': true },
        troubled: { 口: 'もむー', 眉: 'こまり', '記号など/汗': true },
        panic: { 目: 'ぐるぐる', 口: 'うえー', 眉: 'こまり', '記号など/汗': true },
        smug: { 口: 'にやり', 眉: 'ごきげん', '目セット/黒目': '目そらし' },
        shy: { 口: 'む', 眉: 'こまり', 顔色: '赤面', '目セット/黒目': '目そらし' },
        doubt: { 口: 'んー', 眉: 'ややおこ' },
      },
      poses: {
        normal: { 左腕: '普通', 右腕: '普通' },
        point: { 左腕: '普通', 右腕: '指差す' },
        palm: { 左腕: '普通', 右腕: '手をかざす' },
        think: { 左腕: '口元に指', 右腕: '普通' },
        mouth: { 左腕: '口元に指', 右腕: '普通' },
        mic: { 左腕: 'マイク', 右腕: '普通' },
        hush: { 左腕: 'ひそひそ', 右腕: '普通' },
        hold: { 左腕: '抱える', 右腕: '普通' },
        raise: { 左腕: '普通', 右腕: '手をかざす' },
      },
    },
  },
];
// 候補のうち PSD にあるほう（プリセットを作るときに、版によって名前が違うものに使う）
function g0(...names) { return { any: names }; }

// 同じ条件に合うものが複数あるときは、素直な名前（数字・矢印・記号が少なく短い）を選ぶ
const plainness = (o) => (/[0-9０-９]/.test(o) ? 10 : 0) + (/[→←↑↓]/.test(o) ? 20 : 0) + (/[()（）]/.test(o) ? 5 : 0) + [...o].length;
const pick = (opts, tests, avoid = []) => {
  for (const t of tests) {
    const hits = opts.filter((o) => !avoid.includes(o) && (typeof t === 'string' ? o === t : t.test(o)));
    if (hits.length) return hits.sort((a, b) => plainness(a) - plainness(b))[0];
  }
  return null;
};

/** 名前に合うフォルダ（選択肢がいちばん多いもの） */
function groupLike(groups, re, not = null) {
  const list = groups.filter((g) => re.test(g.folder) && !(not && not.test(g.folder)));
  return list.sort((a, b) => b.options.length - a.options.length)[0] || null;
}

/**
 * 自動の割り当て → { parts, mouth: { closed, a, i, u, e, o, open, half }, blink, faces: { smile: {...} }, notes: [] }
 * 値はすべて { "フォルダの道すじ": "選択肢" } の形
 */
export function autoRig(doc) {
  const groups = radioGroups(doc);
  const notes = [];
  const rig = { parts: {}, mouth: {}, blink: null, faces: {}, notes, faceFolders: [] };
  const sel = (g, o) => (g && o ? { [g.path]: o } : null);

  // 口
  const mouthG = groupLike(groups, /口/);
  if (mouthG) {
    const o = mouthG.options;
    const closed = pick(o, [/^む/, /閉/, /^ん$/, /^ん/, /むふ/, /一文字/, /^へ/, /ほほえみ|微笑|にっこり|にこ/, /^ふ/, /む/]) || mouthG.current;
    const avoid = [closed];
    const a = pick(o, [/ほあー/, /^あ$/, /あー/, /わー|わあ/, /あ/, /開/, /ほあ/, /お/], avoid);
    const i = pick(o, [/^い$/, /いー/, /い/, /^え$/, /えー/, /え/, /にっ/], avoid);
    const u = pick(o, [/^う$/, /うー/, /う/, /ゆ/, /ほー/, /^ほ$/, /^お$/, /お/], avoid);
    const e = pick(o, [/^え$/, /えー/, /え/, /^い$/, /い/], avoid);
    const ov = pick(o, [/^お$/, /おー/, /お/, /ほー/, /^ほ/], avoid);
    const half = pick(o, [/^ほあ$/, /ほあ(?!ー)/, /^え/, /^い/], avoid) || i || u;
    rig.mouth = Object.fromEntries(Object.entries({ closed, a: a || ov, i: i || half, u: u || ov || half, e: e || i || half, o: ov || a, open: a || ov, half: half || a }).filter(([, v]) => v).map(([k, v]) => [k, sel(mouthG, v)]));
    if (closed) rig.parts[mouthG.path] = closed;
    if (!a && !ov) notes.push(`口（${mouthG.path}）の中に、開いた口らしい名前が見つかりません（${o.join(' / ')}）`);
  } else notes.push('口のフォルダ（名前に「口」）が見つかりません。mouth を手で指定してください');

  // 目（眉・目線・目元などは除く）
  const eyeG = groupLike(groups, /目/, /眉|線|元|まぶた/);
  if (eyeG) {
    const o = eyeG.options;
    const closed = pick(o, [/目閉じ|閉じ目/, /閉/, /つむ|瞑/, /UU|uu|ーー|－－/, /にっこり|にこ|笑/]);
    if (closed) rig.blink = sel(eyeG, closed);
    else notes.push(`目（${eyeG.path}）の中に、閉じた目らしい名前が見つかりません（${o.join(' / ')}）`);
    const normal = pick(o, [/普通|基本|通常|ノーマル|デフォ/, /^目$/]) || eyeG.current;
    if (normal) rig.parts[eyeG.path] = normal;
  } else notes.push('目のフォルダ（名前に「目」）が見つかりません。blink を手で指定してください');

  // 表情：目・眉・口・顔色から、名前で探す
  const browG = groupLike(groups, /眉/);
  const cheekG = groupLike(groups, /顔色|頬|ほほ|赤面|顔/);
  rig.faceFolders = [eyeG?.path, mouthG?.path, browG?.path].filter(Boolean);
  // ふだんの眉：最初に表示されている眉が怒り・困りなら、ふつうの眉にする
  if (browG && /怒|おこ|困|こまり|悲|下が/.test(browG.current || '')) {
    const b = pick(browG.options, [/^基本眉$|^普通眉$|^通常眉$/, /基本|普通|通常|ごきげん|ノーマル/]);
    if (b) rig.parts[browG.path] = b;
  }
  rig.eyePath = eyeG?.path || null;
  // ポーズ：腕のフォルダの選択肢の名前から
  const armGs = groups.filter((x) => /腕|手/.test(x.folder) && !/口|目|眉/.test(x.folder));
  if (armGs.length) {
    const neutral = {};
    for (const g of armGs) { const a = pick(g.options, [/^基本$|^普通$|^通常$/, /基本|普通|通常|下げ|おろ/]) || g.current; if (a) neutral[g.path] = a; }
    const pose = (tests) => {
      for (const g of armGs) {
        const o = pick(g.options, tests);
        if (o) return { ...neutral, [g.path]: o };
      }
      return null;
    };
    const poses = {
      normal: neutral,
      point: pose([/指差し横|指差す|指さす|指差し(?!上)/, /指差|指さ|ゆび/]),
      point_up: pose([/指差し上|上を指/]),
      raise: pose([/手を挙げ|挙げ|あげ|上げ/]),
      think: pose([/あご|顎|考え/, /口元に指/]),
      mouth: pose([/口元/]),
      fold: pose([/腕組/]),
      hips: pose([/腰/]),
      mic: pose([/マイク/]),
      hush: pose([/ひそひそ|内緒|ないしょ/]),
      chop: pose([/チョップ/]),
      palm: pose([/かざす|横/]),
      hold: pose([/抱え|持つ/]),
    };
    rig.poses = Object.fromEntries(Object.entries(poses).filter(([, v]) => v && Object.keys(v).length));
  }
  // 腕：最初の表示がポーズ（マイク・指差しなど）なら、ふつうの腕にする（ポーズは parts や cues で選ぶ）
  for (const g of groups.filter((x) => /腕/.test(x.folder))) {
    if (/^(基本|普通|通常|下げ|おろす|ノーマル)/.test(g.current || '')) continue;
    const a = pick(g.options, [/^基本$|^普通$|^通常$/, /基本|普通|通常|下げ|おろ/]);
    if (a) rig.parts[g.path] = a;
  }
  const face = (spec) => {
    const out = {};
    for (const [g, tests] of [[eyeG, spec.eye], [browG, spec.brow], [mouthG, spec.mouth], [cheekG, spec.cheek]]) {
      if (!g || !tests) continue;
      const o = pick(g.options, tests);
      if (o) out[g.path] = o;
    }
    return Object.keys(out).length ? out : null;
  };
  const specs = {
    smile: { eye: [/にっこり|にこ|笑|UU|uu|\^\^/], mouth: [/ほほえみ|微笑|にっこり|にこ|笑/, /^む/], brow: [/普通|基本|上|ごきげん/] },
    happy: { eye: [/にっこり|にこ|笑|UU|uu|キラ|\^\^/], mouth: [/あは|わー|わあ|笑|ほあー/, /あ/], brow: [/上|普通|基本|ごきげん/] },
    surprise: { eye: [/見開|驚|びっくり|〇|○|丸|点/], mouth: [/^お$|おー|ほー|ほあー/, /お|あ/], brow: [/上|驚|びっくり/] },
    shock: { eye: [/〇|○|見開|白目/], mouth: [/うわ|わー|わあ|ほあー/], brow: [/困|こまり|下|八/], cheek: [/青/] },
    angry: { eye: [/ジト|怒|半目|鋭/], mouth: [/いー|へ|むー|むっ|むく|怒/, /む/], brow: [/怒|つり|おこ/] },
    sad: { eye: [/涙|悲|うる|泣/, /伏|下|そら/], mouth: [/へ|むー|悲|うへ/, /む/], brow: [/困|こまり|下|悲|八/] },
    cry: { eye: [/><|＞＜|泣|涙/], mouth: [/うわ|うえ|わー|へ/], brow: [/困|こまり|下|悲|八/] },
    troubled: { eye: [/困|汗|伏/, /普通|基本/], mouth: [/へ|むー|もむ|ぐぬ|困|うへ/, /む/], brow: [/困|こまり|下|八/] },
    panic: { eye: [/ぐるぐる|><|＞＜|@/], mouth: [/うわ|うえ|わー|へ/], brow: [/困|こまり|下|八/] },
    smug: { eye: [/ジト|半目|ドヤ/], mouth: [/ドヤ|にや|ニヤ|ほほえみ/, /む/], brow: [/上|ドヤ|普通|ごきげん/] },
    shy: { eye: [/伏|照|そら|なごみ/, /にっこり/], mouth: [/ほほえみ|む/], cheek: [/赤|照|紅|ぽ/] },
    doubt: { eye: [/ジト|半目/], mouth: [/んー|^ん$|へ|む/], brow: [/ややおこ|上|普通|基本/] },
  };
  for (const [name, spec] of Object.entries(specs)) {
    const f = face(spec);
    if (f) rig.faces[name] = f;
  }

  // 手で合わせた割り当て（プリセット）があれば、それを優先する
  const byFolder = (name) => groups.find((x) => x.folder === name || x.path === name || x.path.endsWith('/' + name)) || null;
  const preset = PRESETS.find((pr) => { try { return pr.match(byFolder, doc); } catch { return false; } });
  if (preset) {
    const fix = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).map(([k, o]) => {
      if (o && typeof o === 'object' && o.any) o = o.any.find((x) => byFolder(k)?.options.includes(x)) || o.any[0];
      return [k, o];
    })) : v);
    rig.preset = preset.id;
    rig.facing = preset.facing || null;
    rig.parts = fix(preset.rig.parts);
    rig.mouth = Object.fromEntries(Object.entries(preset.rig.mouth).map(([k, v]) => [k, fix(v)]));
    rig.blink = fix(preset.rig.blink);
    rig.faces = Object.fromEntries(Object.entries(preset.rig.faces).map(([k, v]) => [k, fix(v)]));
    rig.poses = Object.fromEntries(Object.entries(preset.rig.poses).map(([k, v]) => [k, fix(v)]));
    rig.notes = notes.splice(0);
  }
  return rig;
}

/** 表情の選び方（なければ近い表情で代用） */
export function faceSel(rig, face) {
  if (!face || face === 'normal') return null;
  return rig.faces[face] || rig.faces[FACE_FALLBACK[face]] || null;
}

/** その表情で目が特別な形か（まばたきしないほうがよい） */
export function faceKeepsEyes(rig, sel) {
  if (!sel || !rig.eyePath) return false;
  const eye = Object.entries(sel).find(([k]) => k === rig.eyePath || k.endsWith('/' + rig.eyePath) || rig.eyePath.endsWith('/' + k) || k === rig.eyePath.split('/').pop());
  return !!eye && eye[1] !== rig.parts[rig.eyePath] && eye[1] !== rig.parts[eye[0]];
}

/** "口/ほあー" や { "口": "ほあー" } を { 道すじ: 選択肢 } にそろえる */
export function asSel(v) {
  if (!v) return null;
  if (typeof v === 'string') {
    const i = v.lastIndexOf('/');
    return i > 0 ? { [v.slice(0, i)]: v.slice(i + 1) } : { [v]: true };
  }
  return v;
}

/**
 * 立ち絵（portrait）の指定と自動の割り当てを合わせる。
 * p.rig === false なら自動の割り当てを使わない
 */
export function rigFor(doc, p) {
  const auto = p.rig === false ? { parts: {}, mouth: {}, blink: null, faces: {}, poses: {}, faceFolders: autoRig(doc).faceFolders } : autoRig(doc);
  const mouth = { ...auto.mouth };
  for (const [k, v] of Object.entries(p.mouth || {})) mouth[k] = asSel(v);
  const faces = { ...auto.faces };
  for (const [k, v] of Object.entries(p.faces || {})) faces[k] = asSel(v);
  const poses = { ...(auto.poses || {}) };
  for (const [k, v] of Object.entries(p.poses || {})) poses[k] = asSel(v);
  return {
    parts: { ...auto.parts, ...(asSel(p.parts) || {}) },
    mouth,
    blink: p.blink !== undefined ? asSel(p.blink) : auto.blink,
    faces,
    poses,
    notes: auto.notes || [],
    faceFolders: auto.faceFolders || [],
    eyePath: auto.eyePath || null,
    preset: auto.preset || null,
    facing: p.facing || auto.facing || null,
  };
}

/** 口の形 v（a i u e o / N）の選び方。なければ近いもので代用 */
export function mouthSel(rig, v) {
  if (!v || v === 'N') return null;
  const m = rig.mouth;
  return m[v] || (v === 'i' || v === 'u' || v === 'e' ? m.half || m.open : m.open || m.half) || m.a || null;
}
