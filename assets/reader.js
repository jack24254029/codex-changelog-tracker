'use strict';

// Keep independent sets for the archive last seen and entries still awaiting attention.
function loadReader(rows, storage, unavailable) {
  const key = 'changelog.reader.v1';
  const ids = rows.map(row => row.id);
  let old;
  try {
    old = JSON.parse(storage().getItem(key));
  } catch { unavailable(); }
  const known = new Set(Array.isArray(old?.known) ? old.known : ids);
  const unread = new Set(Array.isArray(old?.unread) ? old.unread : []);
  const saved = new Set(Array.isArray(old?.saved) ? old.saved : []);
  ids.forEach(id => { if (!known.has(id)) unread.add(id); });
  const recent = [...new Set(Array.isArray(old?.recent) ? old.recent.filter(id => ids.includes(id)) : [])];
  const profile = readProfile(old?.profile);
  function record(id) {
    const index = recent.indexOf(id);
    if (index >= 0) recent.splice(index, 1);
    recent.unshift(id);
    persist();
  }
  const previousVisit = old?.visited;
  const visited = new Date().toISOString();
  function persist() {
    const record = { visited, known: ids, unread: [...unread], saved: [...saved], recent, profile };
    try {
      storage().setItem(key, JSON.stringify(record));
    } catch { unavailable(); }
  }
  persist();
  return { unread, saved, recent, record, profile, persist, previousVisit };
}

function monday(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7);
  return d.toISOString().slice(0, 10);
}

function weekLabel(start) {
  const end = new Date(Date.parse(start) + 6 * 86400000).toISOString().slice(0, 10);
  return start.replaceAll('-', '/') + ' – ' + end.replaceAll('-', '/');
}

function versionOrder(a, b) {
  const left = a.split('.').map(Number), right = b.split('.').map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] || 0) - (right[i] || 0);
    if (difference) return difference;
  }
  return 0;
}

function releaseRange(releases, from, to) {
  return releases.filter(x => versionOrder(from, x.version) < 0 && versionOrder(x.version, to) <= 0);
}

function setupReadingTools() {
  for (const tag of [...new Set(items.flatMap(x => x.tags))].sort()) {
    $('#tag').add(new Option('# ' + tag, tag));
  }
  for (const id of ['important', 'unread', 'saved']) {
    $('#' + id).onclick = () => {
      readingFilters[id] = !readingFilters[id];
      render();
    };
  }
  $('#mark-all').onclick = () => {
    reader.unread.clear();
    reader.persist();
    readingFilters.unread = false;
    render();
  };
  $('#dismiss').onclick = () => $('#report').close();
  $('#weekly').onclick = showWeek;
  $('#compare').onclick = showComparison;
}

function syncReadingTools() {
  for (const [key, active] of Object.entries(readingFilters)) {
    $('#' + key).setAttribute('aria-pressed', String(active));
  }
  $('#saved span').textContent = reader.saved.size;
  $('#unread span').textContent = reader.unread.size;
  $('#mark-all').hidden = !reader.unread.size;
}

function reportControls(title) {
  $('#report-title').textContent = title;
  $('#report-controls').replaceChildren();
  $('#report-list').replaceChildren();
  if (!$('#report').open) $('#report').showModal();
  $('#report').scrollTop = 0;
}

function choice(id, label, options, onChange) {
  const field = node('label', '', label);
  const select = node('select');
  select.id = id;
  options.forEach(([value, name]) => select.add(new Option(name, value)));
  select.onchange = onChange;
  field.append(select);
  $('#report-controls').append(field);
  return select;
}

function reportItems(rows, byVersion = false) {
  const list = $('#report-list');
  list.replaceChildren();
  list.append(node('p', 'report-info', '共 ' + rows.length + ' 則更新 · ' +
    rows.filter(x => x.impact).length + ' 則重大更新'));
  if (!rows.length) list.append(node('p', '', '這段期間沒有收錄符合條件的更新。'));
  const groups = byVersion ? ['版本由新到舊'] : ['功能與變更', '改善', '問題修正', '版本與公告'];
  for (const kind of groups) {
    const group = byVersion ? rows : rows.filter(x => x.kind === kind);
    if (!group.length) continue;
    list.append(node('h3', '', kind + ' · ' + group.length));
    for (const x of group) {
      const btn = node('button', 'report-item');
      btn.append(node('small', '', [x.date, x.products.join(' / '), x.impact].filter(Boolean).join(' · ')),
        node('strong', '', x.title), node('span', '', x.summary));
      btn.onclick = () => {
        $('#report').close();
        if (location.hash === '#' + x.id) followHash();
        else location.hash = x.id;
      };
      list.append(btn);
    }
  }
}

function showWeek() {
  reportControls('每週總覽');
  const thisWeek = monday(new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10));
  const weeks = [...new Set([thisWeek, ...items.map(x => monday(x.date))])].sort().reverse();
  const select = choice('week', '週一至週日', weeks.map(d => [d, weekLabel(d)]), update);
  const scope = choice('weekly-product', '產品', [['', '全部產品'], ['Codex', 'Codex'], ['ChatGPT', 'ChatGPT']], update);
  scope.value = product;
  function update() {
    reportItems(items.filter(x => monday(x.date) === select.value &&
      (!scope.value || x.products.includes(scope.value))));
  }
  update();
}

function showComparison() {
  reportControls('CLI 版本比較');
  const releases = items.filter(x => x.version).sort((a, b) => versionOrder(b.version, a.version));
  const options = releases.map(x => [x.version, x.version]);
  const start = choice('from-version', '目前版本（不含）', options, update);
  const end = choice('to-version', '目標版本（含）', options, update);
  start.selectedIndex = Math.min(4, releases.length - 1);
  function update() {
    const list = $('#report-list');
    if (!start.value || versionOrder(start.value, end.value) >= 0) {
      list.replaceChildren(node('p', 'report-info', '目標版本必須高於目前版本。'));
      return;
    }
    const range = releaseRange(releases, start.value, end.value);
    reportItems(range, true);
    list.prepend(upgradePanel(range, start.value, end.value));
    const upgrade = node('button', 'upgrade-link', '查看目標版本安裝指令');
    upgrade.onclick = () => openGuide('升級指南', end.value);
    list.prepend(upgrade, source('在 GitHub 比較完整差異', 'https://github.com/openai/codex/compare/rust-v' +
      start.value + '...rust-v' + end.value));
  }
  update();
}
