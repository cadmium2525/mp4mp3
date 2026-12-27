#!/usr/bin/env node
// 効果音スタジオを、サーバーなしで開ける単一 HTML にまとめる。
// node daw/tools/standalone-sfx.mjs SE-Studio.html
import { readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const output = process.argv[2] || 'SE-Studio.html';
const modules = {};
const visiting = new Set();

// この画面が使うモジュールだけ依存順に並べる。実行時に参照を Blob URL に置き換える。
function collect(path) {
  if (modules[path]) return;
  if (visiting.has(path)) throw new Error('循環参照: ' + path);
  visiting.add(path);
  const dependencies = {};
  let source = read(path);
  if (path === 'js/mp3worker.js') {
    source = source.replace("importScripts('../../lib/lame.min.js');", () => read('../lib/lame.min.js'));
  }
  if (path === 'js/player.js') {
    source = source.replace(/new URL\('(.+?)', import.meta.url\)/g, "'$1'");
    dependencies['./worker.js'] = 'js/worker.js';
    dependencies['./mp3worker.js'] = 'js/mp3worker.js';
  }
  for (const [, dep] of source.matchAll(/^import .+ from '([^']+)'/gm)) {
    dependencies[dep] = posix.join(posix.dirname(path), dep);
  }
  for (const dep of Object.values(dependencies)) collect(dep);
  modules[path] = { source, dependencies };
  visiting.delete(path);
}
collect('js/sfxstudio.js');

const index = read('index.html');
const html = index.slice(0, index.indexOf('<link rel="manifest"')).replace('<title>かなでる</title>', '<title>かなでる｜効果音スタジオ</title>')
  + '<style>' + read('css/daw.css') + read('css/sfxpicker.css')
  + 'body{max-width:900px;margin:auto}#sfxBack{display:none}.ed-title{padding-left:12px}</style></head><body>'
  + index.slice(index.indexOf('<section id="sfx"'), index.indexOf('<script type="module"'))
  + '<!-- lamejs https://github.com/zhuker/lamejs\n' + read('../lib/LICENSE.lamejs').replaceAll('--', '—') + '-->'
  + `<script type="module">
const modules = ${JSON.stringify(modules).replaceAll('<', '\\u003c')};
const urls = {};
for (const [path, entry] of Object.entries(modules)) {
  let code = entry.source;
  for (const [dep, target] of Object.entries(entry.dependencies)) {
    code = code.replaceAll("'" + dep + "'", "'" + urls[target] + "'");
  }
  urls[path] = URL.createObjectURL(new Blob([code], {type: 'text/javascript'}));
}
const {openSfxStudio} = await import(urls['js/sfxstudio.js']);
const {closeSheet} = await import(urls['js/ui.js']);
document.querySelector('#sheetClose').onclick = closeSheet;
document.querySelector('#sheetBackdrop').onclick = closeSheet;
openSfxStudio({ preset: 'stamp', category: 'fresh', autoplay: false });
</script></body></html>`;
writeFileSync(output, html, { flag: 'wx' });
console.log(output);
