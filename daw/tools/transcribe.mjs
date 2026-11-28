#!/usr/bin/env node
/*
 * かなでる：参考曲の耳コピ（書き起こし）の下書きを作る。
 *
 *   node daw/tools/transcribe.mjs 参考曲.mp3 [--bpm 177.75] [--offset 0.445] [--from 秒] [--bars 8] [--sig auto|3/4|4/4]
 *        [--step 1/8] [--low E1] [--high D4] [--song 下書き.json]
 *
 * 出力（小節ごと）：
 *   和音  … 半小節ごとの和音の推定（ベース＋上の声部から。パワーコードに隠れた 3 度・7 度も見る）
 *   bass  … 1 マス（--step、既定 8 分）ごとの低音。そのまま かなでる の「リフ記法（steps）」に貼れる
 *   上声  … ベースの倍音（オクターブ・5 度）では説明できない上の音（--up-low〜--up-high、既定 C4〜C6）。
 *           3 度・7 度や上で動くメロディー。パワーコードだけで作り直すと、ここが抜けて暗く平板になる
 *   kick / snare / hat … 16 分ごとの打楽器（X 強い・x ふつう・o 弱い・. なし）。ドラム譜（grid）に貼れる
 * --song を付けると、テンポ・ドラム・ベースが入った曲データ（JSON）の下書きも書き出す。
 *
 * 拍子は自動で判定する（3/4 と 4/4）。拍子を取り違えると、リフの区切りも和音の位置も全部ずれる（プリセット01 の再現で、
 * 3/4 拍子の A 部分を 4/4 で書き起こしてしまった反省から）。
 * テンポがずれる曲（途中で止まる・拍子が変わる）は、区間ごとに --from と --offset を変えて使う。
 * あくまで下書き：音の高さは倍音の和で選ぶので、オクターブ違い・和音の音を拾うことがある。
 */
import { writeFileSync } from 'node:fs';
import { decodeAudio } from './common.mjs';
import { estimateTempo, guessChord } from '../js/engine/analyze.js';
import { beatGrid, bassLine, drumHits, hitsToGrid, toMono, upperVoices, harmonyOf, meterGuess } from '../js/engine/transcribe.js';
import { noteToMidi, noteValue } from '../js/engine/dsp.js';

const args = process.argv.slice(2);
const flag = (name, def = null) => { const i = args.indexOf(name); if (i < 0) return def; const v = args[i + 1]; args.splice(i, 2); return v; };
const bpmArg = flag('--bpm'), offArg = flag('--offset'), from = Number(flag('--from', 0));
const barsArg = flag('--bars'), stepArg = flag('--step', '1/8'), sigArg = flag('--sig', 'auto');
const low = flag('--low', 'E1'), high = flag('--high', 'D4');
const songOut = flag('--song');
const upLo = flag('--up-low', 'C4'), upHi = flag('--up-high', 'C6');
const [inPath] = args;
if (!inPath) { console.error('使い方: node daw/tools/transcribe.mjs 参考曲.mp3 [--bpm 120] [--offset 秒] [--from 秒] [--bars 8] [--step 1/8] [--song 下書き.json]'); process.exit(1); }

const sr = 48000;
const [L, R] = decodeAudio(inPath, sr);
const x = toMono(L, R);
const dur = x.length / sr;

// テンポと拍の位置（--from 以降で探す）
const seg = x.subarray(Math.round(from * sr));
const grid = beatGrid(seg, sr, { bpm: bpmArg ? Number(bpmArg) : null, tempoOf: estimateTempo });
const bpm = grid.bpm;
const spb = 60 / bpm;
const offset = offArg != null ? Number(offArg) : from + grid.offset;
// 拍子：--sig 3/4 のように指定、なければ自動（リフのくり返しと和音の変わり目の周期から）
let bpb = 4, meterNote = '';
if (sigArg === 'auto') {
  const span = barsArg ? Number(barsArg) * 4 * spb : 30;
  const mg = meterGuess(x, sr, { bpm, t0: offset, t1: Math.min(dur, offset + Math.max(8 * spb, span)) });
  bpb = mg.beats;
  const close = Math.abs(mg.score[3] - mg.score[4]) / Math.max(mg.score[3], mg.score[4]) < 0.1;
  meterNote = `（自動判定：3 拍子らしさ ${mg.score[3]} ／ 4 拍子らしさ ${mg.score[4]}${close ? '。僅差なので --sig 3/4 と 4/4 の両方で書き出して、リフが小節にきれいに収まる方を選んでください' : '。違っていたら --sig で指定'}）`;
} else bpb = Number(String(sigArg).split('/')[0]) || 4;
const bar = spb * bpb;
const bars = barsArg ? Number(barsArg) : Math.floor((dur - offset) / bar);
const stepBeats = noteValue(stepArg), step = stepBeats * spb, perBar = Math.round(bpb / stepBeats);
console.log(`テンポ ${bpm} BPM ／ ${bpb}/4 拍子${meterNote} ／ 最初の拍 ${offset.toFixed(3)} 秒 ／ 1 小節 ${bar.toFixed(3)} 秒 ／ ${bars} 小節`);
console.log('（ずれていたら --bpm と --offset で直してください。区間ごとに --from を変えると精度が上がります）\n');

const drumsAll = drumHits(x, sr, { t0: offset, step: spb / 4, count: bars * bpb * 4 });
const bassAll = bassLine(x, sr, { t0: offset, step, count: bars * perBar, lo: noteToMidi(low), hi: noteToMidi(high) });
const upAll = upperVoices(x, sr, { t0: offset, step, count: bars * perBar, bass: bassAll, lo: noteToMidi(upLo), hi: noteToMidi(upHi) });
const song = { title: '耳コピの下書き', bpm, sig: [bpb, 4], bars, tracks: [
  { id: 'drums', name: 'ドラム', kit: 'rock', clips: [] },
  { id: 'bass', name: 'ベース', inst: 'rockbass', clips: [] },
] };
for (let k = 0; k < bars; k++) {
  const t = offset + k * bar;
  const b = bassAll.slice(k * perBar, (k + 1) * perBar);
  // 同じ音が続くところは「-」（のばす）にした版も出す
  const g = {};
  for (const p of ['kick', 'snare', 'hat']) g[p] = hitsToGrid(drumsAll[p].slice(k * bpb * 4, (k + 1) * bpb * 4));
  console.log(`小節 ${String(k + 1).padStart(3)}（${t.toFixed(2)} 秒）`);
  const up = upAll.slice(k * perBar, (k + 1) * perBar);
  const half = perBar / 2;
  const chords = [harmonyOf(bassAll, upAll, guessChord, k * perBar, k * perBar + half), harmonyOf(bassAll, upAll, guessChord, k * perBar + half, (k + 1) * perBar)];
  console.log(`  和音 : ${chords[0] === chords[1] ? chords[0] : chords.join(' → ')}`);
  console.log(`  bass : ${b.join(' ')}`);
  console.log(`  上声 : ${up.map((u) => (u[0] ? u[0].n : '.')).join(' ')}   （2 番目：${up.map((u) => (u[1] ? u[1].n : '.')).join(' ')}）`);
  for (const p of ['kick', 'snare', 'hat']) console.log(`  ${p.padEnd(5)}: ${g[p]}`);
  song.tracks[0].clips.push({ at: k * bpb, grid: g });
  song.tracks[1].clips.push({ at: k * bpb, steps: b.join(' '), step: stepBeats });
}
if (songOut) {
  writeFileSync(songOut, JSON.stringify(song, null, 1));
  console.log(`\n曲データの下書き: ${songOut}（render.mjs で鳴らして、compare.mjs で元の曲と比べられます）`);
}
