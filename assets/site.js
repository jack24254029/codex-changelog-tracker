'use strict';

const reviewCount = items.filter(x => x.pending).length;
$('#pending-count').textContent = '(' + reviewCount + ')';
$('#feed-kind').onchange = event => {
  const type = event.target.value;
  const name = type ? 'feed-' + type + '.xml' : 'feed.xml';
  $('#feed-link').value = home + name;
  $('#rss-panel a').href = location.protocol === 'file:' && type ? home + name : './' + name;
};

function freshness(now, timestamp, online) {
  if (!online) return '離線快照';
  if (now - Date.parse(timestamp) > 36 * 3600000) return '檢查逾時';
  return '最後檢查';
}

function updateStatus() {
  const status = freshness(Date.now(), checked, navigator.onLine);
  $('#freshness').textContent = status;
  $('#health-button').classList.toggle('warning', status !== '最後檢查');
}

function localTime(value) {
  return new Date(value).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
}

$('#health-button').onclick = () => {
  updateStatus();
  reportControls('同步狀態');
  const list = $('#report-list');
  list.append(node('h3', '', '官方來源上次檢查 · 台灣時間'),
    node('p', '', localTime(checked)),
    node('p', '', '每日預計 08:17 檢查，超過 36 小時未更新會顯示提醒。'),
    node('h3', '', '公開資料'),
    node('p', '', '已收錄 ' + items.length + ' 則，最近公告日期為 ' + items[0].date + '。'),
    node('p', '', '已核准的資料版本時間為 ' + localTime(synced) + '。'));
  const awaiting = window.CHANGELOG.awaiting;
  if (awaiting > 0) {
    list.append(node('p', '', '另有 ' + awaiting + ' 筆來源異動尚未納入正式站。'));
  }
  const todo = node('button', 'outline', '查看待補摘要（' + reviewCount + '）');
  todo.disabled = !reviewCount;
  todo.onclick = () => {
    $('#report').close();
    applyFilters('pending=1');
  };
  const repo = 'https://github.com/jack24254029/codex-changelog-tracker/';
  list.append(node('h3', '', '摘要待辦'), todo, node('p', '', '新公告先整理版本與關鍵字，完整摘要由維護者補上。'),
    source('檢視同步紀錄', repo + 'actions/workflows/site.yml'), source('查看待審 PR', repo + 'pulls'));
};
updateStatus();
window.addEventListener('online', updateStatus);
window.addEventListener('offline', updateStatus);
document.addEventListener('visibilitychange', updateStatus);
setInterval(updateStatus, 15 * 60 * 1000);

if (location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  const hadWorker = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadWorker) $('#reload').hidden = false;
  });
  $('#reload').onclick = () => location.reload();
  navigator.serviceWorker.register('./sw.js', {updateViaCache: 'none'}).catch(error => {
    console.warn('無法啟用離線閱讀', error);
  });
}
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  $('#install').hidden = false;
  $('#install').onclick = async () => {
    $('#install').hidden = true;
    await e.prompt();
  };
});
window.addEventListener('appinstalled', () => { $('#install').hidden = true; });
