'use strict';

function filterLink() {
  // Only include deliberately shared public filters. Keep search terms out of server logs.
  const values = {
    product, month, q: $('#search').value.trim(), tag: $('#tag').value, topic: $('#topic').value,
    day: $('#day').value, order: $('#sort').value === 'asc' ? 'asc' : '',
    important: readingFilters.important ? '1' : '', pending: $('#pending').checked ? '1' : '',
  };
  const params = new URLSearchParams(Object.entries(values).filter(([, value]) => value));
  return home + '#filters?' + params;
}

function applyFilters(fragment, local = null, scroll = true) {
  const params = new URLSearchParams(fragment);
  reset();
  if (['Codex', 'ChatGPT'].includes(params.get('product'))) product = params.get('product');
  $('#search').value = params.get('q') || '';
  for (const field of ['topic', 'tag']) {
    const select = $('#' + field);
    if ([...select.options].some(o => o.value === params.get(field))) select.value = params.get(field);
  }
  $('#day').value = params.get('day') || '';
  if (!$('#day').value && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month'))) month = params.get('month');
  if (params.get('order') === 'asc') $('#sort').value = 'asc';
  readingFilters.important = params.get('important') === '1';
  $('#pending').checked = params.get('pending') === '1';
  if (local) {
    readingFilters.saved = local.saved === true;
    readingFilters.unread = local.unread === true;
    following = local.following === true;
  }
  render();
  if (scroll) $('#browse').scrollIntoView();
}

const docs = 'https://learn.chatgpt.com/docs/';
const settingsHistory = {
  '0.175.0': 'config.toml 新增 tui.max_conversation_width，可限制終端機內對話與輸入框寬度。這版也宣布逐步停用 -c 與 --config 的部分用法。',
  '0.174.0': '啟用 features.tui_workspace 時可將任務清單停靠在對話旁並調整大小。',
  '0.173.0': '管理員可透過受管理的 requirements.toml 或 MDM 原則設定 features.daemon_updates。',
  '0.172.0': 'config.toml 支援為已連接應用程式的個別工具指定核准審查者。',
  '0.168.0': 'features.tui_workspace 可開啟並排對話，另有 features.image_generation_animation 旗標。',
  '0.167.2': 'Vertex AI 預設改為逐步傳送工具更新，可從 config.toml 的 features 區段調整。',
  '0.167.0': 'macOS 和 Windows 可從 /experimental 選擇套用系統的代理伺服器設定。',
  '0.161.0': 'Daybreak 增加 features.cli_daybreak 啟用選項。',
  '0.155.0': '支援的版本可從 /experimental 開啟實驗性語音功能。',
  '0.153.0': '新增預設關閉的 features.context_management.experimental_mode 設定。',
  '0.150.0': '未受信任的專案不再提供專案層級的 AGENTS.md 指示。',
};

const transitions = {
  'codex-2026-12-02-gpt-56-retirement': '12 月 23 日起，在受影響的舊對話傳送下一則訊息時，GPT-5.6 Sol 會切換到 GPT-6.2 Sol，GPT-5.6 Terra 會切換到 GPT-6.1 Terra。',
  'codex-2026-10-14-gpt-55-retirement': '當時官方建議可用時改用 GPT-6.1 Sol。以 API 金鑰登入的工作階段不受此公告影響。',
  'codex-2026-07-31': '當時官方建議 GPT-5.4 改用 GPT-5.6 Terra，mini 改用 GPT-5.6 Luna。Terra 後來另有退役公告。',
  'codex-2026-05-26': '公告當時列出的替代選項包括 GPT-5.5、GPT-5.4 和 GPT-5.4 mini，這些模型後來也有退役公告。',
};

function commandBox(command) {
  const box = node('div', 'command');
  const button = node('button', '', '複製');
  button.setAttribute('aria-label', '複製 ' + command);
  button.onclick = () => copy(command, '已複製指令');
  box.append(node('code', '', command), button);
  return box;
}

function guideRecord(list, heading, description, label, url) {
  const record = node('section', 'guide-record');
  record.append(node('h3', '', heading), node('p', '', description), source(label, url));
  list.append(record);
  return record;
}

function renderUpgrade(list, target) {
  const releases = items.filter(x => /^\d+\.\d+\.\d+$/.test(x.version))
    .sort((a, b) => versionOrder(b.version, a.version));
  if (!releases.length) {
    list.append(node('p', '', '目前沒有可用的 CLI 版號。'));
    return;
  }
  list.append(node('p', 'report-info', '本站最新收錄 Codex CLI ' + releases[0].version + ' · ' + releases[0].date));
  const row = releases.find(x => x.version === target) || releases[0];
  list.append(node('h3', '', '1. 檢查已安裝的版本'), commandBox('codex --version'),
    node('h3', '', '2. 透過 npm 安裝 ' + row.version),
    node('p', '', '適用於原本用 npm 安裝的使用者。此指令會變更全域安裝版本，若目前版本較新，執行後會降版。'),
    commandBox('npm install -g @openai/codex@' + row.version),
    node('h3', '', '3. 重新啟動 Codex'), node('p', '', '再次檢查版號，並查看這個版本的官方紀錄。'),
    source('版本紀錄', learn + row.id), source('其他安裝方式', docs + 'codex/cli'));
}

function renderSettings(list) {
  list.append(node('p', 'report-info', '按發行日期追蹤 CLI 設定與實驗性功能，個別選項可能已改名或移除。'),
    source('config.toml 說明', docs + 'config-file/config-basic'),
    source('AGENTS.md 說明', docs + 'agent-configuration/agents-md'));
  const filter = choice('setting-kind', '設定類型',
    [['', '全部設定'], ['config.toml', 'config.toml'], ['AGENTS.md', 'AGENTS.md'], ['功能旗標', '功能旗標']], update);
  const records = node('div');
  list.append(records);
  function update() {
    records.replaceChildren();
    for (const x of items.filter(x => x.settings?.length)) {
      if (filter.value && !x.settings.includes(filter.value)) continue;
      guideRecord(records, x.date + ' · CLI ' + x.version,
        settingsHistory[x.version] || '公告提及 ' + x.settings.join('、') + '，細節待整理。',
        '查看官方異動', learn + x.id);
    }
    if (!records.childElementCount) records.append(node('p', '', '尚無符合的設定紀錄。'));
  }
  update();
}

function renderModels(list) {
  const rows = items.filter(x => x.topic === '模型' || (x.topic === '服務公告' && /GPT[-‑]\d/.test(x.title + x.original)));
  list.append(node('p', 'report-info', '以下為公告日與當時的替代建議。實際可用模型取決於目前的方案與登入方式。'),
    source('目前模型說明', 'https://developers.openai.com/codex/models/'));
  const records = node('div');
  list.append(records);
  const filter = choice('model-kind', '事件', [['', '全部事件'], ['launch', '模型發布'], ['retire', '退役與預告']], update);
  const search = node('input');
  search.type = 'search';
  search.placeholder = '搜尋模型，例如 GPT-5.5';
  search.setAttribute('aria-label', '搜尋模型');
  search.id = 'model-search';
  search.oninput = update;
  $('#report-controls').append(search);
  function update() {
    records.replaceChildren();
    for (const x of rows) {
      if (filter.value === 'launch' && x.impact !== '模型發布') continue;
      if (filter.value === 'retire' && x.impact !== '退役與停用') continue;
      if (!normalize(x.title + ' ' + x.original).includes(normalize(search.value.trim()))) continue;
      const url = x.id.startsWith('help-') ? help + '#:~:text=' + encodeURIComponent(x.help) : learn + x.id;
      guideRecord(records, x.date + ' · ' + x.title, [x.summary, transitions[x.id]].filter(Boolean).join(' '), '官方公告', url);
    }
    if (!records.childElementCount) records.append(node('p', '', '找不到符合的模型事件。'));
  }
  update();
}

function renderExamples(list) {
  const commands = [
    ['檢查功能旗標', '在命令列列出目前版本認得的旗標、成熟階段和實際狀態。', 'codex features list'],
    ['確認對話環境', '在 Codex 互動介面輸入，檢查目前的工作階段設定。', '/status'],
    ['切換模型', '在互動介面查看可用的模型與推理程度。', '/model'],
    ['檢查檔案變更', '提交前，在互動介面檢視 Git 差異，包含尚未追蹤的檔案。', '/diff'],
    ['審查程式碼', '在互動介面選擇想檢查的變更範圍，再逐項核對結果。', '/review'],
  ];
  for (const [heading, description, command] of commands) {
    const record = guideRecord(list, heading, description, '指令說明', docs + 'developer-commands?surface=cli');
    record.lastElementChild.before(commandBox(command));
  }
}

function openGuide(section, target = '') {
  const views = { 升級指南: renderUpgrade, 設定異動: renderSettings, 模型沿革: renderModels, 使用範例: renderExamples };
  reportControls('開發指南');
  const tabs = node('div', 'guide-tabs');
  for (const name of Object.keys(views)) {
    const button = node('button', '', name);
    button.setAttribute('aria-pressed', String(name === section));
    button.onclick = () => openGuide(name);
    tabs.append(button);
  }
  $('#report-controls').append(tabs);
  views[section]($('#report-list'), target);
}
