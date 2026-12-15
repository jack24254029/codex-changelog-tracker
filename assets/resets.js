'use strict';

const resetProvider = 'https://codex-resets.com/zh-TW';
const resetHelp = 'https://help.openai.com/en/articles/20001498-how-resets-work-in-codex';
const resetArchive = window.CODEX_RESETS || { items: [], scheduled: null };
const resetNames = { regular: '一般重置', banked: '預存重置' };
const resetKind = row => row.category || row.reset_type;
const isObserved = row => row.source.type === 'observed';
const resetStamp = (value, zone = 'TW') => new Date(Date.parse(value) + (zone === 'TW' ? 28800000 : 0))
  .toISOString().slice(0, 16).replace('T', ' ');
const resetDay = (row, zone) => resetStamp(row.announced_at, zone).slice(0, 10);

function resetAge(value, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(value)) / 60000));
  if (minutes < 60) return minutes ? minutes + ' 分鐘前' : '剛剛';
  return minutes < 1440 ? Math.floor(minutes / 60) + ' 小時前' : Math.floor(minutes / 1440) + ' 天前';
}

function resetHealth(archive, status, online, now = Date.now()) {
  const last = status?.checked || archive.snapshot;
  const flags = [];
  if (!online) flags.push('離線快照');
  if (status?.failed) flags.push('來源檢查異常');
  if (!last || now - Date.parse(last) > 36 * 3600000) flags.push('資料可能過期');
  if (status?.awaiting) flags.push('另有異動待審核');
  return [...flags, last ? '核對 ' + resetStamp(last) : '尚無核對紀錄'].join(' · ');
}

function resetCredits(detailed = false) {
  const box = node('div', 'reset-credits');
  const health = node('span', 'reset-health', resetHealth(resetArchive, window.CHANGELOG.resetStatus, navigator.onLine));
  box.append(health);
  if (detailed && resetArchive.snapshot) box.append(node('span', '', '公開快照 ' + resetStamp(resetArchive.snapshot)));
  box.append(node('span', '', '台灣時間'), source('資料來源 Codex Resets', resetProvider));
  return box;
}

function setupResetSummary() {
  const section = $('#reset-summary');
  const open = actionButton('查看紀錄', openResets, 'reset-open');
  open.id = 'view-resets';
  open.insertAdjacentHTML('beforeend', icon('chevron'));
  const title = node('div', 'reset-heading');
  title.insertAdjacentHTML('afterbegin', icon('reset'));
  title.append(node('strong', '', 'Codex 額度重置'), node('small', '', '最近已審核公告'));
  section.append(title);
  for (const [kind, name] of Object.entries(resetNames)) {
    const row = resetArchive.items.find(x => resetKind(x) === kind && !isObserved(x));
    const box = node('div', 'reset-latest ' + kind);
    box.append(node('strong', '', name));
    if (row) {
      const time = node('time', '', resetStamp(row.announced_at));
      time.dateTime = row.announced_at;
      box.append(time, node('span', 'reset-age', resetAge(row.announced_at)));
    } else box.append(node('span', '', '尚無已審核資料'));
    section.append(box);
  }
  section.append(open, resetCredits());
  function refresh() {
    for (const el of $$('.reset-health')) {
      el.textContent = resetHealth(resetArchive, window.CHANGELOG.resetStatus, navigator.onLine);
    }
    for (const el of $$('.reset-latest time')) el.nextElementSibling.textContent = resetAge(el.dateTime);
    const notice = $('#reset-notice');
    if (notice && resetArchive.scheduled) notice.textContent = noticeTime(resetArchive.scheduled, $('#reset-zone').value);
  }
  for (const event of ['online', 'offline', 'pageshow']) window.addEventListener(event, refresh);
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 60000);
}

function noticeTime(row, zone, now = Date.now()) {
  if (!row.scheduled_for) return '重置預告 · 時間未定';
  const label = now >= Date.parse(row.scheduled_for) ? '預定時間已過 · 待確認' : '重置預告';
  return label + ' · ' + resetStamp(row.scheduled_for, zone) + (zone === 'TW' ? ' 台灣時間' : ' UTC');
}

function resetIntervals(rows) {
  if (rows.length < 2) return null;
  const times = rows.map(row => Date.parse(row.announced_at)).sort((a, b) => a - b);
  const gaps = times.slice(1).map((time, i) => (time - times[i]) / 86400000);
  return { mean: (times.at(-1) - times[0]) / 86400000 / gaps.length, max: Math.max(...gaps) };
}

function resetMetrics(rows, kind, zone) {
  const panel = node('div', 'reset-metric ' + kind);
  const label = node('strong', '', resetNames[kind]);
  label.append(node('span', '', rows.length + ' 則'));
  panel.append(label);
  const intervals = resetIntervals(rows);
  panel.append(node('span', '', rows.length ? '最近公告 ' + resetStamp(rows[0].announced_at, zone) : '尚無符合的公告'),
    node('small', '', intervals ? '平均間隔 ' + intervals.mean.toFixed(1) + ' 天 · 最長 ' +
      intervals.max.toFixed(1) + ' 天' : '公告間隔 · 資料不足'));
  return panel;
}

function resetRecord(row, zone, scheduled = false) {
  const kind = resetKind(row);
  const article = node('article', 'reset-record ' + kind);
  const head = node('div', 'reset-meta');
  head.append(node('strong', '', resetNames[kind]),
    node('span', '', kind === 'banked' ? '需自行兌換' : row.includesBanked ? '自動套用，另有預存' : '自動套用'),
    node('time', '', resetStamp(row.announced_at, zone) + (zone === 'TW' ? ' 台灣時間' : ' UTC')));
  if (isObserved(row)) head.append(node('span', 'observed-label', '第三方觀測'));
  if (scheduled) {
    const notice = node('strong', '', noticeTime(row, zone));
    notice.id = 'reset-notice';
    article.append(notice);
  }
  article.append(head, node('p', '', row.summary || (scheduled ? '預告仍待後續確認。' : '繁中摘要待補，請查閱原始來源。')),
    node('small', '', '適用範圍　' + (row.scope || '公告未載明')));
  if (kind === 'banked' || row.includesBanked) {
    article.append(node('small', '', '兌換期限　' + (row.expiry || '公告未載明，請以個人用量頁面為準')));
  }
  if (kind !== row.reset_type) {
    article.append(node('small', '', '來源分類為' + resetNames[row.reset_type] + '，本站依貼文內容校訂。'));
  }
  if (row.source.url) article.append(source(isObserved(row) ? '觀測依據' : '原始貼文', row.source.url));
  if (row.related && items.some(x => x.id === row.related)) {
    const link = node('a', '', '相關更新');
    link.href = '#' + row.related;
    link.onclick = () => {
      $('#report').close();
      if (location.hash === link.hash) followHash();
    };
    article.append(link);
  }
  return article;
}

function resetCalendar(list, rows, year, zone, select) {
  const days = new Map(), kinds = new Map();
  for (const row of rows) {
    const date = resetDay(row, zone);
    days.set(date, (days.get(date) || 0) + 1);
    if (!kinds.has(date)) kinds.set(date, new Set());
    kinds.get(date).add(resetKind(row));
  }
  list.append(node('h3', '', year + ' 年重置公告'));
  const legend = node('div', 'heat-legend reset-key');
  for (const [name, label] of [['regular', '一般'], ['banked', '預存'], ['mixed', '兩種']]) {
    legend.append(node('i', 'reset-' + name), label);
  }
  renderCalendar(list, { days }, year, '', {
    select, legend,
    decorate(cell, date) {
      const types = [...kinds.get(date)];
      cell.classList.add('reset-' + (types.length === 2 ? 'mixed' : types[0]));
      cell.title = date + ' · ' + types.map(type => resetNames[type]).join('、') + ' · ' + days.get(date) + ' 則';
    },
  });
}

function openResets() {
  reportControls('Codex 額度重置');
  // A button-opened dialog may close just before navigation to a shared link.
  if (location.hash === '#resets') {
    $('#report').addEventListener('close', () => {
      if (!$('#report').open && location.hash === '#resets') {
        history.replaceState(null, '', location.href.split('#')[0]);
      }
    }, { once: true });
  }
  const list = $('#report-list');
  const controls = $('#report-controls');
  const year = choice('reset-year', '年度', [], update);
  const kind = choice('reset-kind', '類型', [['', '全部類型'], ...Object.entries(resetNames)], update);
  const evidence = choice('reset-evidence', '來源', [['posts', '僅原始貼文'], ['all', '包含第三方觀測'], ['observed', '僅第三方觀測']], update);
  const zone = choice('reset-zone', '公告時間', [['TW', '台灣時間'], ['UTC', 'UTC']], updateYears);
  const share = actionButton('複製專區連結', () => copy(home + '#resets'), 'text-action');
  const jump = actionButton('跳至公告', () => {
    const heading = $('.reset-history h3');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }, 'text-action');
  controls.append(jump, share);
  function updateYears() {
    const selected = year.value;
    const records = resetArchive.scheduled ? [resetArchive.scheduled, ...resetArchive.items] : resetArchive.items;
    const years = [...new Set(records.map(x => resetDay(x, zone.value).slice(0, 4)))].sort().reverse();
    year.replaceChildren(new Option('全部年度', ''));
    for (const y of years) year.add(new Option(y + ' 年', y));
    if (years.includes(selected)) year.value = selected;
    update();
  }
  function update() {
    const rows = resetArchive.items.filter(row =>
      (!year.value || resetDay(row, zone.value).startsWith(year.value)) &&
      (!kind.value || resetKind(row) === kind.value) &&
      (evidence.value === 'all' || isObserved(row) === (evidence.value === 'observed')));
    list.replaceChildren(resetCredits(true));
    const details = node('details', 'reset-help');
    details.append(node('summary', '', '如何查看自己的額度與兌換期限？'),
      node('p', '', '一般重置會自動套用至符合資格的帳號。預存重置須在到期前兌換，收到時不會立即恢復額度。'),
      node('p', '', '請在 Codex 桌面版「設定 → Usage & billing」查看剩餘用量與可用重置。個人週期刷新和付費即時重置均未列入活動統計。'),
      source('OpenAI 重置說明', resetHelp));
    const notice = resetArchive.scheduled;
    list.append(node('p', 'reset-disclaimer', '僅顯示已審核的公開紀錄。公告時間與個人入帳時間可能不同，請到 Codex 的用量頁面確認。'), details);
    if (notice && !isObserved(notice) && evidence.value !== 'observed' &&
        (!kind.value || resetKind(notice) === kind.value) &&
        (!year.value || resetDay(notice, zone.value).startsWith(year.value))) {
      list.append(resetRecord(notice, zone.value, true));
    }
    const metrics = node('div', 'reset-metrics');
    for (const type of Object.keys(resetNames)) {
      if (!kind.value || kind.value === type) metrics.append(resetMetrics(rows.filter(x => resetKind(x) === type), type, zone.value));
    }
    list.append(metrics, node('p', 'stats-note', '共 ' + rows.length + ' 則，' +
      (evidence.value === 'posts' ? '未計入第三方觀測' : '含第三方觀測 ' + rows.filter(isObserved).length + ' 則') +
      '。每則依主要類型計一次，間隔依公告時間計算。'));
    jump.hidden = !rows.length;
    if (!rows.length) {
      list.append(node('p', 'reset-empty', resetArchive.items.length ? '沒有符合條件的重置公告。' : '尚無已審核資料'));
      return;
    }
    const history = node('section', 'reset-history');
    const renderHistory = (date = '') => {
      const selection = date ? rows.filter(row => resetDay(row, zone.value) === date) : rows;
      const title = node('h3', '', (date || '公告紀錄') + ' · ' + selection.length + ' 則');
      if (date) title.append(actionButton('取消日期', () => renderHistory(), 'reset-clear'));
      history.replaceChildren(title);
      let shown = 0;
      const more = actionButton('顯示更多紀錄', append, 'outline');
      function append() {
        more.remove();
        const batch = selection.slice(shown, shown + 12);
        for (const row of batch) history.append(resetRecord(row, zone.value));
        shown += batch.length;
        if (shown < selection.length) history.append(more);
      }
      append();
      if (date) {
        title.tabIndex = -1;
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: 'start' });
      }
    };
    const years = [...new Set(rows.map(row => resetDay(row, zone.value).slice(0, 4)))];
    for (const y of years) resetCalendar(list, rows, y, zone.value, renderHistory);
    list.append(history);
    renderHistory();
  }
  updateYears();
}
