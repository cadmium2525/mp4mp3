#!/usr/bin/env node
/*
 * つなぐ：無料の立ち絵 PSD を入手する（ずんだもん・四国めたん。坂本アヒルさんの立ち絵素材）
 *
 *   node editor/tools/tachie.mjs --accept-terms     入手して ~/.cache/tsunagu/tachie/ に置く（セッションごとに最初に 1 回）
 *   node editor/tools/tachie.mjs --list             入手できるもの・入手済みかを表示
 *
 * 入手したあとは、JSON の media に { "name": "zundamon.psd" } / { "name": "metan.psd" } と書くだけで使える
 * （render.mjs は素材フォルダになければ ~/.cache/tsunagu/tachie/ を探す）。
 *
 * - リポジトリには PSD を入れない（第三者の立ち絵なので）。必要なときにここから入手する
 * - 配布元：TACHIE（tachie.net）。ログイン不要・無料。作品の利用規約（readme.txt）に同意したうえで使う
 * - ネットワークに制限のある環境では tachie.net と dl.tachie.net への接続を許可する
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

export const TACHIE_DIR = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'tsunagu', 'tachie');

/** 入手できる立ち絵（sha256 は配布ページに書かれている ZIP の値） */
export const TACHIE = [
  {
    file: 'zundamon.psd', zip: 'zundamon_v3.2.zip', pick: /基本版\.psd$/,
    label: 'ずんだもん立ち絵素材V3.2（基本版・正面向き）', author: '坂本アヒル',
    page: 'https://tachie.net/w/sC90rhbReJ', parent: 'https://seiga.nicovideo.jp/seiga/im11206626',
    sha256: '5f558b4da2821eaf12baf9667880f40f4ad557374db2194011dc62432138d9ed',
  },
  {
    file: 'zundamon_up.psd', zip: 'zundamon_v3.2.zip', pick: /上向き版\.psd$/,
    label: 'ずんだもん立ち絵素材V3.2（上向き版）', author: '坂本アヒル',
    page: 'https://tachie.net/w/sC90rhbReJ', parent: 'https://seiga.nicovideo.jp/seiga/im11206626',
    sha256: '5f558b4da2821eaf12baf9667880f40f4ad557374db2194011dc62432138d9ed',
  },
  {
    file: 'metan.psd', zip: 'metan_2.1.zip', pick: /\.psd$/,
    label: '四国めたん立ち絵素材2.1', author: '坂本アヒル',
    page: 'https://tachie.net/w/4R0KurbGBy', parent: 'https://seiga.nicovideo.jp/seiga/im10791276',
    sha256: 'cfcb22ed5b1467cbaeec9b3951e2395b21e207fb06fac28aea6a47f39ef85a0f',
  },
];

export const TACHIE_TERMS = [
  '坂本アヒルさんの立ち絵素材の利用規約（readme.txt より）:',
  '  ・良識の範囲内で、動画やアイコン等、自由に利用できる',
  '  ・公式の規約（https://zunko.jp/guideline.html）に準じての商用利用や、改変・加工しての利用も可能',
  '  ・クレジット表記や、ニコニコでのコンテンツツリー登録は任意',
  '  ・PSD そのものを再配布しない（リポジトリにも入れない）',
].join('\n');

/** 素材の名前（"zundamon.psd" など）から、入手済みの PSD の場所。なければ null */
export function tachiePath(name) {
  const p = join(TACHIE_DIR, name);
  return existsSync(p) ? p : null;
}

/** ZIP の中身を取り出す（deflate / 無圧縮のみ。名前は UTF-8 か Shift_JIS） */
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ZIP として読めません');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const sjis = new TextDecoder('shift_jis'), utf8 = new TextDecoder('utf-8');
  const out = [];
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP の目次が壊れています');
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const rawName = buf.subarray(p + 46, p + 46 + nlen);
    const name = (flags & 0x800 ? utf8 : sjis).decode(rawName);
    p += 46 + nlen + xlen + clen;
    const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28);
    const start = off + 30 + lnlen + lxlen;
    const data = buf.subarray(start, start + csize);
    out.push({ name, data: () => (method === 0 ? data : method === 8 ? inflateRawSync(data) : (() => { throw new Error(`この圧縮方式は読めません（${method}）`); })()) });
  }
  return out;
}

function download(url, to) {
  const r = spawnSync('curl', ['-fsSL', '--retry', '3', '-o', to, url], { stdio: ['ignore', 'inherit', 'pipe'], encoding: 'utf8' });
  if (r.status !== 0) {
    const msg = (r.stderr || '').trim();
    throw new Error(`ダウンロードできませんでした: ${url}\n${msg}${/403|CONNECT|resolve/i.test(msg) ? '\n（ネットワークに制限があるなら、tachie.net と dl.tachie.net への接続を許可してください）' : ''}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--list') || !args.includes('--accept-terms')) {
    console.log(`置き場所: ${TACHIE_DIR}`);
    for (const t of TACHIE) console.log(`  ${tachiePath(t.file) ? '✓' : '・'} ${t.file.padEnd(16)} ${t.label}（${t.author}）  ${t.page}`);
    if (!args.includes('--list')) {
      console.log(`\n${TACHIE_TERMS}\n\n同意して入手するなら: node editor/tools/tachie.mjs --accept-terms`);
      process.exit(args.length ? 0 : 1);
    }
    return;
  }
  mkdirSync(TACHIE_DIR, { recursive: true });
  console.log(TACHIE_TERMS);
  const zips = new Map();
  for (const t of TACHIE) {
    const dest = join(TACHIE_DIR, t.file);
    if (existsSync(dest) && !args.includes('--force')) { console.log(`✓ 入手済み: ${t.file}`); continue; }
    let entries = zips.get(t.zip);
    if (!entries) {
      const tmp = join(tmpdir(), `tsunagu_${t.zip}`);
      console.log(`ダウンロード中: ${t.label} … ${t.page}`);
      download(`${t.page}/download`, tmp);
      const buf = readFileSync(tmp);
      rmSync(tmp, { force: true });
      const sum = createHash('sha256').update(buf).digest('hex');
      if (sum !== t.sha256) console.log(`△ ZIP が配布ページの記録と違います（更新された可能性があります）: ${sum}`);
      entries = unzip(buf);
      zips.set(t.zip, entries);
      const readme = entries.find((e) => /readme\.txt$/i.test(e.name));
      if (readme) {
        const b = readme.data();
        let text = new TextDecoder('utf-8', { fatal: false }).decode(b);
        if (/\uFFFD/.test(text)) text = new TextDecoder('shift_jis').decode(b);
        writeFileSync(join(TACHIE_DIR, t.zip.replace(/\.zip$/, '_readme.txt')), text);
      }
    }
    const e = entries.find((x) => t.pick.test(x.name));
    if (!e) throw new Error(`${t.zip} の中に ${t.pick} に合う PSD がありません（${entries.map((x) => x.name).join(' / ')}）`);
    writeFileSync(dest, e.data());
    console.log(`✓ ${t.file} ← ${e.name}`);
  }
  console.log(`\n置き場所: ${TACHIE_DIR}\nJSON の media に { "name": "zundamon.psd" } / { "name": "metan.psd" } と書けば使えます。`);
  console.log('立ち絵の割り当て（口パク・表情・ポーズ）は自動で合います。見本: node editor/tools/psd.mjs sheet ~/.cache/tsunagu/tachie/zundamon.psd 見本.png --zoom face');
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((e) => { console.error(`✗ ${e.message}`); process.exit(1); });
}
