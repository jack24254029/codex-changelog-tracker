'use strict';

const watchGroups = {
  產品: ['Codex', 'ChatGPT'],
  平台: ['Windows', 'WSL', 'macOS', 'Linux', 'iOS', 'Android'],
  類型: ['CLI', '桌面版', '行動版', '整合工具', '模型', '服務公告', '功能更新'],
  主題: ['MCP', 'Skills', 'Hooks', 'AGENTS.md', 'config.toml', '功能旗標', 'Git', 'GitHub',
    '外掛', '自動化', 'IDE', 'API', '代理程式', '用量', '雲端', '語音'],
};

function readProfile(raw) {
  const watch = {};
  for (const [group, options] of Object.entries(watchGroups)) {
    const selected = raw?.watch?.[group];
    watch[group] = options.filter(v => Array.isArray(selected) && selected.includes(v));
  }
  const presets = Array.isArray(raw?.presets) ? raw.presets.filter(p =>
    typeof p?.name === 'string' && typeof p?.query === 'string') : [];
  return { watch, presets, start: typeof raw?.start === 'string' ? raw.start : '' };
}

function follows(x, watch) {
  const labels = [...x.products, ...x.tags, ...(x.platforms || []), x.topic, ...(x.settings || [])];
  return Object.values(watch).every(values => !values.length || values.some(tag => labels.includes(tag)));
}

function loadHome() {
  const { start, presets } = reader.profile;
  const selected = presets.find(p => 'preset:' + p.name === start);
  if (selected) applyFilters(selected.query, selected, false);
  else if (start === 'following' || start === 'saved' || start === 'unread') {
    applyFilters('', { [start]: true }, false);
  } else return false;
  return true;
}

function downloadText(name, body, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([body], { type: type + ';charset=utf-8' }));
  const link = node('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function markdownEntries(rows) {
  return rows.map(x => '### ' + x.date + ' · ' + x.title + '\n\n' + x.summary +
    (x.points.length ? '\n\n' + x.points.map(p => '- ' + p).join('\n') : '') +
    '\n\n[閱讀公告](' + home + '#' + x.id + ')').join('\n\n');
}

function readingBackup() {
  return JSON.stringify({ format: 'changelog-reading-v1', saved: [...reader.saved], recent: reader.recent }, null, 2);
}

function importReading(text) {
  const backup = JSON.parse(text);
  if (backup?.format !== 'changelog-reading-v1' || ![backup.saved, backup.recent].every(
    group => Array.isArray(group) && group.every(id => typeof id === 'string'))) throw Error('格式錯誤');
  const ids = new Set(items.map(x => x.id));
  const before = reader.saved.size + reader.recent.length;
  for (const id of backup.saved) if (ids.has(id)) reader.saved.add(id);
  for (const id of new Set(backup.recent)) {
    if (ids.has(id) && !reader.recent.includes(id)) reader.recent.push(id);
  }
  reader.persist();
  render();
  return reader.saved.size + reader.recent.length - before;
}

function actionButton(text, handler, style = 'outline') {
  const button = node('button', style, text);
  button.onclick = handler;
  return button;
}

function openProfile(tab = '追蹤項目') {
  reportControls('追蹤中心');
  const tabs = node('div', 'guide-tabs');
  const list = $('#report-list');
  for (const label of ['追蹤項目', '常用篩選', '閱讀紀錄', '備份匯出']) {
    const button = actionButton(label, () => openProfile(label), '');
    button.setAttribute('aria-pressed', String(tab === label));
    tabs.append(button);
  }
  $('#report-controls').append(tabs);
  const profile = reader.profile;
  const close = () => $('#report').close();
  const notice = node('p', 'report-info');
  if (tab === '追蹤項目') {
    list.append(node('p', '', '同一組選一項符合即可，不同組須同時符合。留空表示不限，變更會自動儲存在這個瀏覽器。'));
    const show = actionButton('只看追蹤', () => {
      close();
      applyFilters('', { following: true });
    });
    show.id = 'view-watch';
    const update = () => {
      show.textContent = '只看追蹤（' + items.filter(x => follows(x, profile.watch)).length + '）';
    };
    for (const [group, options] of Object.entries(watchGroups)) {
      const field = node('fieldset', 'watch-group');
      field.append(node('legend', '', group));
      for (const tag of options) {
        const label = node('label', '', tag);
        const box = node('input');
        box.type = 'checkbox';
        box.value = tag;
        box.checked = profile.watch[group].includes(tag);
        box.onchange = () => {
          profile.watch[group] = [...field.querySelectorAll(':checked')].map(x => x.value);
          reader.persist();
          update();
          if (following) render();
        };
        label.prepend(box);
        field.append(label);
      }
      list.append(field);
    }
    update();
    const controls = node('div', 'watch-actions');
    list.append(controls);
    controls.append(show, actionButton('清空追蹤條件', () => {
      profile.watch = readProfile().watch;
      reader.persist();
      render();
      openProfile();
    }, 'text-action'));
  } else if (tab === '常用篩選') {
    const presets = profile.presets;
    const start = choice('start-page', '下次開啟首頁時顯示', [
      ['', '全部更新'], ['following', '只看追蹤'], ['saved', '收藏'], ['unread', '未讀'],
      ...presets.map(p => ['preset:' + p.name, '常用 · ' + p.name]),
    ], () => { profile.start = start.value; reader.persist(); });
    start.value = profile.start;
    const name = node('input', 'preset-name');
    name.id = 'preset-name';
    name.placeholder = '命名目前的篩選，例如「CLI 未讀」';
    name.setAttribute('aria-label', '篩選名稱');
    name.maxLength = 32;
    const save = actionButton('儲存目前篩選', () => {
      const value = name.value.trim();
      if (!value || presets.some(p => p.name === value)) {
        notice.textContent = '請使用尚未出現的名稱。';
        return;
      }
      presets.push({ name: value, query: filterLink().split('#filters?')[1], following,
        saved: readingFilters.saved, unread: readingFilters.unread });
      reader.persist();
      openProfile(tab);
    });
    list.append(node('p', '', '先在首頁設定篩選，再來這裡儲存。公開連結會優先於首頁偏好。'), name, save, notice);
    for (const preset of presets) {
      const row = node('div', 'preset-row');
      row.append(actionButton(preset.name, () => { close(); applyFilters(preset.query, preset); }, 'preset'),
        actionButton('移除', () => {
          if (profile.start === 'preset:' + preset.name) profile.start = '';
          presets.splice(presets.indexOf(preset), 1);
          reader.persist();
          openProfile(tab);
        }, 'text-action'));
      list.append(row);
    }
  } else if (tab === '閱讀紀錄') {
    const byId = new Map(items.map(x => [x.id, x]));
    list.append(node('p', '', '按最近開啟順序排列。只記錄單篇閱讀，全部展開不會加入紀錄。'));
    if (!reader.recent.length) list.append(node('p', 'report-info', '目前沒有閱讀紀錄。'));
    for (const id of reader.recent) {
      const x = byId.get(id);
      list.append(actionButton(x.date + ' · ' + x.title, () => {
        close();
        if (location.hash === '#' + id) followHash();
        else location.hash = id;
      }, 'report-item'));
    }
  } else {
    const file = node('input', 'backup-file');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.setAttribute('aria-label', '匯入收藏與閱讀紀錄');
    file.onchange = async () => {
      const data = file.files[0];
      if (!data) return;
      try {
        if (data.size > 1000000) throw Error();
        notice.textContent = '已合併 ' + importReading(await data.text()) + ' 筆紀錄。';
      } catch { notice.textContent = '請選擇本站匯出的 JSON 備份，大小須在 1 MB 以內。'; }
      file.value = '';
    };
    const exportMd = actionButton('下載 ' + matches.length + ' 則摘要', () =>
      downloadText('changelog.md', '# 更新摘要\n\n' + markdownEntries(matches)));
    exportMd.disabled = !matches.length;
    list.append(node('h3', '', '匯出 Markdown'), node('p', '', '包含目前篩選的所有結果及文章連結。'), exportMd,
      node('h3', '', '收藏與閱讀紀錄'), node('p', '', '備份僅含文章識別碼。匯入會合併現有紀錄、略過未知項目，保留未讀狀態。檔案僅在本機處理。'),
      actionButton('下載 JSON 備份', () => downloadText('reading.json', readingBackup(), 'application/json')),
      file, notice);
  }
}
