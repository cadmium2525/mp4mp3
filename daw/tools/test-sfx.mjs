// node daw/tools/test-sfx.mjs
import assert from 'node:assert/strict';
import { SFX_CATEGORIES, SFX_PRESETS, renderAnySfx, sfxFromPreset } from '../js/engine/sfx.js';
import { pack } from '../js/engine/sfxpack.js';

const categories = new Set(SFX_CATEGORIES.map(c => c.id));
assert.equal(categories.size, SFX_CATEGORIES.length);
const presets = Object.keys(SFX_PRESETS);
function check(spec, sr) {
  const [left, right] = renderAnySfx(spec, sr);
  const context = JSON.stringify(spec);
  assert.equal(left.length, right.length, context);
  assert(left.length > 0 && left.length < sr * 30, context);
  for (const samples of [left, right]) {
    let peak = 0;
    for (const x of samples) peak = Math.max(peak, Math.abs(x));
    assert(peak > 0.001 && peak < 1, context + ' peak=' + peak);
    assert(Math.abs(samples.at(-1)) < 1e-6, context);
  }
  return left;
}
for (const preset of presets) {
  const p = SFX_PRESETS[preset];
  assert(categories.has(p.cat) && p.label, preset);
  const samples = check({ preset }, 48000);
  if (!Object.hasOwn(pack, preset)) continue;
  assert.equal(p, pack[preset]);
  const repeat = renderAnySfx({ preset, seed: 1 }, 48000)[0];
  assert(samples.every((v, i) => v === repeat[i]), preset + ' seed');
  assert.notDeepEqual(sfxFromPreset({ preset, seed: 2 }).layers, sfxFromPreset({ preset }).layers, preset);
  for (const sign of [-1, 1]) {
    check({ preset, pitch: 12 * sign, length: sign > 0 ? 3 : 0.3, tone: sign, space: sign > 0 ? 1 : 0, punch: sign > 0 ? 1 : 0, seed: 321 }, 44100);
  }
}
console.log('OK: ' + presets.length + ' presets, ' + Object.keys(pack).length + ' extended checks');
