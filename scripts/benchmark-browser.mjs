import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const fixtures = resolve(process.env.FIXTURE_DIR || 'test-results/fixtures');
const data = JSON.parse(await readFile('public/countries.json', 'utf8'));
const limit = Number(process.env.BENCHMARK_LIMIT) || data.length;
const countries = data.slice(0, limit);
const output = resolve('test-results');
const profile = resolve(output, 'chrome-profile-' + Date.now());
if (!existsSync(chrome)) throw new Error('Set CHROME_PATH to the installed Chrome executable.');
if (!existsSync(resolve(fixtures, 'jp.wav'))) throw new Error('Generate synthetic speech fixtures first.');
await mkdir(profile, { recursive: true });

const server = await preview({ preview: { host: '127.0.0.1', port: 4189, strictPort: true } });
const baseUrl = 'http://127.0.0.1:4189/';
const browser = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + profile,
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
  '--use-file-for-fake-audio-capture=' + resolve(fixtures, 'jp.wav'), 'about:blank'
], { stdio: 'ignore', windowsHide: true });
let socket;
let messageId = 0;
const pending = new Map();
const requests = [];

async function until(getValue, timeout = 60000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await getValue();
    if (value) return value;
    await wait(200);
  }
  throw new Error('Timed out waiting for browser condition');
}

function call(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++messageId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

async function connect() {
  const port = await until(async () => {
    try { return Number((await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); }
    catch { return null; }
  });
  const target = await until(async () => {
    try {
      const tabs = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      return tabs.find(tab => tab.type === 'page');
    } catch { return null; }
  });
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const callback = pending.get(message.id);
      if (callback) {
        pending.delete(message.id);
        if (message.error) callback.reject(new Error(JSON.stringify(message.error)));
        else callback.resolve(message.result);
      }
    } else if (message.method === 'Network.requestWillBeSent') {
      requests.push(message.params.request.url);
    }
  });
}

try {
  await connect();
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Network.enable');
  await call('Network.setBlockedURLs', { urls: ['https://*'] });
  await call('Page.navigate', { url: baseUrl });
  const startup = await until(async () => {
    const status = await evaluate("document.getElementById('model-status')?.textContent");
    return status?.includes('Model ready') || status?.includes('unavailable') ? status : null;
  });
  if (!startup.includes('Model ready')) throw new Error(startup);
  console.log(startup);

  await evaluate("document.querySelector('#country').value='lk'; document.querySelector('#country').dispatchEvent(new Event('change'))");
  const coverage = await evaluate("document.querySelector('#coverage').textContent");
  if (!coverage.includes('no complete answer')) throw new Error('Missing Sri Lanka model vocabulary warning');
  await evaluate("document.querySelector('#country').value='jp'; document.querySelector('#country').dispatchEvent(new Event('change'))");

  await evaluate("document.querySelector('#duration').value='4'; document.querySelector('#listen').click()");
  await until(() => evaluate("!document.querySelector('#listen').disabled"), 20000);
  const microphone = await evaluate("({transcript:document.querySelector('#final').textContent, verdict:document.querySelector('#verdict').textContent})");
  console.log('Simulated microphone:', microphone);
  if (microphone.verdict !== 'Correct') throw new Error('Simulated microphone did not recognize Tokyo');

  const results = [];
  for (const country of countries) {
    const file = resolve(fixtures, country.code + '.wav');
    if (!existsSync(file)) throw new Error('Missing fixture: ' + file);
    await evaluate("document.querySelector('#country').value=" + JSON.stringify(country.code) +
      ";document.querySelector('#country').dispatchEvent(new Event('change'))");
    const { root } = await call('DOM.getDocument');
    const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#audio' });
    await call('DOM.setFileInputFiles', { nodeId, files: [file] });
    await evaluate("document.querySelector('#run-file').click()");
    await until(() => evaluate("!document.querySelector('#run-file').disabled"), 20000);
    const result = await evaluate("({transcript:document.querySelector('#final').textContent, verdict:document.querySelector('#verdict').textContent, elapsed:document.querySelector('#elapsed').textContent})");
    results.push({ code: country.code, country: country.name, expected: country.capital, ...result });
    if (results.length % 10 === 0 || results.length === countries.length) {
      console.log('Tested ' + results.length + '/' + countries.length + '; correct ' + results.filter(row => row.verdict === 'Correct').length);
    }
  }
  const externalRequests = requests.filter(url => !url.startsWith(baseUrl) && !url.startsWith('blob:') && !url.startsWith('data:'));
  const report = { startup, microphone, results, externalRequests };
  await writeFile(resolve(output, 'speech-benchmark.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Report saved to test-results/speech-benchmark.json');
  if (externalRequests.length) throw new Error('Unexpected external app requests: ' + externalRequests.join(', '));
} finally {
  socket?.close();
  browser.kill();
  await new Promise(resolve => server.httpServer.close(resolve));
}
