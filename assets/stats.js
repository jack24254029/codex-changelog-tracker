'use strict';

function releaseIntervals(rows) {
  const dates = rows.filter(x => x.version).map(x => Date.parse(x.date)).sort((a, b) => a - b);
  if (dates.length < 2) return null;
  const gaps = dates.slice(1).map((date, i) => (date - dates[i]) / 86400000).sort((a, b) => a - b);
  const mid = Math.floor(gaps.length / 2);
  return {
    mean: gaps.reduce((a, b) => a + b, 0) / gaps.length,
    median: gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2,
    min: gaps[0], max: gaps.at(-1),
  };
}

function yearlyStats(archive, year, scope) {
  const rows = archive.filter(x => x.date.startsWith(year + '-') && (!scope || x.products.includes(scope)));
  const days = new Map(), tags = new Map(), kinds = new Map();
  const months = Array.from({ length: 12 }, () => ({ total: 0, Codex: 0, ChatGPT: 0 }));
  const count = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const row of rows) {
    count(days, row.date);
    count(kinds, row.kind);
    for (const tag of new Set(row.tags)) count(tags, tag);
    const month = months[Number(row.date.slice(5, 7)) - 1];
    month.total++;
    for (const name of row.products) month[name]++;
  }
  const totals = name => months.reduce((sum, month) => sum + month[name], 0);
  return {
    rows, days, months, tags, kinds, cli: rows.filter(x => x.version).length,
    codex: totals('Codex'), chatgpt: totals('ChatGPT'), shared: rows.filter(x => x.products.length > 1).length,
    intervals: releaseIntervals(rows),
  };
}

function browseStats(filters) {
  $('#report').close();
  applyFilters(new URLSearchParams(filters).toString());
}

function renderCalendar(list, data, year, scope, options = {}) {
  const first = Date.UTC(+year, 0, 1);
  const end = Date.UTC(+year + 1, 0, 1);
  const offset = new Date(first).getUTCDay();
  const scroll = node('div', 'calendar-scroll');
  const grid = node('div', 'heat-grid');
  const hint = node('p', 'heat-hint', '點選有更新的日期可查看公告。');
  const legend = options.legend || node('div', 'heat-legend', '則數');
  if (!options.legend) {
    for (let i = 0; i <= 4; i++) legend.append(node('i', 'level-' + i), i === 4 ? '4+' : String(i));
  }
  for (const [day, index] of [['一', 3], ['三', 5], ['五', 7]]) {
    const label = node('span', 'week-label', day);
    label.style.gridArea = index + ' / 1';
    grid.append(label);
  }
  for (let stamp = first, i = offset; stamp < end; stamp += 86400000, i++) {
    const date = new Date(stamp).toISOString().slice(0, 10);
    const value = data.days.get(date) || 0;
    const col = Math.floor(i / 7) + 2;
    if (date.endsWith('-01')) {
      const label = node('span', 'month-label', Number(date.slice(5, 7)) + '月');
      label.style.gridArea = '1 / ' + col + ' / 2 / span 3';
      grid.append(label);
    }
    const cell = node(value ? 'button' : 'span', 'heat-day level-' + Math.min(value, 4));
    cell.style.gridArea = (i % 7 + 2) + ' / ' + col;
    cell.dataset.date = date;
    cell.title = date + ' · ' + value + ' 則更新';
    if (value && options.decorate) options.decorate(cell, date);
    cell.onmouseenter = cell.onfocus = () => { hint.textContent = cell.title; };
    if (value) {
      cell.setAttribute('aria-label', cell.title);
      cell.onclick = () => options.select ? options.select(date) : browseStats({ day: date, product: scope });
    }
    grid.append(cell);
  }
  scroll.append(grid);
  const footer = node('div', 'heat-footer');
  footer.append(hint, legend);
  list.append(scroll, footer);
  if (scroll.scrollWidth > scroll.clientWidth) hint.textContent = '左右滑動查看全年，點選日期可看公告。';
  // Keep the most recent occupied week in view on small screens.
  const last = [...grid.querySelectorAll('button')].at(-1);
  if (last) scroll.scrollLeft = last.offsetLeft - scroll.clientWidth + 45;
}

function metrics(entries) {
  const box = node('div', 'metrics');
  for (const [name, value] of entries) {
    const item = node('div');
    item.append(node('span', '', name), node('strong', '', value));
    box.append(item);
  }
  return box;
}

function monthlyChart(list, data, year, scope) {
  list.append(node('h3', '', '每月更新趨勢'));
  const names = scope ? [scope] : ['Codex', 'ChatGPT'];
  const legend = node('div', 'chart-legend');
  for (const name of names) legend.append(node('span', 'series-' + name, name));
  legend.append(node('span', '', '合計不重複計算'));
  list.append(legend);
  const chart = node('div', 'month-chart');
  const max = Math.max(1, ...data.months.flatMap(m => names.map(n => m[n])));
  data.months.forEach((m, i) => {
    const button = node('button', 'month-bar');
    const detail = (i + 1) + ' 月 · ' + names.map(n => n + ' ' + m[n]).join('、') + ' · 合計 ' + m.total + ' 則';
    button.setAttribute('aria-label', detail);
    button.title = detail;
    button.disabled = !m.total;
    button.append(node('span', 'month-number', (i + 1) + '月'));
    const bars = node('span', 'paired-bars');
    for (const name of names) {
      const track = node('span', 'series-' + name);
      const fill = node('i');
      fill.style.width = (100 * m[name] / max) + '%';
      track.append(fill, String(m[name]));
      bars.append(track);
    }
    button.append(bars, node('strong', '', m.total));
    button.onclick = () => browseStats({ month: year + '-' + String(i + 1).padStart(2, '0'), product: scope });
    chart.append(button);
  });
  list.append(chart);
}

function overview(list, data, year, scope) {
  const { rows, days, intervals } = data;
  list.append(metrics([['公告總數', rows.length], ['有更新的天數', days.size], ...(scope ?
    [['CLI 版本', data.cli], ['共同公告', data.shared]] :
    [['Codex', data.codex], ['ChatGPT', data.chatgpt]])]));
  list.append(node('p', 'stats-note', '僅統計本站已收錄的公告。' + (scope ? '含共同公告。' :
    '共同公告 ' + data.shared + ' 則，各產品分別列入，總數只計一次。')));
  if (!rows.length) return list.append(node('p', '', '這個年度沒有符合條件的更新。'));
  list.append(node('h3', '', year + ' 年更新熱圖'));
  renderCalendar(list, data, year, scope);
  monthlyChart(list, data, year, scope);
  list.append(node('h3', '', 'CLI 發布間隔 · ' + data.cli + ' 版'));
  if (!intervals) list.append(node('p', '', '至少需要兩個 CLI 版本才能計算間隔。'));
  else list.append(metrics([['平均天數', intervals.mean.toFixed(1)], ['中位數', intervals.median],
    ['最短天數', intervals.min], ['最長天數', intervals.max]]),
    node('p', 'stats-note', '依選定年度內的公告日期計算相鄰版本間隔，同日發布計為 0 天。'));
}

function breakdown(list, data) {
  for (const [caption, map] of [['更新類型占比', data.kinds], ['熱門標籤', data.tags]]) {
    list.append(node('h3', '', caption));
    if (!map.size) {
      list.append(node('p', '', '沒有符合條件的資料。'));
      continue;
    }
    const sorted = [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-TW'));
    const isTag = map === data.tags;
    list.append(node('p', 'stats-note', isTag ? '按提及該標籤的公告數排序，每則可有多個標籤。' :
      '依每則公告的主要類型計算，百分比取到小數一位。'));
    for (const [key, value] of sorted) {
      const row = node('div', 'ranking-bar');
      const track = node('div');
      const bar = node('i');
      const ratio = 100 * value / data.rows.length;
      bar.style.width = (isTag ? 100 * value / sorted[0][1] : ratio) + '%';
      track.append(bar);
      row.append(node('span', '', key), track, node('strong', '', value + ' 則' + (isTag ? '' : ' · ' + ratio.toFixed(1) + '%')));
      list.append(row);
    }
  }
}

function modelTimeline(list, data) {
  const events = data.rows.filter(x => x.impact === '模型發布' || x.impact === '模型變更' ||
    (x.impact === '退役與停用' && /GPT[-‑](?:\d|Live)/i.test(x.original + x.title)));
  list.append(node('p', 'stats-note', '按公告日列出模型發布、預設變更與退役消息。生效時間及適用範圍請見官方公告。'));
  if (!events.length) list.append(node('p', '', '沒有符合條件的模型事件。'));
  for (const row of events) {
    const url = row.id.startsWith('help-') ? help + '#:~:text=' + encodeURIComponent(row.help) : learn + row.id;
    const item = guideRecord(list, row.date + ' · ' + row.impact + '｜' + row.title,
      [row.summary, transitions[row.id]].filter(Boolean).join(' '), '官方公告', url);
    item.classList.add('model-event');
  }
}

function openStats() {
  reportControls('統計分析');
  const years = [...new Set(items.map(x => x.date.slice(0, 4)))];
  const year = choice('stats-year', '年度', years.map(y => [y, y + ' 年']), update);
  const scope = choice('stats-product', '產品', [['', '全部產品'], ['Codex', 'Codex'], ['ChatGPT', 'ChatGPT']], update);
  scope.value = product;
  const tabs = node('div', 'guide-tabs');
  const views = { 年度總覽: overview, 類型與標籤: breakdown, 模型時間軸: modelTimeline };
  let active = '年度總覽';
  for (const name of Object.keys(views)) tabs.append(actionButton(name, () => { active = name; update(); }, ''));
  $('#report-controls').append(tabs);
  function update() {
    for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.textContent === active));
    const list = $('#report-list');
    list.replaceChildren();
    views[active](list, yearlyStats(items, year.value, scope.value), year.value, scope.value);
  }
  update();
}
