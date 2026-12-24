/*
 * つなぐ：ビー玉レースのシミュレーション（実況動画用。素材なしで「ゲーム」を作る）
 *
 *   simulateRace({ n, seed, sections, hold }) → { frames, events, finish, course, ... }
 *
 * - 同じ設定なら、いつ・どこで計算しても同じ結果になる（決まった刻みで計算し、乱数はシードから作る）
 * - events：先頭の入れ替わり・コースの区間・引っかかり・ゴールなど。実況のセリフの時刻合わせに使う
 *   （node editor/tools/race.mjs で一覧を表示・シードを探せる）
 * DOM を使わないので Node でもブラウザでも動く。
 */

export const RACE_FPS = 30;
export const RACE_W = 100; // コースの幅（ワールド座標）
export const MARBLE_R = 2.4;
export const SECTION_NAMES = { zigzag: 'ジグザグ坂', pegs: 'ピンの森', funnel: 'じょうご', bumpers: 'バンパー', spinners: '風車', steps: '階段' };
export const DEFAULT_NAMES = ['赤', '青', '緑', '黄', '紫', '橙', '桃', '水'];
export const DEFAULT_COLORS = ['#ff4d4d', '#3d8bff', '#3ddc6a', '#ffd23d', '#a45cff', '#ff9a3d', '#ff7ac8', '#4de3ff'];

const hash = (i, k, seed) => {
  let h = (Math.imul(i | 0, 374761393) + Math.imul(k | 0, 668265263) + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** コースを作る：区間を順に積む。segs = [ax, ay, bx, by]、pegs = [x, y, r, bounce]、spinners = { x, y, len, w } */
export function buildCourse(seed = 1, sections = 6) {
  const R = (i, k = 0) => hash(i, k + 7, seed);
  const segs = [], pegs = [], spinners = [], zones = [];
  let y = 26;
  const kinds = ['zigzag', 'pegs', 'funnel', 'bumpers', 'spinners', 'steps'];
  const order = [];
  // 1 番目はジグザグ、最後はじょうご。あいだはシードで選ぶ（同じものが続かない）
  for (let i = 0; i < sections; i++) {
    if (i === 0) { order.push('zigzag'); continue; }
    if (i === sections - 1) { order.push('funnel'); continue; }
    let k;
    let tries = 0;
    do { k = kinds[Math.floor(R(i, 1 + tries) * kinds.length)]; tries++; } while ((k === order[i - 1] || (k === 'funnel' && i === sections - 2)) && tries < 20);
    order.push(k);
  }
  order.forEach((kind, si) => {
    const y0 = y;
    const r = (k) => R(si * 31 + 5, k);
    if (kind === 'zigzag') {
      const n = 3;
      for (let j = 0; j < n; j++) {
        const left = (j + si) % 2 === 0;
        const reach = 70 + r(j) * 10, drop = 11 + r(j + 9) * 5;
        if (left) segs.push([0, y + 2, reach, y + 2 + drop]);
        else segs.push([RACE_W, y + 2, RACE_W - reach, y + 2 + drop]);
        y += 22;
      }
      y += 6;
    } else if (kind === 'pegs') {
      const rows = 6, sp = 11.5;
      for (let row = 0; row < rows; row++) {
        const off = (row % 2) * sp / 2 + r(row) * 2 - 1;
        for (let x = 6 + off; x < RACE_W - 4; x += sp) pegs.push([x, y + 6 + row * 10, 1.7, 0.5]);
      }
      y += rows * 10 + 12;
    } else if (kind === 'funnel') {
      const gap = MARBLE_R * 3.4;
      const cx = 30 + r(1) * 40;
      segs.push([0, y, cx - gap / 2, y + 18]);
      segs.push([RACE_W, y, cx + gap / 2, y + 18]);
      y += 30;
    } else if (kind === 'bumpers') {
      const k = 5;
      for (let j = 0; j < k; j++) {
        const bx = 14 + ((j * 37 + r(j) * 30) % 72), by = y + 8 + j * 11;
        pegs.push([bx, by, 4.2 + r(j + 3) * 1.5, 0.95]);
      }
      y += k * 11 + 14;
    } else if (kind === 'spinners') {
      // 上に受けの坂、まん中に回る棒 2 本
      segs.push([0, y, 30, y + 8]);
      segs.push([RACE_W, y, 70, y + 8]);
      const sy = y + 26;
      spinners.push({ x: 28, y: sy, len: 17, w: 1.8 + r(2) * 0.8 });
      spinners.push({ x: 72, y: sy, len: 17, w: -(1.8 + r(3) * 0.8) });
      y += 52;
    } else if (kind === 'steps') {
      // 左右から短い段が交互に出る
      for (let j = 0; j < 5; j++) {
        const left = j % 2 === 0;
        const len = 38 + r(j) * 14;
        if (left) segs.push([0, y + 3, len, y + 7]);
        else segs.push([RACE_W, y + 3, RACE_W - len, y + 7]);
        y += 13;
      }
      y += 8;
    }
    zones.push({ kind, name: SECTION_NAMES[kind], y0, y1: y });
  });
  const finishY = y + 8;
  // ゴールの先の受け皿
  const floorY = finishY + 22;
  segs.push([0, floorY - 6, RACE_W / 2, floorY]);
  segs.push([RACE_W, floorY - 6, RACE_W / 2, floorY]);
  return { segs, pegs, spinners, zones, finishY, floorY, length: floorY + 4 };
}

/**
 * レースを計算する。
 * opts: { n: 玉の数（2〜8）, seed, sections: 区間の数（3〜12）, hold: スタートまでの秒, maxTime }
 */
export function simulateRace(opts = {}) {
  const n = Math.max(2, Math.min(8, Math.round(opts.n ?? 4)));
  const seed = opts.seed ?? 1;
  const sections = Math.max(3, Math.min(12, Math.round(opts.sections ?? 6)));
  const hold = opts.hold ?? 2;
  const maxTime = opts.maxTime ?? 120;
  const course = buildCourse(seed, sections);
  const { segs, pegs, spinners, finishY, floorY } = course;
  const R = (i, k) => hash(i, k + 1000, seed);

  // 当たり判定を速くするため、y で区切った入れ物に入れる
  const B = 16;
  const bucket = new Map();
  const put = (y0, y1, item) => { for (let b = Math.floor(y0 / B) - 1; b <= Math.floor(y1 / B) + 1; b++) { if (!bucket.has(b)) bucket.set(b, []); bucket.get(b).push(item); } };
  segs.forEach((s) => put(Math.min(s[1], s[3]), Math.max(s[1], s[3]), { seg: s }));
  pegs.forEach((p) => put(p[1] - p[2], p[1] + p[2], { peg: p }));

  // スタート位置（並び順はシードで決める）
  const lanes = Array.from({ length: n }, (_, i) => i).sort((a, b) => R(a, 1) - R(b, 1));
  const sp = Math.min(10, 84 / n);
  const balls = lanes.map((lane, i) => ({
    i, x: 50 + (lane - (n - 1) / 2) * sp, y: 12, vx: 0, vy: 0, done: false, finish: null, still: 0, lastX: 0, lastY: 12, kicks: 0,
  }));
  balls.sort((a, b) => a.i - b.i);

  const g = 95, e = 0.42, dt = 1 / 240, sub = 240 / RACE_FPS;
  const frames = [];
  const kicks = [];
  const rr = MARBLE_R;
  let t = 0;

  const collideSeg = (b, ax, ay, bx, by, th, svx = 0, svy = 0, bounce = e) => {
    const dx = bx - ax, dy = by - ay;
    const L2 = dx * dx + dy * dy || 1;
    let u = ((b.x - ax) * dx + (b.y - ay) * dy) / L2;
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const cx = ax + dx * u, cy = ay + dy * u;
    let nx = b.x - cx, ny = b.y - cy;
    const d = Math.sqrt(nx * nx + ny * ny);
    const min = rr + th;
    if (d >= min || d === 0) return;
    nx /= d; ny /= d;
    b.x += nx * (min - d); b.y += ny * (min - d);
    const rvx = b.vx - svx, rvy = b.vy - svy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const tx = rvx - vn * nx, ty = rvy - vn * ny;
      b.vx = svx + tx * 0.9993 - vn * bounce * nx;
      b.vy = svy + ty * 0.9993 - vn * bounce * ny;
    }
  };
  const collidePeg = (b, px, py, pr, bounce) => {
    let nx = b.x - px, ny = b.y - py;
    const d = Math.sqrt(nx * nx + ny * ny), min = rr + pr;
    if (d >= min || d === 0) return;
    nx /= d; ny /= d;
    b.x = px + nx * min; b.y = py + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      // バンパーは少し強くはじく
      const k = bounce > 0.9 ? 1 + bounce + 0.25 : 1 + bounce;
      b.vx -= k * vn * nx; b.vy -= k * vn * ny;
    }
  };

  const spinAt = (s, time) => {
    const a = s.w * time;
    const c = Math.cos(a), si = Math.sin(a);
    return [s.x - c * s.len, s.y - si * s.len, s.x + c * s.len, s.y + si * s.len, c, si];
  };

  const snapshot = () => {
    const f = new Float32Array(n * 2);
    balls.forEach((b, k) => { f[k * 2] = b.x; f[k * 2 + 1] = b.y; });
    frames.push(f);
  };

  // スタート前（止まったまま）
  const holdFrames = Math.round(hold * RACE_FPS);
  for (let k = 0; k < holdFrames; k++) snapshot();
  t = 0;
  let step = 0;
  while (true) {
    const time = step * dt; // スタートからの秒
    for (const b of balls) {
      b.vy += g * dt;
      const sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 > 140 * 140) { const k = 140 / Math.sqrt(sp2); b.vx *= k; b.vy *= k; }
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (const b of balls) {
        // 壁
        if (b.x < rr) { b.x = rr; if (b.vx < 0) b.vx = -b.vx * e; }
        if (b.x > RACE_W - rr) { b.x = RACE_W - rr; if (b.vx > 0) b.vx = -b.vx * e; }
        if (b.y < rr) { b.y = rr; if (b.vy < 0) b.vy = 0; }
        const items = bucket.get(Math.floor(b.y / B));
        if (items) for (const it of items) {
          if (it.seg) collideSeg(b, it.seg[0], it.seg[1], it.seg[2], it.seg[3], 0.9);
          else collidePeg(b, it.peg[0], it.peg[1], it.peg[2], it.peg[3]);
        }
        for (const s of spinners) {
          if (Math.abs(b.y - s.y) > s.len + rr + 2) continue;
          const [ax, ay, bx, by] = spinAt(s, time);
          // 棒の上の点の速さ（回転）
          const px = b.x - s.x, py = b.y - s.y;
          collideSeg(b, ax, ay, bx, by, 1.0, -s.w * py, s.w * px, 0.5);
        }
        if (b.y > floorY - rr) { b.y = floorY - rr; if (b.vy > 0) b.vy = -b.vy * 0.2; b.vx *= 0.98; }
      }
      // 玉どうし
      for (let a = 0; a < n; a++) for (let c = a + 1; c < n; c++) {
        const p = balls[a], q = balls[c];
        let nx = q.x - p.x, ny = q.y - p.y;
        const d2 = nx * nx + ny * ny;
        if (d2 >= 4 * rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2);
        nx /= d; ny /= d;
        const push = (2 * rr - d) / 2;
        p.x -= nx * push; p.y -= ny * push; q.x += nx * push; q.y += ny * push;
        const vn = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
        if (vn < 0) {
          const j = (-(1 + 0.6) * vn) / 2;
          p.vx -= j * nx; p.vy -= j * ny; q.vx += j * nx; q.vy += j * ny;
        }
      }
    }
    step++;
    const now = step * dt;
    // ゴールと、引っかかったときの救済（少し揺らす）
    for (const b of balls) {
      if (!b.done && b.y >= finishY) { b.done = true; b.finish = now; }
      if (b.done) continue;
      if (step % 60 === 0) {
        // 0.25 秒でほとんど動いていない（横に転がっているのは動いているうち）
        if (Math.abs(b.y - b.lastY) + Math.abs(b.x - b.lastX) < 0.35) b.still += 0.25; else b.still = 0;
        b.lastY = b.y; b.lastX = b.x;
        if (b.still >= 2) {
          b.vx += (R(b.i, 50 + b.kicks) - 0.5) * 70;
          b.vy -= 30;
          b.kicks++;
          b.still = 0;
          kicks.push({ t: hold + now, who: b.i });
        }
      }
    }
    if (step % sub === 0) snapshot();
    const allDone = balls.every((b) => b.done);
    if ((allDone && frames.length > holdFrames + (Math.max(...balls.map((b) => b.finish)) + 2.5) * RACE_FPS) || now > maxTime) break;
  }

  const finish = balls.map((b) => ({ who: b.i, time: b.finish == null ? null : hold + b.finish }))
    .sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9))
    .map((f, k) => ({ ...f, rank: k + 1 }));

  const out = { n, seed, sections, hold, course, frames, finish, kicks, fps: RACE_FPS, duration: frames.length / RACE_FPS };
  out.camera = cameraPath(out);
  out.events = raceEvents(out);
  return out;
}

/** 時刻 t（秒）の順位：ゴールした順 → まだの玉は進んだ順。戻り値は玉の番号の配列 */
export function rankingAt(race, t) {
  const f = race.frames[Math.max(0, Math.min(race.frames.length - 1, Math.floor(t * race.fps)))];
  const order = Array.from({ length: race.n }, (_, i) => i);
  const fin = new Map(race.finish.filter((x) => x.time != null && x.time <= t).map((x) => [x.who, x.time]));
  return order.sort((a, b) => {
    const fa = fin.get(a), fb = fin.get(b);
    if (fa != null || fb != null) return (fa ?? 1e9) - (fb ?? 1e9);
    return f[b * 2 + 1] - f[a * 2 + 1];
  });
}

/** カメラ（見ている範囲の上端の y）：まだゴールしていない先頭の玉を追う */
function cameraPath(race) {
  const cam = new Float32Array(race.frames.length);
  let y = 0;
  race.frames.forEach((f, k) => {
    const t = k / race.fps;
    let target = -1e9;
    for (let i = 0; i < race.n; i++) {
      const fin = race.finish.find((x) => x.who === i);
      if (fin.time != null && fin.time <= t - 0.8) continue;
      target = Math.max(target, f[i * 2 + 1]);
    }
    if (target < -1e8) target = race.course.finishY + 10;
    y += (target - y) * (k === 0 ? 1 : 0.07);
    cam[k] = y;
  });
  return cam; // 注目する y（描くときに画面の 40% あたりに置く）
}

/** 実況のための出来事の一覧 */
export function raceEvents(race) {
  const ev = [];
  const { fps, n } = race;
  ev.push({ t: 0, type: 'ready', text: 'スタート前' });
  ev.push({ t: race.hold, type: 'start', text: 'スタート！' });
  // 先頭の入れ替わり（0.5 秒以上その順位が続いたものだけ）
  let leader = null, cand = null, candT = 0;
  let last = null, lcand = null, lcandT = 0;
  const seenZone = new Set();
  for (let k = Math.round(race.hold * fps); k < race.frames.length; k++) {
    const t = k / fps;
    const r = rankingAt(race, t);
    if (race.finish.find((x) => x.who === r[0]).time != null && race.finish.find((x) => x.who === r[0]).time <= t) {
      // 先頭がゴール済み → 入れ替わりの判定は終わり
    } else if (r[0] !== cand) { cand = r[0]; candT = t; } else if (cand !== leader && t - candT >= 0.5) {
      if (leader != null) ev.push({ t: +candT.toFixed(2), type: 'lead', who: cand, prev: leader, text: `${'{' + cand + '}'} が ${'{' + leader + '}'} を抜いて先頭に` });
      else ev.push({ t: +candT.toFixed(2), type: 'lead', who: cand, prev: null, text: `${'{' + cand + '}'} が先頭` });
      leader = cand;
    }
    if (n >= 3) {
      const lw = r[n - 1];
      const done = race.finish.find((x) => x.who === lw).time;
      if (done == null || done > t) {
        if (lw !== lcand) { lcand = lw; lcandT = t; } else if (lcand !== last && t - lcandT >= 1.0) {
          if (last != null) ev.push({ t: +lcandT.toFixed(2), type: 'last', who: lcand, prev: last, text: `${'{' + lcand + '}'} が最下位に` });
          last = lcand;
        }
      }
    }
    // 先頭が新しい区間に入った
    const f = race.frames[k];
    const ly = f[r[0] * 2 + 1];
    for (const z of race.course.zones) {
      if (ly >= z.y0 && ly < z.y1 && !seenZone.has(z)) {
        seenZone.add(z);
        ev.push({ t: +t.toFixed(2), type: 'section', who: r[0], section: z.kind, text: `先頭の ${'{' + r[0] + '}'} が「${z.name}」へ` });
      }
    }
  }
  for (const kk of race.kicks) ev.push({ t: +kk.t.toFixed(2), type: 'stuck', who: kk.who, text: `${'{' + kk.who + '}'} が引っかかった` });
  const fin = race.finish.filter((x) => x.time != null);
  fin.forEach((x, k) => {
    const gap = k > 0 ? x.time - fin[k - 1].time : null;
    ev.push({ t: +x.time.toFixed(2), type: 'finish', who: x.who, rank: x.rank, gap: gap == null ? null : +gap.toFixed(2), text: `${'{' + x.who + '}'} ゴール（${x.rank} 位${gap != null ? `、前と ${gap.toFixed(2)} 秒差` : ''}）` });
  });
  if (fin.length >= 2 && fin[1].time - fin[0].time < 0.4) ev.push({ t: +fin[1].time.toFixed(2), type: 'photo', who: fin[0].who, text: `大接戦！ ${'{' + fin[0].who + '}'} と ${'{' + fin[1].who + '}'} は ${(fin[1].time - fin[0].time).toFixed(2)} 秒差` });
  ev.sort((a, b) => a.t - b.t);
  return ev;
}

/** 出来事の文の {番号} を名前にする */
export function eventText(e, names) {
  return e.text.replace(/\{(\d+)\}/g, (_, i) => names[+i] ?? DEFAULT_NAMES[+i] ?? `#${i}`);
}

/** 見どころの数（シード選びの目安）：先頭の入れ替わり・接戦・引っかかり */
export function raceScore(race) {
  const leads = race.events.filter((e) => e.type === 'lead').length;
  const fin = race.finish.filter((x) => x.time != null);
  const margin = fin.length >= 2 ? fin[1].time - fin[0].time : 9;
  return { leads, margin: +margin.toFixed(2), stuck: race.kicks.length, duration: +race.duration.toFixed(1), winner: race.finish[0].who };
}
