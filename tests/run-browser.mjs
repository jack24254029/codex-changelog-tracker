// Use Chrome's debugging pipe for an isolated, dependency-free smoke test.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const profile = mkdtempSync(join(tmpdir(), 'tracker-test-'));
const chrome = spawn(process.env.CHROME || 'google-chrome', [
  '--headless', '--disable-gpu', '--disable-background-networking', '--no-first-run',
  '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const ended = once(chrome, 'exit');
let sequence = 0, buffer = '';
const replies = new Map();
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
  const id = ++sequence;
  return new Promise((done, fail) => {
    replies.set(id, { done, fail });
    chrome.stdio[3].write(JSON.stringify({ method, params, id, sessionId }) + '\0');
  });
}

const timeout = setTimeout(() => { chrome.kill(); throw new Error('Chrome 測試逾時'); }, 30000);
try {
  const script = readFileSync('tests/browser.js', 'utf8');
  for (const width of [320, 390, 1440]) {
    const { targetId } = await command('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await command('Target.attachToTarget', { targetId, flatten: true });
    const send = (method, params) => command(method, params, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    const url = pathToFileURL(resolve('dist/index.html')).href;
    await send('Page.navigate', { url });
    for (;;) {
      await new Promise(done => setTimeout(done, 75));
      const ready = await send('Runtime.evaluate', {
        expression: "document.readyState === 'complete' && location.protocol === 'file:'",
      });
      if (ready.result.value) break;
    }
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: script });
    if (result.value !== 'passed') {
      throw new Error(width + 'px ' + (exceptionDetails?.exception?.description || '測試失敗'));
    }
    console.log(width + 'px 瀏覽器測試通過');
    await command('Target.closeTarget', { targetId });
  }
} finally {
  chrome.kill();
  await ended;
  clearTimeout(timeout);
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
