// Use Chrome's debugging pipe for an isolated, dependency-free smoke test.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const live = process.argv.includes('--live');
const profile = mkdtempSync(join(tmpdir(), 'tracker-test-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', [
  '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
  '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const ended = once(chrome, 'exit');
let sequence = 0, buffer = '';
const replies = new Map();
let phase = '啟動 Chrome';
let lastCommand = '';
let failure;
let timer;
function deadline(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    failure = new Error(phase + ' 逾時，最後指令為 ' + lastCommand);
    chrome.kill();
  }, ms);
}
function failPending(reason) {
  failure ??= new Error(phase + ' 期間 Chrome 中斷，狀態為 ' + reason);
  for (const { fail } of replies.values()) fail(failure);
  replies.clear();
}
chrome.once('exit', (code, signal) => failPending(signal || code));
for (const pipe of [chrome.stdio[3], chrome.stdio[4]]) {
  pipe.on('error', error => failPending(error.code));
}
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  const messages = (buffer + chunk).split('\0');
  buffer = messages.pop();
  for (const message of messages) {
    const { id, result, error } = JSON.parse(message);
    if (!replies.has(id)) continue;
    const { done, fail } = replies.get(id);
    replies.delete(id);
    if (error) fail(new Error(error.message));
    else done(result);
  }
});

function command(method, params = {}, sessionId) {
  if (failure) throw failure;
  lastCommand = method;
  const id = ++sequence;
  return new Promise((done, fail) => {
    replies.set(id, { done, fail });
    chrome.stdio[3].write(JSON.stringify({ method, params, id, sessionId }) + '\0');
  });
}

// Serve only public build files on a short-lived loopback port during this test.
const server = createServer((req, res) => {
  const match = /^\/tracker\/((?:assets\/)?[a-z0-9.-]*)$/i.exec(req.url);
  if (!match || match[1].includes('..')) return res.writeHead(404).end();
  const file = match[1] || 'index.html';
  const mime = { js: 'text/javascript', css: 'text/css', html: 'text/html', png: 'image/png',
    svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
  try {
    const data = readFileSync(join('dist', file));
    res.writeHead(200, {'Content-Type': mime[file.split('.').pop()] || 'text/plain'}).end(data);
  } catch { res.writeHead(404).end(); }
});

try {
  // Give cold CI machines extra time before starting the interaction budget.
  deadline(90000);
  const info = await command('Browser.getVersion');
  console.log('瀏覽器已就緒', info.product);
  const script = readFileSync('tests/browser.js', 'utf8');
  for (const width of [320, 390, 1440]) {
    phase = width + 'px 載入頁面';
    const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => command(method, params, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    const url = live ? 'https://jack24254029.github.io/codex-changelog-tracker/' :
      pathToFileURL(resolve('dist/index.html')).href;
    await send('Page.navigate', { url });
    for (;;) {
      await new Promise(done => setTimeout(done, 75));
      const ready = await send('Runtime.evaluate', {
        expression: "document.readyState === 'complete' && location.href === " + JSON.stringify(url),
      });
      if (ready.result.value) break;
    }
    phase = width + 'px 操作測試';
    deadline(30000);
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: script });
    if (result.value !== 'passed') {
      throw new Error(width + 'px ' + (exceptionDetails?.exception?.description || '測試失敗'));
    }
    console.log(width + 'px 瀏覽器測試通過');
    await command('Target.closeTarget', { targetId });
  }
  if (!live) await testOffline(script);
} finally {
  clearTimeout(timer);
  if (server.listening) server.close();
  chrome.kill();
  await ended;
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}

async function testOffline(script) {
  phase = '離線操作測試';
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const site = 'http://127.0.0.1:' + server.address().port + '/tracker/';
  const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
  const send = (name, params) => command(name, params, sessionId);
  async function navigate(url, condition) {
    await send('Page.navigate', { url });
    for (let attempt = 0; attempt < 80; attempt++) {
      await new Promise(done => setTimeout(done, 100));
      const { result } = await send('Runtime.evaluate', { expression: condition });
      if (result.value) return;
    }
    throw new Error('離線驗證失敗 ' + condition);
  }
  await navigate(site, 'navigator.serviceWorker?.controller && document.querySelectorAll(".entry").length > 0');
  await navigate('about:blank', 'location.href === "about:blank"');
  server.close();
  server.closeAllConnections();
  await navigate(site + 'index.html', 'document.querySelectorAll(".entry").length === 24 && navigator.serviceWorker.controller != null');
  const offline = await send('Runtime.evaluate', {expression: script});
  if (offline.result.value !== 'passed') throw Error(offline.exceptionDetails?.exception?.description || '離線操作失敗');
  console.log('離線讀取與操作測試通過');
}
