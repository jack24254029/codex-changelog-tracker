'use strict';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const icon = name => '<svg aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const { items, synced } = window.CHANGELOG;
// Older Pages caches can briefly serve an archive predating topic metadata.
for (const row of items) {
  row.tags ??= [];
  row.kind ??= '版本與公告';
}
const home = 'https://jack24254029.github.io/codex-changelog-tracker/';
const learn = 'https://learn.chatgpt.com/docs/changelog#';
const help = 'https://help.openai.com/en/articles/6825453-chatgpt-release-notes';
const pageSize = 24;
let product = '', month = '', limit = pageSize, expandAll = false;
let opened = new Set(), matches = [];
const readingFilters = { important: false, unread: false, saved: false };
let following = false;
const reader = loadReader(items, () => localStorage, () => { $('#storage-note').hidden = false; });
setupReadingTools();
$('#stats').onclick = openStats;
$('#profile').onclick = () => openProfile();
$('#guide').onclick = () => openGuide('升級指南');
$('#share-filters').onclick = () => copy(filterLink());

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

const checked = window.CHANGELOG.checked || synced;
const taipei = new Date(Date.parse(checked) + 8 * 3600000);
$('#synced').textContent = taipei.toISOString().slice(0, 16).replaceAll('-', '/').replace('T', ' ');
$('#synced').dateTime = checked;
$('#synced').title = '台灣時間（UTC+8）';
$('#total').textContent = '共 ' + items.length + ' 則更新';
$('#feed-link').value = home + 'feed.xml';
$('#day').min = items.at(-1).date;
$('#day').max = items[0].date;
$('#topic').add(new Option('全部類型', ''));
for (const topic of new Set(items.map(x => x.topic))) $('#topic').add(new Option(topic, topic));

function updateTheme() {
  const dark = document.documentElement.dataset.theme === 'dark';
  $('#theme').innerHTML = icon(dark ? 'sun' : 'moon');
  $('#theme').setAttribute('aria-pressed', String(dark));
}
$('#theme').onclick = () => {
  const root = document.documentElement;
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  updateTheme();
};
updateTheme();

function closeMenus(restore = false) {
  for (const btn of $$('.menu > button[aria-expanded="true"]')) {
    btn.setAttribute('aria-expanded', 'false');
    btn.nextElementSibling.hidden = true;
    if (restore) btn.focus();
  }
}
for (const btn of $$('.menu > button')) {
  btn.onclick = () => {
    const show = btn.nextElementSibling.hidden;
    closeMenus();
    btn.setAttribute('aria-expanded', String(show));
    btn.nextElementSibling.hidden = !show;
  };
}
document.addEventListener('click', e => { if (!e.target.closest('.menu')) closeMenus(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMenus(true);
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.target.matches('input, select')) {
    e.preventDefault();
    closeMenus();
    $('#search').focus();
  }
});
$('#done').onclick = () => closeMenus(true);

let toastTimer;
async function copy(url, confirmation = "已複製連結") {
  const toast = $('#toast');
  try {
    await navigator.clipboard.writeText(url);
    ($('#report').open ? $('#report') : document.body).append(toast);
    toast.textContent = confirmation;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2000);
  } catch {
    window.prompt('請選取並複製內容', url);
  }
}
$('#copy-feed').onclick = () => copy($('#feed-link').value);
$('#feed-link').onclick = e => e.target.select();

function source(label, url) {
  const a = node('a', '', label);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.insertAdjacentHTML('beforeend', icon('external'));
  return a;
}

function card(x) {
  const article = node('article', 'entry');
  article.id = x.id;
  const summary = node('button', 'card-head');
  const labels = node('span', 'labels');
  for (const product of x.products) {
    const badge = node('span', 'badge ' + product, product);
    badge.insertAdjacentHTML('afterbegin', icon(product));
    labels.append(badge);
  }
  labels.append(node('span', 'category', x.topic));
  if (x.impact) labels.append(node('span', 'impact', x.impact));
  const unread = node('span', 'unread', '未讀');
  unread.hidden = !reader.unread.has(x.id);
  labels.append(unread);
  if (x.revisions?.length) labels.append(node('span', 'category', '已修訂'));
  if (x.pending) labels.append(node('span', 'pending', '摘要待補'));
  summary.append(labels, node('strong', '', x.title), node('span', 'description', x.summary));
  summary.insertAdjacentHTML('beforeend', icon('chevron'));
  const detail = node('div', 'detail');
  detail.id = 'detail-' + x.id;
  summary.setAttribute('aria-controls', detail.id);
  if (x.points.length) {
    const ul = node('ul');
    x.points.forEach(point => ul.append(node('li', '', point)));
    detail.append(ul);
  }
  if (x.tags.length) {
    const tags = node('div', 'tags');
    for (const tag of x.tags) {
      const tagButton = node('button', '', '#' + tag);
      tagButton.onclick = () => { $('#tag').value = tag; render(); $('#browse').scrollIntoView(); };
      tags.append(tagButton);
    }
    detail.append(tags);
  }
  detail.append(node('p', 'original', '原文標題　' + x.original));
  if (x.revisions?.length) {
    const log = node('details', 'revision-history');
    log.append(node('summary', '', '修訂紀錄 · 初次發布 ' + x.published + ' · 最近偵測 ' +
      localTime(x.revisions.at(-1).detected)));
    for (const revision of [...x.revisions].reverse()) {
      log.append(node('p', '', localTime(revision.detected) + '　' + revision.changes.join('、')));
    }
    log.append(node('small', '', '顯示本站偵測時間（台灣時間），實際更新時間以官方為準。'));
    detail.append(log);
  }
  const actions = node('div', 'actions');
  if (!x.id.startsWith('help-')) actions.append(source('官方日誌', learn + x.id));
  if (x.help) actions.append(source('說明中心', help + '#:~:text=' + encodeURIComponent(x.help).replaceAll('-', '%2D')));
  if (x.version) actions.append(source('GitHub 版本', 'https://github.com/openai/codex/releases/tag/rust-v' + x.version));
  const link = node('button', 'share', '複製連結');
  link.insertAdjacentHTML('afterbegin', icon('link'));
  link.onclick = () => copy((location.protocol === 'file:' ? home : location.href.split('#')[0]) + '#' + x.id);
  actions.append(link);
  detail.append(actions);
  const bookmark = node('button', 'bookmark');
  bookmark.innerHTML = icon('bookmark');
  const mark = node('button', 'mark');
  function refresh() {
    const saved = reader.saved.has(x.id);
    bookmark.setAttribute('aria-pressed', String(saved));
    bookmark.title = saved ? '取消收藏' : '加入收藏';
    bookmark.setAttribute('aria-label', bookmark.title + ' ' + x.title);
    unread.hidden = !reader.unread.has(x.id);
    mark.textContent = unread.hidden ? '標為未讀' : '標為已讀';
  }
  function change(set, filter) {
    if (set.has(x.id)) set.delete(x.id);
    else set.add(x.id);
    reader.persist();
    if (readingFilters[filter] && !set.has(x.id)) render();
    else { refresh(); syncReadingTools(); }
  }
  bookmark.onclick = () => change(reader.saved, 'saved');
  mark.onclick = () => change(reader.unread, 'unread');
  actions.insertBefore(mark, link);
  refresh();
  article.append(summary, bookmark, detail);
  function toggle(open) {
    summary.setAttribute('aria-expanded', String(open));
    detail.hidden = !open;
  }
  toggle(opened.has(x.id));
  summary.onclick = () => {
    if (detail.hidden) {
      opened.add(x.id);
      reader.record(x.id);
      if (!readingFilters.unread && reader.unread.has(x.id)) change(reader.unread, 'unread');
    }
    else opened.delete(x.id);
    toggle(opened.has(x.id));
    updateExpand();
  };
  return article;
}

function updateExpand() {
  expandAll = matches.length > 0 && matches.every(x => opened.has(x.id));
  $('#expand').hidden = !matches.length;
  $('#expand span').textContent = expandAll ? '全部收合' : '全部展開';
}

function dateLabel(date) {
  const [year, m, day] = date.split('-');
  return year + ' 年 ' + Number(m) + ' 月' + (day ? ' ' + Number(day) + ' 日' : '');
}

function pickMonth(value) {
  month = value;
  $('#day').value = '';
  render();
  if ($('#browse').getBoundingClientRect().top < 0) $('#browse').scrollIntoView();
}

function showMonths(pool) {
  const root = $('#months'), mobile = $('#mobile-date');
  root.replaceChildren();
  mobile.replaceChildren(new Option('全部日期', ''));
  const counts = new Map([['', pool.length]]);
  for (const item of pool) {
    const key = item.date.slice(0, 7);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  if (month && !counts.has(month)) counts.set(month, 0);
  let year = '';
  const selection = $('#day').value.slice(0, 7) || month;
  for (const [key, count] of counts) {
    if (key && key.slice(0, 4) !== year) {
      year = key.slice(0, 4);
      root.append(node('h3', '', year + ' 年'));
    }
    const btn = node('button', 'month', key ? Number(key.slice(-2)) + ' 月' : '全部日期');
    btn.append(node('span', '', count));
    btn.setAttribute('aria-pressed', String(key === selection));
    btn.onclick = () => pickMonth(key);
    root.append(btn);
    if (key) mobile.add(new Option(dateLabel(key), key));
  }
  mobile.value = counts.has(selection) ? selection : '';
}

function showFilters() {
  const bar = $('#active');
  bar.replaceChildren();
  const chips = [
    [following && '只看追蹤', () => { following = false; }],
    [$('#pending').checked && '待補摘要', () => { $('#pending').checked = false; }],
    [month && dateLabel(month), () => { month = ''; }],
    [$('#day').value, () => { $('#day').value = ''; }],
    [$('#tag').value && '#' + $('#tag').value, () => { $('#tag').value = ''; }],
    [$('#topic').value, () => { $('#topic').value = ''; }],
    [$('#sort').value === 'asc' && '由舊到新', () => { $('#sort').value = 'desc'; }],
  ];
  for (const [label, clear] of chips) {
    if (!label) continue;
    const btn = node('button', '', label);
    btn.insertAdjacentHTML('beforeend', icon('x'));
    btn.setAttribute('aria-label', '移除篩選 ' + label);
    btn.onclick = () => { clear(); render(); };
    bar.append(btn);
  }
  bar.hidden = !bar.childElementCount;
  $('#filter-count').hidden = bar.hidden;
  $('#filter-count').textContent = bar.childElementCount;
}

function showEntries() {
  const list = $('#entries');
  list.replaceChildren();
  let day = '';
  for (const item of matches.slice(0, limit)) {
    if (day !== item.date) {
      day = item.date;
      const h = node('h2', 'date', dateLabel(day));
      h.append(node('span', '', '週' + '日一二三四五六'[new Date(day).getUTCDay()]));
      list.append(h);
    }
    list.append(card(item));
  }
  if (!matches.length) {
    const empty = node('div', 'empty');
    empty.innerHTML = icon('search') + '<h2>找不到符合條件的更新</h2><p>試試其他關鍵字，或清除目前的篩選條件。</p>';
    const button = node('button', 'outline', '檢視全部更新');
    button.onclick = reset;
    empty.append(button);
    list.append(empty);
  }
  $('#more').hidden = limit >= matches.length;
  updateExpand();
}

const normalize = str => str.normalize('NFKC').toLowerCase();
const indexed = items.map(x => [x, normalize([x.original, x.title, x.summary, ...x.points,
  ...x.products, ...x.tags, ...(x.platforms || []), ...(x.settings || []), x.impact, x.date, x.topic, x.version].join(' '))]);
function render() {
  $('#reset-summary').hidden = product === 'ChatGPT';
  const terms = normalize($('#search').value.trim()).split(/\s+/);
  const date = $('#day').value || month;
  const type = $('#topic').value;
  const tag = $('#tag').value;
  const pending = $('#pending').checked;
  const pool = indexed.filter(([x, text]) => (!product || x.products.includes(product))
    && (!following || follows(x, reader.profile.watch))
    && (!readingFilters.important || x.impact)
    && (!readingFilters.saved || reader.saved.has(x.id))
    && (!readingFilters.unread || reader.unread.has(x.id))
    && (!pending || x.pending)
    && (!tag || x.tags.includes(tag))
    && (!type || type === x.topic) && terms.every(term => text.includes(term))).map(([x]) => x);
  matches = pool.filter(x => x.date.startsWith(date));
  if ($('#sort').value === 'asc') matches.reverse();
  limit = pageSize;
  opened.clear();
  for (const btn of $$('[data-product]')) btn.setAttribute('aria-pressed', String(btn.dataset.product === product));
  $('#clear-query').hidden = !$('#search').value;
  $('kbd').hidden = !$('#clear-query').hidden;
  $('#result').textContent = '符合條件的更新共 ' + matches.length + ' 則';
  syncReadingTools();
  showFilters();
  showMonths(pool);
  showEntries();
}

function reset() {
  for (const key of Object.keys(readingFilters)) readingFilters[key] = false;
  product = month = $('#tag').value = $('#search').value = $('#day').value = $('#topic').value = '';
  $('#sort').value = 'desc';
  $('#pending').checked = false;
  following = false;
  closeMenus();
  render();
}
$('#reset').onclick = reset;
$('#expand').onclick = () => {
  opened = new Set(expandAll ? [] : matches.map(x => x.id));
  showEntries();
};
$('#more').onclick = () => { limit += pageSize; showEntries(); };
$('#search').oninput = render;
$('#clear-query').onclick = () => { $('#search').value = ''; render(); $('#search').focus(); };
$('#pending').onchange = $('#tag').onchange = $('#topic').onchange = $('#sort').onchange = render;
$('#day').onchange = () => { month = ''; render(); };
$('#mobile-date').onchange = e => pickMonth(e.target.value);
for (const btn of $$('[data-product]')) btn.onclick = () => { product = btn.dataset.product; render(); };

function followHash() {
  const id = location.hash.slice(1);
  if (id === 'resets') return openResets();
  if ($('#report').open && $('#reset-year')) $('#report').close();
  if (id === 'statistics') return openStats();
  if (id.startsWith('filters?')) return applyFilters(id.slice(8));
  const target = items.find(x => x.id === id);
  if (!target) return;
  reset();
  month = target.date.slice(0, 7);
  render();
  limit = Math.max(pageSize, matches.indexOf(target) + 1);
  if (reader.unread.delete(id)) { reader.persist(); syncReadingTools(); }
  reader.record(id);
  opened.add(id);
  showEntries();
  document.getElementById(id).scrollIntoView({ block: 'center' });
}
setupResetSummary();
window.addEventListener('hashchange', followHash);
if (location.hash || !loadHome()) {
  render();
  followHash();
}
