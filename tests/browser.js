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
  return 'passed';
})()
