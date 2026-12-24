#!/usr/bin/env node
/*
 * つなぐ：ビー玉レース（gens の type "race"）の出来事を調べる道具（実況のセリフの時刻合わせ用）
 *
 *   node editor/tools/race.mjs project.json                 プロジェクトの中のレースの出来事を、動画の時刻で表示
 *   node editor/tools/race.mjs --n 2 --seeds 1-40           シードごとの結果（勝者・先頭の入れ替わり・着差・長さ）。盛り上がるシード探しに
 *        [--sections 6] [--names ずんだもん,めたん] [--winner めたん] [--max 45]
 *   node editor/tools/race.mjs --n 2 --seed 7 [--names ...] 1 つのシードの出来事
 *
 * 同じ設定なら結果は毎回同じ（ブラウザで描いても同じ）。
 */
import { readFileSync } from 'node:fs';
import { simulateRace, raceScore, eventText, DEFAULT_NAMES } from '../js/engine/racesim.js';

const args = process.argv.slice(2);
const flag = (name, def) => { const i = args.indexOf(name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const n = Number(flag('--n', 0)) || null;
const seedsArg = flag('--seeds', null);
const seedArg = flag('--seed', null);
const sections = Number(flag('--sections', 6));
const hold = Number(flag('--hold', 2));
const namesArg = flag('--names', null);
const winner = flag('--winner', null);
const maxDur = Number(flag('--max', 0)) || null;
const file = args[0];

const fmt = (t) => t.toFixed(2).padStart(7);
// 全角を 2 文字分として右を埋める
const pad = (str, w) => { const len = [...str].reduce((a, ch) => a + (/[ -~]/.test(ch) ? 1 : 2), 0); return str + ' '.repeat(Math.max(0, w - len)); };

function printRace(race, names, offset = 0, speed = 1) {
  console.log(`  結果: ${race.finish.map((f) => `${f.rank}位 ${names[f.who]}${f.time != null ? `（${((f.time - race.hold)).toFixed(2)}秒）` : '（ゴールせず）'}`).join(' / ')}`);
  console.log(`  レースの長さ ${(race.duration / speed).toFixed(1)} 秒（gens の end は ${(offset + race.duration / speed).toFixed(1)} 以上に）`);
  console.log('  出来事（動画の時刻 → 内容）:');
  for (const e of race.events) {
    if (e.type === 'ready') continue;
    console.log(`  ${fmt(offset + e.t / speed)}  ${e.type.padEnd(7)} ${eventText(e, names)}`);
  }
}

if (file) {
  const p = JSON.parse(readFileSync(file, 'utf8'));
  const races = (p.gens || []).filter((g) => g.type === 'race');
  if (!races.length) { console.error('このプロジェクトには gens の type "race" がありません'); process.exit(1); }
  for (const g of races) {
    const pr = { n: 4, sections: 6, hold: 2, ...(g.params || {}) };
    const race = simulateRace({ n: pr.n, seed: g.seed ?? 1, sections: pr.sections, hold: pr.hold });
    const names = Array.from({ length: race.n }, (_, i) => pr.names?.[i] ?? DEFAULT_NAMES[i]);
    const start = typeof g.start === 'number' ? g.start : 0;
    console.log(`レース ${g.id ?? ''}（start ${start} 秒、seed ${g.seed ?? 1}、玉 ${race.n} 個）`);
    if (typeof g.start !== 'number') console.log(`  △ start が数字ではないので 0 秒として表示しています（${g.start}）`);
    printRace(race, names, start - (g.offset ?? 0) / (g.speed ?? 1), g.speed ?? 1);
  }
} else if (seedsArg || seedArg) {
  const nn = n || 4;
  const names = Array.from({ length: nn }, (_, i) => namesArg?.split(',')[i] ?? DEFAULT_NAMES[i]);
  if (seedArg) {
    const race = simulateRace({ n: nn, seed: Number(seedArg), sections, hold });
    console.log(`seed ${seedArg}（玉 ${nn} 個、区間 ${sections}、スタートまで ${hold} 秒。時刻はレースの始まりから）`);
    printRace(race, names);
  } else {
    const [a, b] = seedsArg.split('-').map(Number);
    console.log(`seed  勝者          先頭交代  1-2着差  引っかかり  長さ`);
    for (let s = a; s <= (b || a); s++) {
      const r = simulateRace({ n: nn, seed: s, sections, hold });
      const sc = raceScore(r);
      if (winner && names[sc.winner] !== winner) continue;
      if (maxDur && sc.duration > maxDur) continue;
      console.log(`${String(s).padStart(4)}  ${pad(names[sc.winner], 12)}  ${String(sc.leads).padStart(6)}  ${sc.margin.toFixed(2).padStart(7)}  ${String(sc.stuck).padStart(8)}  ${sc.duration.toFixed(1).padStart(5)}秒`);
    }
    console.log('（先頭交代が多く、着差が小さいほど盛り上がる。--seed 番号 で出来事を表示）');
  }
} else {
  console.error('使い方:\n  node editor/tools/race.mjs project.json\n  node editor/tools/race.mjs --n 2 --seeds 1-40 [--names a,b] [--winner a] [--max 45]\n  node editor/tools/race.mjs --n 2 --seed 7 [--names a,b]');
  process.exit(2);
}
