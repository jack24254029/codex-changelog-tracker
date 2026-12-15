'use strict';

// Only describe transitions explicitly documented in a release. Default-on and GA are distinct.
const cliEvents = {
  '0.177.3': [['預設值', '內建模型目錄的預設模型改為 GPT-6.3 Astra。']],
  '0.175.0': [
    ['新增', 'config.toml 可設定 tui.max_conversation_width。'],
    ['棄用', '-c 和 --config 只適用於舊設定鍵。其他設定請改用專用旗標或 config.toml。'],
    ['移除', '舊指令 codex cloud、codex apply 已移除。非互動雲端執行可改用 codex exec --cloud。'],
  ],
  '0.174.0': [['調整', settingsHistory['0.174.0']]],
  '0.173.0': [['新增', settingsHistory['0.173.0']]],
  '0.172.0': [['新增', settingsHistory['0.172.0']], ['棄用', 'Code Mode 的主機連線改用 gRPC，code_mode_host_grpc 已棄用。']],
  '0.171.0': [['預設值', '終端機工作區預設啟用，可在主對話旁預覽文件、圖片與子代理程式記錄。']],
  '0.170.0': [['實驗中', '可在不同環境使用同名 MCP 伺服器。']],
  '0.168.0': [['新增', settingsHistory['0.168.0']], ['設定移轉', '使用 features.multi_agent 會收到提醒。若要停用子代理程式工具，請檢查 agents.enabled。']],
  '0.167.2': [['預設值', settingsHistory['0.167.2']]],
  '0.167.0': [['實驗中', settingsHistory['0.167.0']]],
  '0.165.0': [['實驗中', 'app-server API 加入附屬對話分支。']],
  '0.164.0': [['預設值', '預設啟用 Amazon Bedrock 設定精靈。']],
  '0.163.0': [['預設值', '符合資格的帳號預設啟用 Daybreak。']],
  '0.161.0': [['新增', settingsHistory['0.161.0']], ['預設值', '內建及 Amazon Bedrock 目錄預設選用 GPT-6.1 Sol。']],
  '0.159.1': [['預設值', '內建與 Bedrock 目錄將 GPT-6.1 Sol 列為預設模型。']],
  '0.159.0': [['移除', '移除自動追問建議和 tui.prompt_suggestions 設定，以及隨附的 plugin-creator 技能。']],
  '0.156.0': [['預設值', '語音對話與工作樹支援改為預設啟用。'], ['棄用', '已棄用的 friendly 和 pragmatic 個性設定不再選擇回覆風格。']],
  '0.155.1': [['預設值', '新建本機工作階段預設關閉推理摘要。']],
  '0.155.0': [['實驗中', settingsHistory['0.155.0']]],
  '0.154.0': [['實驗中', '工作樹支援可為新工作階段或分支建立獨立工作目錄。'], ['移除', '先前已棄用的 codex mcp-server 入口已移除。']],
  '0.153.0': [['新增', settingsHistory['0.153.0']]],
  '0.150.0': [['相容性', settingsHistory['0.150.0']]],
};

function analyzeUpgrade(rows) {
  const events = rows.flatMap(row => (cliEvents[row.version] || []).map(([kind, text]) => ({ row, kind, text })));
  const risk = events.filter(e => ['移除', '棄用', '改名', '設定移轉', '相容性'].includes(e.kind));
  for (const row of rows) {
    if (row.impact === '不相容變更' && !risk.some(e => e.row === row)) {
      risk.push({ row, kind: row.impact, text: row.summary });
    }
  }
  const features = rows.filter(x => x.sources?.官方日誌?.新功能);
  const fixes = rows.filter(x => x.sources?.官方日誌?.問題修正 || x.kind === '問題修正');
  const platforms = ['Windows', 'WSL', 'macOS', 'Linux'].map(name =>
    [name, rows.filter(x => x.platforms?.includes(name))]);
  const checklist = [
    '先用 codex --version 核對目前版號，保留設定檔備份和原本的安裝方式。',
    ...risk.map(e => e.row.version + ' · ' + e.kind + '　' + e.text),
    '升級後再次核對版本，用 codex features list 檢查旗標並測試常用工作流程。',
  ];
  return { features, fixes, risk, events, checklist, platforms };
}

function upgradeMarkdown(rows, from, to) {
  const { features, fixes, events, checklist, platforms } = analyzeUpgrade(rows);
  const versions = set => set.map(x => x.version).join('、') || '無明確紀錄';
  return ['# Codex CLI 升級分析 · ' + from + '（不含）→ ' + to + '（含）',
    '依本站收錄的官方發行重點整理，同版可包含多類變更。請另核對原始差異。',
    '## 升級檢查', ...checklist.map(line => '- [ ] ' + line),
    '## 變更類型', '新功能　' + versions(features), '問題修正　' + versions(fixes),
    '## 設定與功能沿革', ...events.map(e => '- [' + e.row.version + '](' + learn + e.row.id + ') · ' + e.kind + '　' + e.text),
    '## 公告提及的平台', ...platforms.map(([name, set]) => name + '　' + versions(set)),
    '## 完整版本清單', markdownEntries(rows)].join('\n\n');
}

function upgradePanel(rows, from, to) {
  const box = node('section', 'upgrade-analysis');
  const { features, fixes, events, checklist, platforms, risk } = analyzeUpgrade(rows);
  box.append(node('h3', '', '升級前檢查 · ' + risk.length + ' 項相容性提醒'));
  for (const text of checklist) {
    const label = node('label', '', text);
    const input = node('input');
    input.type = 'checkbox';
    label.prepend(input);
    box.append(label);
  }
  function section(title) {
    const group = node('details', 'analysis-group');
    group.append(node('summary', '', title));
    box.append(group);
    return group;
  }
  const changes = section('新功能 ' + features.length + ' 版 · 問題修正 ' + fixes.length + ' 版');
  changes.append(node('p', '', '依官方章節分類，同一版本可能包含兩類異動。版本連結會開啟原文。'));
  function links(parent, name, set) {
    const line = node('div', 'release-links');
    line.append(node('strong', '', name));
    if (!set.length) line.append(node('span', '', '未明確提及'));
    for (const x of set) line.append(source(x.version, learn + x.id));
    parent.append(line);
  }
  links(changes, '新功能', features);
  links(changes, '問題修正', fixes);
  links(changes, '相容性', [...new Set(risk.map(e => e.row))]);
  const timeline = section('設定與實驗功能沿革 · ' + events.length + ' 項');
  timeline.append(node('p', '', '依公告當時的狀態整理。預設啟用與正式推出分別記錄，未明載的變化不推測。'));
  const filter = node('select', 'event-select');
  filter.setAttribute('aria-label', '異動類型');
  filter.add(new Option('全部異動', ''));
  for (const name of ['新增', '調整', '改名', '設定移轉', '預設值', '棄用', '移除', '相容性', '實驗中', '正式推出', '退役']) {
    filter.add(new Option(name, name));
  }
  const results = node('div', 'event-results');
  filter.onchange = () => {
    results.replaceChildren();
    for (const {row, kind, text} of events) {
      if (filter.value && filter.value !== kind) continue;
      guideRecord(results, row.date + ' · ' + row.version + ' · ' + kind, text, '官方公告', learn + row.id);
    }
    if (!results.childElementCount) results.append(node('p', '', '這段版本範圍尚無明確紀錄。'));
  };
  timeline.append(filter, results);
  filter.onchange();
  const systems = section('平台影響 · Windows、WSL、macOS、Linux');
  systems.append(node('p', '', '列出發行重點明確提及該平台的版本。其他通用變更也可能影響你的環境。'));
  for (const [name, set] of platforms) links(systems, name, set);
  const download = actionButton('下載升級報告（Markdown）', () =>
    downloadText('codex-' + from + '-to-' + to + '.md', upgradeMarkdown(rows, from, to)));
  download.id = 'upgrade-download';
  box.append(download);
  return box;
}
