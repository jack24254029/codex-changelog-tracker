(() => {
  const get = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const rows = window.CHANGELOG.items;
  const check = (ok, label) => { if (!ok) throw new Error(label); };
  function change(selector, value) {
    const el = get(selector);
    el.value = value;
    el.dispatchEvent(new Event(selector === '#search' ? 'input' : 'change'));
  }


  check(all('.entry').length === 24, 'first page');
  get('#more').click();
  check(all('.entry').length === 48, 'pagination');
  for (const product of ['Codex', 'ChatGPT']) {
    get('[data-product="' + product + '"]').click();
    check(get('#reset-summary').hidden === (product === 'ChatGPT'), 'reset banner scope');
    const expected = rows.filter(x => x.products.includes(product));
    check(get('#result').textContent.includes(String(expected.length)), 'total for ' + product);
    check(all('.entry').every((el, i) => el.id === expected[i].id), 'filter ' + product);
    change('#search', '0.177.4');
    check(all('.entry').length === Number(product === 'Codex'), 'version intersection');
    get('#clear-query').click();
    change('#search', '共用使用額度');
    check(get('#codex-2026-12-14-chat-and-work'), 'shared announcement');
    get('#clear-query').click();
  }
  get('[data-product=""]').click();
  get('#filter-button').click();
  change('#topic', 'CLI');
  change('#day', '2026-12-12');
  get('#done').click();
  check(all('.entry').length === 1 && get('.entry .Codex'), 'category and day');
  change('#search', '搜尋不存在項目');
  check(get('.empty'), 'empty state');
  get('.empty button').click();
  change('#mobile-date', '2025-05');
  check(all('.entry').length >= 2, 'month');
  get('#expand').click();
  check(all('.detail').every(x => !x.hidden), 'expand');
  get('#expand').click();
  check(all('.detail').every(x => x.hidden), 'collapse');
  get('.card-head').click();
  check(get('.detail a').href.startsWith('https://learn.chatgpt.com/'), 'official link');
  get('#theme').click();
  check(document.documentElement.dataset.theme === 'dark', 'dark theme');
  get('#theme').click();
  get('#reset').click();
  change('#sort', 'asc');
  check(get('.entry').id === rows.at(-1).id, 'sort');
  check(document.documentElement.scrollWidth <= innerWidth, 'layout overflow');
  get('#reset').click();
  const storage = {};
  const access = () => ({ getItem: key => storage[key] ?? null, setItem: (key, value) => { storage[key] = value; } });
  const fail = () => { throw Error('storage'); };
  check(!loadReader(rows.slice(1), access, fail).unread.size, 'first visit');
  check(loadReader(rows, access, fail).unread.has(rows[0].id), 'new item after refresh');
  check(!loadReader(rows, fail, () => {}).unread.size, 'private window');
  get('.bookmark').click();
  get('#saved').click();
  check(all('.entry').length === 1, 'saved filter');
  get('.card-head').click();
  get('.mark').click();
  get('#unread').click();
  check(all('.entry').length === 1 && get('#unread span').textContent === '1', 'unread');
  get('#mark-all').click();
  get('.bookmark').click();
  check(get('.empty'), 'remove last bookmark');
  get('#reset').click();
  get('#important').click();
  check(all('.entry').every(el => el.querySelector('.impact')), 'importance');
  get('#important').click();
  change('#tag', 'WSL');
  check(all('.entry').length > 0 && all('.entry').every(el => el.textContent.includes('#WSL')), 'tags');
  get('#reset').click();
  get('#weekly').click();
  change('#week', '2026-12-14');
  change('#weekly-product', 'Codex');
  check(get('#report').open && get('.report-item').textContent.includes('共用使用額度'), 'weekly');
  check(monday('2027-01-03') === '2026-12-28', 'week crossing year');
  get('#dismiss').click();
  get('#compare').click();
  change('#from-version', '0.177.0');
  change('#to-version', '0.177.4');
  check(all('.report-item').length === 3 && get('.report-item').textContent.includes('0.177.4'), 'version range');
  check(versionOrder('0.10.0', '0.9.0') > 0, 'numeric version order');
  change('#to-version', '0.176.1');
  check(!get('.report-item') && get('.report-info').textContent.includes('高於'), 'invalid range');
  get('#dismiss').click();
  get('[data-product="Codex"]').click();
  change('#tag', 'MCP');
  change('#search', '測試 & # /?');
  get('#unread').click();
  get('#saved').click();
  const link = filterLink();
  check(!link.includes('saved') && !link.includes('unread'), 'share privacy');
  applyFilters(new URL(link).hash.slice(9));
  check(get('#search').value === '測試 & # /?' && get('#tag').value === 'MCP'
    && get('[data-product="Codex"]').getAttribute('aria-pressed') === 'true', 'filter restore');
  applyFilters('product=nothing&month=bad&tag=bad&order=unknown');
  check(all('.entry').length === 24, 'ignore invalid filters');
  get('#guide').click();
  check(get('#report-list').textContent.includes('npm install -g @openai/codex@'), 'version install');
  all('.guide-tabs button')[1].click();
  check(get('#report').scrollWidth <= get('#report').clientWidth, 'long setting names wrap');
  change('#setting-kind', 'AGENTS.md');
  check(get('.guide-record').textContent.includes('0.150.0'), 'settings history');
  all('.guide-tabs button')[2].click();
  change('#model-kind', 'retire');
  get('#model-search').value = 'GPT-5.6';
  get('#model-search').dispatchEvent(new Event('input'));
  check(get('.guide-record').textContent.includes('GPT-6.2 Sol'), 'model replacements');
  all('.guide-tabs button')[3].click();
  check(all('.command').length >= 5 && get('#report').scrollWidth <= get('#report').clientWidth, 'examples fit dialog');
  get('#dismiss').click();
  get('#compare').click();
  change('#from-version', '0.175.0');
  change('#to-version', '0.177.1');
  check(get('#upgrade-download') && !get('.upgrade-analysis').textContent.includes('codex apply'), 'lower boundary');
  change('#from-version', '0.154.0');
  const analysis = analyzeUpgrade(releaseRange(rows.filter(x => x.version), '0.154.0', '0.177.1'));
  check(analysis.features.length && analysis.fixes.length && analysis.risk.some(e =>
    e.text.includes('codex apply')), 'group changes and deprecations');
  check(analysis.platforms.find(([name]) => name === 'WSL')[1].some(x => x.version === '0.175.0'), 'WSL');
  all('.analysis-group').forEach(group => { group.open = true; });
  change('.event-select', '實驗中');
  check(get('.event-results').textContent.includes('語音'), 'experimental timeline');
  change('.event-select', '改名');
  check(!get('.event-results').textContent.includes('預設值'), 'filter events');
  check(get('#report').scrollWidth <= get('#report').clientWidth, 'upgrade dialog width');
  const md = upgradeMarkdown(releaseRange(rows.filter(x => x.version), '0.174.0', '0.175.0'), '0.174.0', '0.175.0');
  check(md.includes('- [ ]') && md.includes('codex apply') && md.includes('WSL') && !md.includes('0.173.0'), 'upgrade report');
  get('.upgrade-link').click();
  check(get('#report-list').textContent.includes('@openai/codex@0.177.1'), 'selected target');
  get('#dismiss').click();
  get('#health-button').click();
  check(get('#report').open && get('#report-list').textContent.includes('公開資料'), 'sync status');
  get('#dismiss').click();
  const stamp = '2026-01-01T00:00Z';
  check(freshness(Date.parse(stamp) + 37 * 3600000, stamp, true) === '檢查逾時', 'stale check');
  check(freshness(Date.now(), stamp, false) === '離線快照', 'offline status');
  get('#pending').click();
  check(all('.entry').length === Math.min(24, rows.filter(x => x.pending).length), 'pending reviews');
  check(filterLink().includes('pending=1'), 'pending sharing');
  get('#reset').click();
  change('#feed-kind', 'important');
  check(get('#feed-link').value.endsWith('feed-important.xml'), 'targeted feed');
  const sample = card({ ...rows[0], published: '2026-01-01',
    revisions: [{ detected: stamp, changes: ['官方日誌 · 修改問題修正'] }] });
  check(sample.querySelector('.revision-history').textContent.includes('初次發布 2026-01-01') &&
    sample.textContent.includes('修改問題修正'), 'source revisions');
  get('#profile').click();
  get('.watch-group input[value="Codex"]').click();
  get('.watch-group input[value="CLI"]').click();
  get('.watch-group input[value="AGENTS.md"]').click();
  get('#view-watch').click();
  const expectedWatch = rows.filter(x => x.products.includes('Codex') && x.topic === 'CLI' && x.settings?.includes('AGENTS.md'));
  check(expectedWatch.length && get('.entry').id === expectedWatch[0].id, 'watch intersection');
  check(!filterLink().includes('AGENTS') && !filterLink().includes('following'), 'watch privacy');
  get('#profile').click();
  all('.guide-tabs button')[1].click();
  get('#preset-name').value = '我的 CLI';
  get('#report-list button').click();
  change('#start-page', 'preset:我的 CLI');
  get('#dismiss').click();
  get('#reset').click();
  check(loadHome() && get('.entry').id === expectedWatch[0].id, 'home preset');
  get('#profile').click();
  all('.guide-tabs button')[1].click();
  get('.preset-row .text-action').click();
  check(!loadHome(), 'remove start preset');
  all('.guide-tabs button')[0].click();
  get('#report-list .text-action').click();
  all('.guide-tabs button')[2].click();
  check(get('.report-item') && get('#report').scrollWidth <= get('#report').clientWidth, 'reading history');
  all('.guide-tabs button')[3].click();
  check(get('.backup-file') && get('#report').scrollWidth <= get('#report').clientWidth, 'backup controls');
  get('#dismiss').click();
  get('#reset').click();
  const before = readingBackup();
  let rejected = false;
  try { importReading('{"format":"changelog-reading-v1","saved":[],"recent":[42]}'); } catch { rejected = true; }
  check(rejected && before === readingBackup(), 'invalid backup preserves records');
  check(importReading(before) === 0, 'reimport deduplicates');
  check(importReading(JSON.stringify({ format: 'changelog-reading-v1',
    saved: [rows[0].id, rows[0].id, 'ignored'], recent: [] })) === 1, 'merge backup');
  get('.bookmark').click();
  check(markdownEntries(rows.slice(0, 1)).includes(home + '#' + rows[0].id), 'summary links');
  const sampleStats = yearlyStats([
    {date:'2024-02-29', products:['Codex','ChatGPT'], tags:['Git'], kind:'改善', version:'1.0'},
    {date:'2024-02-29', products:['Codex'], tags:['Git'], kind:'改善', version:'1.1'},
    {date:'2024-03-04', products:['Codex'], tags:[], kind:'問題修正', version:'1.2'},
    {date:'2023-12-31', products:['ChatGPT'], tags:[], kind:'改善', version:''},
  ], '2024', '');
  check(sampleStats.days.size === 2 && sampleStats.months[1].total === 2 && sampleStats.shared === 1 &&
    sampleStats.codex === 3 && sampleStats.chatgpt === 1 && sampleStats.tags.get('Git') === 2, 'deduplicated statistics');
  check(sampleStats.intervals.min === 0 && sampleStats.intervals.max === 4 &&
    sampleStats.intervals.median === 2 && sampleStats.intervals.mean === 2, 'intervals and leap day');
  const sampleGrid = node('div');
  renderCalendar(sampleGrid, sampleStats, '2024', '');
  check(sampleGrid.querySelectorAll('.heat-day').length === 366 &&
    sampleGrid.querySelector('[data-date="2024-02-29"]').title.includes('2 則'), 'leap year heatmap');
  check(!yearlyStats([], '2023', '').intervals && !releaseIntervals([{version:'1.0',date:'2023-01-01'}]), 'insufficient versions');
  get('#stats').click();
  change('#stats-year', '2026');
  change('#stats-product', 'ChatGPT');
  const expectedYear = rows.filter(x => x.date.startsWith('2026-') && x.products.includes('ChatGPT'));
  check(get('.metrics strong').textContent === String(expectedYear.length) &&
    all('.month-bar strong').reduce((n, el) => n + Number(el.textContent), 0) === expectedYear.length, 'product trend');
  check(all('.heat-day').length === 365 && get('#report').scrollWidth <= get('#report').clientWidth, 'heatmap contained');
  all('.guide-tabs button')[1].click();
  check(get('.ranking-bar').textContent.includes('%'), 'kind share');
  all('.guide-tabs button')[2].click();
  check(get('.model-event a').href.startsWith('https://'), 'model event sources');
  all('.guide-tabs button')[0].click();
  const activeDate = get('button.heat-day').dataset.date;
  get('button.heat-day').click();
  check(!get('#report').open && get('#day').value === activeDate &&
    all('.entry').length === Math.min(24, expectedYear.filter(x => x.date === activeDate).length), 'day drill-down');
  get('#stats').click();
  change('#stats-year', '2026');
  get('.month-bar:enabled').click();
  check(matches.every(x => x.date.startsWith(expectedYear.at(-1).date.slice(0, 7)) && x.products.includes('ChatGPT')), 'month drill-down');
  get('#reset').click();
  const regular = { id:'1', reset_type:'regular', announced_at:'2025-12-31T16:05:00Z',
    source:{type:'x_post', url:'https://x.com/thsottiaux/status/1'} };
  const banked = { ...regular, id:'2', reset_type:'banked', announced_at:'2026-01-01T01:05:00Z' };
  const observed = { ...banked, id:'3', source:{ type:'observed' } };
  check(resetDay(regular, 'TW') === '2026-01-01' && resetDay(regular, 'UTC') === '2025-12-31', 'reset day boundaries');
  check(resetIntervals([regular, banked]).mean === 0.375 && !resetIntervals([regular]) && !resetIntervals([]), 'reset intervals');
  check(!resetRecord(observed, 'TW').querySelector('a'), 'no missing-source links');
  check(noticeTime({scheduled_for:null}, 'TW').includes('時間未定') &&
    noticeTime({scheduled_for:regular.announced_at}, 'TW', Date.parse(banked.announced_at)).includes('待確認'), 'no automatic completion');
  const failed = resetHealth({snapshot:stamp}, {failed:true}, false, Date.parse(stamp)+37*3600000);
  check(['來源檢查異常','資料可能過期','離線快照'].every(label => failed.includes(label)), 'reset status');
  const current = window.CODEX_RESETS;
  check(current && current.items.length > 0 && get('#reset-summary a').href === resetProvider, 'approved reset archive');
  get('#view-resets').click();
  check(get('#report').open && get('.reset-credits a') && get('#reset-evidence').value === 'posts', 'reset dialog');
  check(get('#report-list .stats-note').textContent.includes('共 ' + current.items.filter(x => !isObserved(x)).length + ' 則'), 'observations excluded');
  change('#reset-evidence','all');
  check(get('#report-list .stats-note').textContent.includes('共 ' + current.items.length + ' 則'), 'observations included');
  check(get('#report').scrollWidth <= get('#report').clientWidth, 'reset layout fits');
  get('#dismiss').click();
  const original = resetArchive.items;
  const scheduled = resetArchive.scheduled;
  try {
    resetArchive.items = [observed, banked, regular];
    resetArchive.scheduled = { ...regular, id:'4', scheduled_for:null };
    get('#view-resets').click();
    check(get('#reset-notice').textContent.includes('時間未定') && all('.reset-history .reset-record').length === 2, 'exclude scheduled');
    get('button.reset-mixed').click();
    check(all('.reset-history .reset-record').length === 2 && get('.reset-clear'), 'both types on the same day');
    get('.reset-clear').click();
    change('#reset-zone','UTC');
    change('#reset-year','2025');
    check(all('.reset-history .reset-record').length === 1 && get('.reset-history .regular'), 'UTC year');
    change('#reset-kind','banked');
    check(get('.reset-empty'), 'no matching resets');
    change('#reset-year','2026');
    change('#reset-evidence','observed');
    check(get('.observed-label') && !get('.reset-history a'), 'observations only');
    get('#dismiss').click();
    resetArchive.items = [];
    resetArchive.scheduled = null;
    get('#view-resets').click();
    check(get('.reset-empty').textContent.includes('尚無已審核資料'), 'empty reset snapshot');
    get('#dismiss').click();
  } finally {
    resetArchive.items = original;
    resetArchive.scheduled = scheduled;
  }
  return 'passed';
})()
