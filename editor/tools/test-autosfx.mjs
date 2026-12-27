// node editor/tools/test-autosfx.mjs
import assert from 'node:assert/strict';
import { autoSfx, AUTO_STYLES } from '../js/engine/autosfx.js';
import { SFX_PRESETS } from '../../daw/js/engine/sfx.js';

const project = {
  clips: [],
  texts: [
    { text: '点数', start: 0, count: { dur: 1 } },
    { text: '結果', start: 2, anim: 'stamp' },
  ],
  effects: [{ type: 'flash', start: 3 }, { type: 'glitch', start: 4 }],
};
const expected = {
  standard: ['type', 'pon', 'jan', 'shutter', 'glitch'],
  caption: ['counter', 'pin', 'stamp', 'reveal', 'tvOff'],
  game: ['counter', 'kettei', 'critical', 'parry', 'pixel'],
};
const original = autoSfx(project);
for (const [style, { sounds }] of Object.entries(AUTO_STYLES)) {
  for (const preset of Object.entries(sounds).flat()) assert(Object.hasOwn(SFX_PRESETS, preset), preset);
  const result = autoSfx(project, { style });
  assert.deepEqual(result.map(x => x.sfx.preset), expected[style]);
  assert.deepEqual(result.map(({ sfx, ...event }) => event), original.map(({ sfx, ...event }) => event));
}
assert.deepEqual(autoSfx(project), original);
console.log('OK: ' + Object.keys(AUTO_STYLES).length + ' styles');
