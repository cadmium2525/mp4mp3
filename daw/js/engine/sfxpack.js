/* 動画用の効果音。録音素材は使わず、既存のレイヤー形式だけで組み立てる。 */
export const packCategories = [
  { id: 'caption', label: '字幕・実況' },
  { id: 'reaction', label: 'リアクション' },
  { id: 'foley', label: '小道具・動作' },
  { id: 'nature', label: '自然・風景' },
  { id: 'battle', label: '冒険・バトル' },
  { id: 'edit', label: '映像・切り替え' },
];

export const pack = {};

// 各レシピは秒・Hz で記述。開始位置、カーブ、共鳴の減衰時間も一緒に伸縮する。
function add(cat, id, label, tags, room, recipe) {
  pack[id] = { cat, label, tags, make(o, r) {
    const layers = [];
    const time = o.length || 1;
    const pitch = 2 ** ((o.pitch || 0) / 12) * (0.985 + r() * 0.03);
    const color = 2 ** (o.tone || 0);
    const attack = ((o.punch ?? 0.5) - 0.5) * 16;
    const scale = (value, factor) => Array.isArray(value)
      ? value.map(([t, v]) => [t * time, v * factor]) : value * factor;
    function layer(src, at, duration, gain, options) {
      const { amp, pan = 0, ...rest } = options;
      const d = duration * time;
      layers.push({ src, at: at * time, gain, pan: scale(pan, 1),
        amp: amp ? scale(amp, 1) : { a: Math.min(0.002, d / 10), d }, ...rest });
    }
    // 音程のある層、帯域を絞った摩擦音、短い打音、物体の共鳴。
    function tone(at, dur, hz, gain = 0, opts = {}) {
      const { src = 'sine', fm, ...rest } = opts;
      if (fm) rest.fm = { ...fm, index: scale(fm.index, 1) };
      layer(src, at, dur, gain, { freq: scale(hz, pitch), lp: 4600 * color, ...rest });
    }
    function air(at, dur, hz, gain, opts = {}) {
      const { src = 'noise', q = 0.85, ...rest } = opts;
      layer(src, at, dur, gain, { filter: { type: 'bp', freq: scale(hz, pitch * color), q }, width: 0.36, ...rest });
    }
    function tap(at, hz, gain = -6, dur = 0.035, pan = 0) {
      air(at, dur, hz, gain + attack, { pan, q: 1.2, width: 0.08 });
    }
    function ring(at, dur, hz, gain, ratios, pan = 0) {
      const modes = ratios.map((ratio, i) => [ratio, dur / (4 + 2 * i), 1 / (1 + i * 1.6)]);
      layer('modal', at, dur, gain, { freq: hz * pitch, modes, pan, lp: 5800 * color,
        amp: [[0, 0], [0.001, 1], [dur * 0.7, 1], [dur, 0]] });
    }
    recipe({ tone, air, tap, ring, r });
    const space = o.space ?? room;
    const fx = space > 0.01 ? [{ type: 'reverb', size: 0.5 + space, decay: 0.25 + space * 1.55, mix: space * 0.46, predelay: 0.009 }] : [];
    // 持続する高音や背景音は、台詞に重ねやすい音量に抑える。
    const soft = cat === 'nature' || ['censor', 'awkward', 'skid'].includes(id);
    return { layers, fx, loudCap: soft ? -17 : -13 };
  } };
}

const wood = [1, 2.71, 5.12, 8.45];
const steel = [1, 1.47, 2.32, 3.87, 5.31];
const glass = [1, 2.36, 3.94, 5.08];
const swell = (d, peak = 0.5) => [[0, 0], [d * peak, 1], [d, 0]];

// 字幕はセリフの邪魔にならないよう、頭を明瞭にして余韻を短くする。
add('caption', 'stamp', 'ハンコ（バンッ）', '判子 決定 強調 テロップ', 0.08, ({ tap, ring, tone }) => {
  tap(0, 1950, 1, 0.055);
  ring(0.003, 0.14, 325, -3, wood);
  tone(0, 0.19, [[0, 220], [0.035, 92]], -2);
  tap(0.055, 850, -12);
});
add('caption', 'marker', '蛍光ペン', 'マーカー 線 引く 書く 注目', 0, ({ tap, air }) => {
  tap(0, 1550, -5);
  air(0.012, 0.29, [[0, 900], [0.19, 2400], [0.29, 1600]], 0, {
    amp: [[0, 0], [0.02, 1], [0.22, 0.65], [0.26, 1], [0.29, 0]], pan: [[0, -0.4], [0.29, 0.4]], q: 2 });
  air(0.03, 0.24, 4800, -9, { src: 'crackle', density: 850, grain: 0.004, amp: swell(0.24) });
});
add('caption', 'pin', 'ピン留め', '地図 場所 ポイント チェック', 0.09, ({ tone, tap, ring }) => {
  tap(0, 4400, -2);
  tone(0, 0.09, [[0, 1550], [0.024, 650]]);
  ring(0.045, 0.32, 1240, -6, glass);
});
add('caption', 'chatIn', '吹き出し（受信）', '会話 メッセージ 通知 ライン', 0, ({ tone, tap }) => {
  tap(0, 1850, -5);
  tone(0, 0.105, [[0, 380], [0.04, 745]]);
  tone(0.065, 0.19, [[0, 600], [0.037, 980]], -3, { src: 'tri' });
});
add('caption', 'chatOut', '送信（スッ）', '会話 メッセージ メール', 0, ({ air, tap, tone }) => {
  air(0, 0.18, [[0, 750], [0.18, 4700]], 0, { amp: swell(0.18, 0.68) });
  tone(0.03, 0.14, [[0, 450], [0.14, 1350]], -12, { amp: swell(0.14) });
  tap(0.145, 3600, -3);
});
add('caption', 'counter', '数字カウント', '得点 集計 スコア ランキング', 0.04, ({ ring, tap }) => {
  for (let i = 0; i < 9; i++) {
    const t = i * 0.038 + i * i * 0.003;
    tap(t, 3250, -6, 0.02);
    ring(t, i === 8 ? 0.31 : 0.056, 560 + i * 66, i === 8 ? 0 : -5, wood);
  }
});
add('caption', 'censor', '伏せ字（ピー）', '規制 放送禁止 モザイク NG ビープ', 0, ({ tone, tap }) => {
  tap(0, 3350, -8);
  tone(0, 0.48, 985, 0, { amp: [[0, 0], [0.006, 1], [0.47, 1], [0.48, 0]] });
  tap(0.47, 2100, -9);
});
add('caption', 'reveal', '答え（パカッ）', 'クイズ 発表 結果 オープン', 0.15, ({ ring, tap, air }) => {
  ring(0, 0.11, 470, -2, wood);
  air(0.01, 0.11, 2450, -3, { amp: swell(0.11) });
  tap(0.112, 3200, 2);
  ring(0.114, 0.34, 850, 0, wood);
  ring(0.12, 0.42, 1710, -10, glass);
});

add('reaction', 'question', '疑問（ん？）', 'はてな 質問 なぜ', 0.06, ({ tone, tap }) => {
  tap(0, 1500);
  tone(0, 0.33, [[0, 490], [0.09, 375], [0.22, 820], [0.33, 840]], 0,
    { src: 'tri', amp: [[0, 0], [0.025, 0.7], [0.2, 1], [0.33, 0]] });
});
add('reaction', 'awkward', '気まずい間（コロコロ）', '沈黙 しーん 虫 すべる', 0.16, ({ tone, tap }) => {
  for (const t of [0, 0.63]) for (let i = 0; i < 5; i++) {
    const at = t + i * 0.045;
    tone(at, 0.036, [[0, 2850], [0.03, 3380]], -6, { amp: swell(0.036), pan: t ? 0.28 : -0.28 });
    tap(at, 4100, -14, 0.017);
  }
});
add('reaction', 'deflate', '空気が抜ける', '失敗 風船 がっかり 脱力', 0, ({ tone, air, tap }) => {
  tap(0, 3600, 0);
  const amp = swell(0.95, 0.09);
  tone(0, 0.95, [[0, 650], [0.34, 245], [0.95, 58]], -4, { src: 'saw', vibrato: { rate: 21, depth: 2.8 }, amp });
  air(0, 0.95, [[0, 4700], [0.95, 650]], -2, { amp });
});
add('reaction', 'skid', '急ブレーキ', '停止 ストップ キキッ ツッコミ', 0.1, ({ air, tone, tap }) => {
  const freq = [[0, 940], [0.09, 1850], [0.3, 1320], [0.44, 490]], amp = swell(0.44, 0.22);
  air(0, 0.44, freq, 1, { amp, q: 3 });
  tone(0, 0.44, freq, -10, { amp, src: 'tri', vibrato: { rate: 32, depth: 0.5 } });
  tap(0.4, 1200, -4);
});
add('reaction', 'wobble', '目が回る', '混乱 めまい ふらふら', 0.12, ({ tone, tap }) => {
  tap(0, 2700, 0);
  tone(0, 0.79, [[0, 910], [0.79, 510]], 0, { vibrato: { rate: 6, depth: 5 }, amp: swell(0.79, 0.06), pan: [[0, -0.35], [0.38, 0.35], [0.79, 0]] });
});
add('reaction', 'bonk', 'おでこにコツン', 'ツッコミ 叩く 失敗', 0.1, ({ ring, tone, tap }) => {
  tap(0, 1100, 3, 0.048);
  ring(0, 0.21, 380, -2, wood);
  tone(0.009, 0.48, [[0, 620], [0.04, 245]], -4, { src: 'tri', wobble: { rate: 13, depth: 3 } });
});
add('reaction', 'tumble', '転がる缶', '空き缶 落下 失敗 カラカラ', 0.19, ({ ring, tap, r }) => {
  let at = 0;
  for (let i = 0; i < 10; i++) {
    const pan = i * 0.08 - 0.36;
    ring(at, 0.26, 535 + r() * 105, -i * 1.35, steel, pan);
    tap(at, 2850, -i * 1.55, 0.045, pan);
    at += 0.24 * 0.76 ** i;
  }
});
add('reaction', 'panic', '焦り（アワワ）', '慌てる 急ぐ 焦る', 0.05, ({ tone, tap, r }) => {
  for (let i = 0; i < 8; i++) {
    const at = 0.1 * i - 0.004 * i * i;
    tap(at, 2500, -10);
    tone(at, 0.12, [[0, 320 + 60 * i], [0.046, 740 + r() * 400]], -2, { src: 'tri' });
  }
});

add('foley', 'keys', '鍵の束', 'カギ 金属 ジャラジャラ', 0.14, ({ tap, ring, r }) => {
  for (let i = 0; i < 12; i++) {
    const at = (i < 6 ? 0 : 0.24) + (i % 6) * 0.021 + r() * 0.01;
    tap(at, 5700, -4);
    ring(at, 0.29, 1260 + r() * 1700, -r() * 9, steel, r() - 0.5);
  }
});
add('foley', 'zipper', 'ファスナー', 'チャック 鞄 バッグ ジッパー', 0.03, ({ air, tap, ring }) => {
  air(0, 0.42, [[0, 1350], [0.24, 3550], [0.42, 1750]], -4, { amp: swell(0.42) });
  for (let i = 0; i < 30; i++) tap(i * 0.014 + Math.sin(i * 0.21) * 0.026, 2200, -1, 0.023);
  ring(0.424, 0.11, 930, -5, steel);
});
add('foley', 'latch', 'ドアを閉める', '扉 玄関 ガチャ バタン', 0.21, ({ tap, ring, tone, air }) => {
  air(0, 0.19, 475, -2, { amp: swell(0.19, 0.78) });
  tap(0.156, 2550, 0);
  ring(0.16, 0.098, 780, -6, steel);
  tone(0.184, 0.37, [[0, 156], [0.055, 69]], 0);
  ring(0.19, 0.24, 195, -4, wood);
  ring(0.19, 0.18, 396, -5, wood);
  tap(0.235, 1100, 1);
});
add('foley', 'mug', 'カップを置く', '食器 コップ 陶器 テーブル カフェ', 0.13, ({ ring, tap }) => {
  tap(0, 1850, 1);
  ring(0, 0.12, 228, 0, wood);
  ring(0.003, 0.43, 1150, -5, glass);
  ring(0.034, 0.23, 1280, -11, glass);
});
add('foley', 'soda', '炭酸を開ける', '飲み物 缶 ビール プシュ 泡', 0.06, ({ ring, air, tap }) => {
  ring(0, 0.09, 1190, -5, steel);
  tap(0.097, 3100, 2);
  ring(0.102, 0.19, 650, -3, steel);
  air(0.105, 0.68, [[0, 5900], [0.68, 3100]], -2);
  air(0.13, 1.05, 4300, -5, { src: 'crackle', grain: 0.002, density: 620, width: 0.7, amp: swell(1.05, 0.07) });
});
add('foley', 'pour', '水を注ぐ', '飲み物 グラス 料理 液体 とくとく', 0.1, ({ air, tone, tap, r }) => {
  air(0, 1.37, [[0, 720], [1.37, 2300]], -3, { amp: [[0, 0], [0.11, 1], [1.16, 0.83], [1.37, 0]] });
  for (let i = 0; i < 32; i++) {
    const at = i * 0.041 + r() * 0.034, hz = 210 + 260 * at + 480 * r();
    tone(at, 0.12, [[0, hz], [0.053, hz * 1.65]], -7 - r() * 8, { pan: r() * 0.6 - 0.3 });
    tap(at, 2500, -9);
  }
});
add('foley', 'scissors', 'ハサミ', '切る カット 文房具 チョキ', 0.04, ({ tap, air, ring }) => {
  for (const at of [0, 0.26]) {
    air(at, 0.115, [[0, 1900], [0.115, 6700]], 0, { amp: swell(0.115, 0.68) });
    tap(at + 0.11, 2600, 3);
    ring(at + 0.11, 0.084, 1450, -6, steel);
  }
});
add('foley', 'cashier', 'レジ（お会計）', 'お金 購入 買い物 チャリン 売上', 0.16, ({ ring, tap, air, r }) => {
  tap(0, 1200, 3, 0.065);
  air(0.025, 0.29, 830, -1, { src: 'crackle', density: 240, grain: 0.01, amp: swell(0.29) });
  for (let i = 0; i < 5; i++) ring(0.08 + i * 0.041, 0.15, 790 + r() * 530, -8, steel);
  ring(0.254, 0.9, 1420, -1, glass);
  tap(0.26, 2400, -2);
});

// 短い映像に敷く背景音。左右に広げ、両端をフェードする。
add('nature', 'surf', '浜辺の波', '海 波音 ビーチ 水 夏 環境音', 0.09, ({ air, tap }) => {
  for (const at of [0, 2.08]) {
    air(at, 3.1, [[0, 160], [1.1, 510], [3.1, 145]], 2, { src: 'pink', amp: swell(3.1, 0.34), width: 0.68 });
    air(at + 0.63, 2.34, [[0, 980], [0.53, 3100], [2.34, 820]], -12, { amp: swell(2.34, 0.22), width: 0.76 });
    tap(at + 1.08, 650, -15, 0.45);
  }
});
add('nature', 'campfire', '焚き火', '炎 火 キャンプ たきび パチパチ 環境音', 0, ({ air, tap, r }) => {
  const amp = [[0, 0], [0.26, 1], [1.9, 0.66], [3.7, 1], [4.2, 0]];
  air(0, 4.2, 245, 1, { src: 'pink', amp, width: 0.6 });
  air(0, 4.2, 2300, -8, { src: 'crackle', grain: 0.003, density: 74, amp, width: 0.75 });
  for (let i = 0; i < 18; i++) tap(0.18 + r() * 3.77, 610 + r() * 3000, -4 - r() * 9, 0.024 + r() * 0.038, r() - 0.5);
});
add('nature', 'thunder', '遠雷', '雷 雨 嵐 ゴロゴロ 天気 環境音', 0.48, ({ air, tap, tone, r }) => {
  tap(0, 1200, -4, 0.29);
  air(0.14, 1.65, 470, 3, { src: 'pink', amp: swell(1.65, 0.09) });
  air(0, 1.35, [[0, 1100], [0.42, 160]], 2, { src: 'pink' });
  for (let i = 0; i < 6; i++) {
    const at = i * 0.34;
    air(at, 1.65, 90 + r() * 125, 6 - i * 1.6, { src: 'pink', amp: swell(1.65, 0.13), width: 0.6 });
    tone(at, 1.34, [[0, 65 + r() * 34], [1.34, 35]], -12 - i * 2);
  }
});
add('nature', 'birds', '朝の小鳥', 'さえずり 森 鳥 公園 春 環境音', 0.27, ({ tone, tap, r }) => {
  for (const [at, pan, base] of [[0, -0.43, 1850], [0.96, 0.47, 2320], [2.15, -0.32, 1710]]) {
    for (let i = 0; i < 3; i++) {
      const t = at + i * 0.162, f = base * (0.92 + r() * 0.16);
      tone(t, 0.146, [[0, f], [0.046, f * 1.54], [0.146, f * (i === 2 ? 0.77 : 1.15)]], -i * 2,
        { pan, amp: swell(0.146, 0.28), vibrato: { rate: 38, depth: 0.4 } });
      tap(t, f, -15, 0.042, pan);
    }
  }
});
add('nature', 'brook', '小川', 'せせらぎ 水 川 渓流 環境音', 0.06, ({ air, tone, tap, r }) => {
  const amp = [[0, 0], [0.24, 1], [3.68, 0.9], [4, 0]];
  air(0, 4, 1260, -3, { src: 'pink', width: 0.78, amp });
  air(0, 4, 4550, -17, { width: 0.67, amp });
  for (let i = 0; i < 68; i++) {
    const at = 0.21 + r() * 3.5, f = 420 + r() * 1250, pan = r() * 1.5 - 0.75;
    tone(at, 0.089, [[0, f], [0.07, f * 1.43]], -15 - r() * 10, { pan });
    tap(at, f, -14, 0.09, pan);
  }
});
add('nature', 'snowStep', '雪を踏む', '足音 冬 歩く ざくざく', 0.05, ({ air, tap, tone }) => {
  for (const at of [0, 0.57]) {
    const pan = at ? 0.23 : -0.23;
    tap(at, 460, 2, 0.16, pan);
    air(at, 0.36, [[0, 530], [0.18, 2600], [0.36, 1200]], 0, { src: 'crackle', density: 780, grain: 0.006, pan, amp: swell(0.36, 0.32) });
    tone(at, 0.19, [[0, 138], [0.06, 63]], -11, { pan });
  }
});
add('nature', 'leaves', '木の葉のざわめき', '風 森 草 秋 葉っぱ 環境音', 0, ({ air, tap, r }) => {
  air(0, 3.4, [[0, 420], [1.4, 1900], [3.4, 580]], 0, { src: 'pink', amp: swell(3.4, 0.41), width: 0.75 });
  for (let i = 0; i < 15; i++) {
    const at = 0.18 + r() * 2.55, pan = r() * 1.5 - 0.75;
    air(at, 0.48, 2100 + r() * 3000, -11, { src: 'crackle', density: 480, grain: 0.003, amp: swell(0.48), pan });
    tap(at + 0.17, 2300, -17, 0.11, pan);
  }
});
add('nature', 'underwater', '水中の泡', '海 潜る 深海 ぶくぶく 水中', 0.32, ({ air, tone, tap, r }) => {
  air(0, 2.6, 160, 0, { src: 'pink', amp: swell(2.6), width: 0.67 });
  for (let i = 0; i < 23; i++) {
    const at = 0.1 + r() * 2.1, f = 130 + r() * 330, pan = r() - 0.5;
    tone(at, 0.24, [[0, f], [0.066, f * 1.92]], -5 - 9 * r(), { pan });
    tap(at, 670, -8, 0.09, pan);
  }
});

add('battle', 'parry', '剣で弾く', 'ゲーム 防御 金属 ガード パリィ', 0.28, ({ tap, ring, air }) => {
  air(0, 0.092, [[0, 600], [0.092, 4550]], -2, { amp: swell(0.092, 0.86) });
  tap(0.08, 3900, 3, 0.11);
  ring(0.08, 0.87, 955, -1, steel, -0.14);
  ring(0.086, 0.66, 1390, -5, steel, 0.19);
});
add('battle', 'arrow', '弓矢', 'ゲーム シュート 発射 命中', 0.12, ({ tone, tap, air, ring }) => {
  tap(0, 3100, 0);
  tone(0, 0.23, [[0, 470], [0.06, 185]], -2, { src: 'tri', wobble: { rate: 30, depth: 4 } });
  air(0, 0.36, [[0, 5600], [0.36, 920]], -1, { amp: swell(0.36), pan: [[0, -0.65], [0.36, 0.65]] });
  ring(0.352, 0.21, 210, -2, wood, 0.39);
  tap(0.352, 920, 3, 0.064, 0.39);
});
add('battle', 'ice', '氷結', 'ゲーム 氷 魔法 凍る 冬', 0.34, ({ air, tap, ring, r }) => {
  air(0, 0.71, [[0, 1300], [0.71, 6600]], -4, { amp: swell(0.71) });
  for (let i = 0; i < 11; i++) {
    const at = i * 0.053 + r() * 0.038, pan = r() - 0.5;
    tap(at, 4800, -1, 0.048, pan);
    ring(at, 0.69, 1030 + 185 * i + 80 * r(), -6, glass, pan);
  }
});
add('battle', 'fireball', '火球', 'ゲーム 炎 魔法 ファイア 発射', 0.24, ({ tone, air, tap }) => {
  tap(0, 1800, 3, 0.1);
  tone(0, 0.6, [[0, 270], [0.08, 96], [0.6, 42]], -1, { drive: 5 });
  air(0, 0.93, [[0, 1800], [0.27, 360], [0.93, 135]], 5, { src: 'pink', amp: swell(0.93, 0.08) });
  air(0, 0.67, 3400, -4, { src: 'crackle', grain: 0.004, density: 520, amp: swell(0.67, 0.12) });
});
add('battle', 'shield', 'バリア展開', 'ゲーム 防御 魔法 シールド SF', 0.22, ({ tone, tap, air }) => {
  tap(0, 2700, 1);
  for (const pan of [-0.48, 0.48]) tone(0, 0.73, [[0, 94], [0.17, 510 + pan * 8], [0.73, 490]], -5,
    { fm: { ratio: 2.01, index: [[0, 3], [0.2, 0.4]] }, amp: swell(0.73, 0.24), pan });
  air(0.07, 0.52, 3100, -8, { amp: swell(0.52, 0.24) });
});
add('battle', 'critical', '会心の一撃', 'ゲーム 必殺技 クリティカル ダメージ 打撃', 0.31, ({ tone, air, tap, ring }) => {
  tap(0, 3300, 4, 0.11);
  air(0, 0.26, [[0, 7500], [0.26, 230]], 2);
  ring(0, 0.29, 710, -5, steel);
  tone(0.041, 0.65, [[0, 260], [0.09, 64], [0.65, 41]], 0, { drive: 8 });
  tap(0.044, 540, 5, 0.23);
});
add('battle', 'loot', '宝箱を開く', 'ゲーム レア 獲得 アイテム 報酬 ガチャ', 0.26, ({ ring, tap, air, r }) => {
  tap(0, 790, 2);
  ring(0, 0.19, 346, 0, wood);
  air(0.02, 0.49, [[0, 770], [0.49, 5100]], -4, { amp: swell(0.49) });
  for (let i = 0; i < 9; i++) ring(0.19 + r() * 0.38, 0.74, 880 * [1, 1.5, 2, 2.5][i % 4], -7, glass, r() - 0.5);
});
add('battle', 'teleport', '瞬間移動', 'ゲーム 転送 ワープ 消失 SF', 0.19, ({ tone, tap, air }) => {
  for (const t of [0, 0.35]) {
    const pan = t ? 0.55 : -0.55;
    tap(t, 3300, 0, 0.038, pan);
    tone(t, 0.23, [[0, t ? 1910 : 180], [0.21, t ? 180 : 1910]], -6, { src: 'square', amp: swell(0.23), pan });
    air(t, 0.23, 2100, -2, { amp: swell(0.23), pan });
  }
});

add('edit', 'film', '映写機', 'フィルム レトロ 映画 カタカタ', 0.1, ({ air, tap, ring, r }) => {
  air(0, 1.52, 430, -5, { src: 'pink', amp: [[0, 0], [0.1, 1], [1.38, 1], [1.52, 0]] });
  for (let i = 0; i < 26; i++) {
    const at = i / 18 + r() * 0.003;
    tap(at, 2850, -3 - r() * 4, 0.03);
    ring(at + 0.012, 0.05, i % 2 ? 470 : 415, -8, wood);
  }
});
add('edit', 'tvOff', 'ブラウン管オフ', 'テレビ 電源 終了 暗転 レトロ', 0.02, ({ tone, air, tap }) => {
  air(0, 0.18, 3900, -4, { amp: [[0, 0], [0.01, 1], [0.174, 1], [0.18, 0]] });
  tap(0.18, 860, 2, 0.088);
  tone(0.182, 0.29, [[0, 3200], [0.035, 1220], [0.22, 82]], -5);
});
add('edit', 'tapeStop', 'テープ停止', 'レコード 減速 ブレーキ ストップ', 0.04, ({ tone, air, tap }) => {
  const freq = [[0, 360], [0.08, 345], [0.42, 38]], amp = swell(0.49, 0.14);
  tone(0, 0.49, freq, -3, { src: 'saw', amp, vibrato: { rate: 8, depth: 0.75 } });
  air(0, 0.49, [[0, 3900], [0.42, 195]], 0, { amp });
  tap(0.46, 740, 1);
});
add('edit', 'pixel', 'ピクセル分解', 'デジタル 消える ドット グリッチ ゲーム', 0, ({ tone, tap, r }) => {
  for (let i = 0; i < 17; i++) {
    const at = i * 0.029, pan = r() * 1.6 - 0.8;
    tone(at, 0.039, (1650 + r() * 850) * 0.86 ** i, -3 - i * 0.48, { src: 'square', pan, amp: swell(0.039, 0.09) });
    tap(at, 4200, -8 - i * 0.4, 0.021, pan);
  }
});
add('edit', 'pageRip', '紙を破る', '破く 紙 やぶる 切り替え', 0.04, ({ air, tap, r }) => {
  air(0, 0.54, [[0, 1010], [0.25, 4100], [0.54, 1750]], 0, { src: 'crackle', density: 1450, grain: 0.003, amp: swell(0.54, 0.27) });
  for (let i = 0; i < 21; i++) tap(i * 0.024 + 0.012 * r(), 850 + r() * 3100, -r() * 7, 0.066, i * 0.05 - 0.5);
});
add('edit', 'iris', '絞り込み', 'ズーム カメラ フォーカス 閉じる', 0.08, ({ air, tap, ring }) => {
  air(0, 0.35, [[0, 6100], [0.35, 280]], 0, { amp: swell(0.35, 0.73) });
  for (let i = 0; i < 6; i++) tap(i * 0.06, 3900 - i * 490, -8 + i, 0.054);
  ring(0.333, 0.14, 270, -2, steel);
  tap(0.33, 1500, 2);
});
add('edit', 'flashback', '回想へ', '夢 記憶 フラッシュ 白フェード キラキラ', 0.56, ({ air, ring, tap }) => {
  air(0, 1.37, [[0, 540], [0.51, 4800], [1.37, 1380]], -3, { amp: swell(1.37, 0.39), width: 0.8 });
  tap(0.52, 4100, -4, 0.15);
  ring(0.52, 1.5, 882, -4, glass, -0.33);
  ring(0.53, 1.7, 878, -4, glass, 0.33);
});
add('edit', 'slam', 'タイトル着地', 'ロゴ 登場 衝撃 インパクト ドン 映画', 0.35, ({ air, tap, tone, ring }) => {
  air(0, 0.25, [[0, 3900], [0.25, 360]], 2, { amp: swell(0.25, 0.95) });
  tap(0.24, 1600, 5, 0.17);
  tone(0.24, 0.96, [[0, 145], [0.09, 58], [0.96, 42]], 0, { drive: 6 });
  ring(0.24, 0.85, 176, -4, steel);
  ring(0.245, 0.46, 387, -5, steel);
  air(0.24, 1.1, 530, 2, { src: 'pink', width: 0.7 });
});
