/* かなでる・つなぐ共通のプリセット選択。検索中は分類をまたいで探す。 */
import { SFX_CATEGORIES, SFX_PRESETS } from './engine/sfx.js';
import { pack } from './engine/sfxpack.js';

const key = 'kanaderu.sfx.favorites.v1';
const normalize = s => s.normalize('NFKC').toLowerCase()
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96));
const entries = Object.entries(SFX_PRESETS).map(([id, p]) => ({
  id, ...p, words: normalize([id, p.label, p.tags, SFX_CATEGORIES.find(c => c.id === p.cat)?.label].join(' ')),
}));

function node(tag, text, className) {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (className) n.className = className;
  if (tag === 'button') n.type = 'button';
  return n;
}

export function sfxPicker(selected, onPick, saved) {
  let favorites = new Set();
  try {
    const ids = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(ids)) favorites = new Set(ids.filter(id => Object.hasOwn(SFX_PRESETS, id)));
  } catch { /* 保存が無効な環境でも試聴できる */ }
  const root = node('div', '', 'se-picker');
  const search = node('input');
  search.type = 'search';
  search.placeholder = '全' + entries.length + '音を検索（例：焚き火、正解）';
  search.setAttribute('aria-label', '効果音を検索');
  const bar = node('div', '', 'se-bar');
  const category = node('select');
  category.setAttribute('aria-label', '効果音の分類');
  const options = [{ id: 'all', label: 'すべて' }, ...SFX_CATEGORIES];
  const placeholder = new Option('分類', '');
  placeholder.disabled = true;
  category.add(placeholder);
  for (const c of options) category.add(new Option(c.label, c.id));
  category.value = SFX_PRESETS[selected]?.cat || 'all';
  const fresh = node('button', '新着 ' + Object.keys(pack).length);
  const stars = node('button', '★ お気に入り');
  const savedButton = node('button', '保存した音');
  bar.append(category, fresh, stars);
  const grid = node('div', '', 'se-grid');
  const current = node('div', '', 'se-current');
  const name = node('strong');
  const star = node('button');
  const count = node('small');
  count.setAttribute('aria-live', 'polite');
  current.append(name, count, star);
  if (saved) current.append(savedButton);
  root.append(search, bar, grid, current);

  let mode = category.value;
  function highlight(id) {
    selected = id;
    name.textContent = SFX_PRESETS[id]?.label || 'カスタム';
    star.disabled = !SFX_PRESETS[id];
    const active = favorites.has(id);
    star.textContent = active ? '★' : '☆';
    star.setAttribute('aria-label', active ? 'お気に入りから外す' : 'お気に入りに追加');
    star.setAttribute('aria-pressed', String(active));
    for (const b of grid.querySelectorAll('[data-preset]')) b.setAttribute('aria-pressed', String(b.dataset.preset === id));
  }
  function draw() {
    const words = normalize(search.value).trim().split(/\s+/);
    const searching = !!words[0];
    category.value = searching || ['stars', 'fresh', 'saved'].includes(mode) ? '' : mode;
    for (const [b, m] of [[fresh, 'fresh'], [stars, 'stars'], [savedButton, 'saved']]) {
      b.setAttribute('aria-pressed', String(!searching && mode === m));
    }
    grid.replaceChildren();
    grid.scrollTop = 0;
    if (!searching && mode === 'saved') {
      count.textContent = '';
      grid.append(saved());
      return;
    }
    const matches = entries.filter(p => {
      if (searching) return words.every(w => p.words.includes(w));
      if (mode === 'stars') return favorites.has(p.id);
      if (mode === 'fresh') return Object.hasOwn(pack, p.id);
      return mode === 'all' || p.cat === mode;
    });
    count.textContent = matches.length + '件';
    for (const p of matches) {
      const b = node('button', p.label);
      b.dataset.preset = p.id;
      b.title = p.id;
      b.onclick = () => { highlight(p.id); onPick(p.id); };
      grid.append(b);
    }
    if (!matches.length) grid.append(node('p', searching ? '該当する音がありません。別の言葉で検索してください。' : '音を選び、音名の横の ☆ を押すとここに登録できます。'));
    highlight(selected);
  }
  function show(next) {
    search.value = '';
    mode = next;
    draw();
  }
  category.onchange = () => show(category.value);
  search.oninput = draw;
  fresh.onclick = () => show(mode === 'fresh' && !search.value ? 'all' : 'fresh');
  stars.onclick = () => show(mode === 'stars' && !search.value ? 'all' : 'stars');
  savedButton.onclick = () => show(mode === 'saved' && !search.value ? 'all' : 'saved');
  star.onclick = () => {
    if (favorites.has(selected)) favorites.delete(selected);
    else favorites.add(selected);
    try { localStorage.setItem(key, JSON.stringify([...favorites])); } catch { /* この画面の間は保持 */ }
    if (mode === 'stars' && !search.value) draw();
    else highlight(selected);
  };
  draw();
  return { root, highlight, show, draw };
}
