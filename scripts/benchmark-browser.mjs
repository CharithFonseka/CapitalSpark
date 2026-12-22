import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { models } from '../src/models.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const chrome = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const fixtures = resolve(process.env.FIXTURE_DIR || 'test-results/fixtures');
const data = JSON.parse(await readFile('public/countries.json', 'utf8'));
const modelId = process.env.BENCHMARK_MODEL || 'small';
if (!Object.hasOwn(models, modelId)) throw new Error('Unknown BENCHMARK_MODEL: ' + modelId);
const vocabulary = JSON.parse(await readFile('public/' + models[modelId].vocabulary, 'utf8'));
const limit = Number(process.env.BENCHMARK_LIMIT) || data.length;
const focusOnly = process.env.BENCHMARK_FOCUS_ONLY === '1';
const lookupOnly = process.env.BENCHMARK_LOOKUP_ONLY === '1';
const offline = process.env.BENCHMARK_OFFLINE === '1';
const selectedCodes = process.env.BENCHMARK_COUNTRY_CODES?.split(',').filter(Boolean);
const validationFixtures = process.env.BENCHMARK_PRONUNCIATION_FIXTURES;
const countries = focusOnly || lookupOnly ? [] : data.filter(country => !selectedCodes || selectedCodes.includes(country.code)).slice(0, limit);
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
  await call('Page.navigate', { url: baseUrl + '?model=' + modelId });
  const startup = await until(async () => {
    const status = await evaluate("document.getElementById('model-status')?.textContent");
    return status?.includes('Model ready') || status?.includes('unavailable') ? status : null;
  });
  if (!startup.includes('Model ready')) throw new Error(startup);
  console.log(startup);

  if (offline) {
    await until(() => evaluate("document.querySelector('#offline-status').textContent === 'Ready for offline use'"), 180000);
    await new Promise(resolve => server.httpServer.close(resolve));
    await call('Page.reload');
    await until(() => evaluate("document.querySelector('#model-status')?.textContent.startsWith('Model ready')"), 120000);
    console.log('Reloaded with the local web server stopped.');
  }

  await evaluate("document.querySelector('#country').value='lk'; document.querySelector('#country').dispatchEvent(new Event('change'))");
  const coverage = await evaluate("document.querySelector('#coverage').textContent");
  const sriLanka = vocabulary.find(country => country.code === 'lk');
  const unsupported = sriLanka.answers.every(answer => answer.missingWords.length);
  if (coverage.includes('no complete answer') !== unsupported) throw new Error('Incorrect Sri Lanka model vocabulary warning');
  console.log('Sri Lanka vocabulary:', coverage);
  await evaluate("document.querySelector('#country').value='jp'; document.querySelector('#country').dispatchEvent(new Event('change'))");

  await evaluate("document.querySelector('#duration').value='4'; document.querySelector('#listen').click()");
  await until(() => evaluate("!document.querySelector('#listen').disabled"), 45000);
  const microphone = await evaluate("({transcript:document.querySelector('#final').textContent, verdict:document.querySelector('#verdict').textContent})");
  console.log('Simulated microphone:', microphone);
  if (microphone.verdict !== 'Correct') console.warn('Simulated microphone did not recognize Tokyo');

  async function recognize(country, fixture, directory = fixtures) {
    const file = resolve(directory, fixture + '.wav');
    if (!existsSync(file)) throw new Error('Missing fixture: ' + file);
    await evaluate("document.querySelector('#country').value=" + JSON.stringify(country.code) +
      ";document.querySelector('#country').dispatchEvent(new Event('change'))");
    const { root } = await call('DOM.getDocument');
    const { nodeId } = await call('DOM.querySelector', { nodeId: root.nodeId, selector: '#audio' });
    await call('DOM.setFileInputFiles', { nodeId, files: [file] });
    await evaluate("document.querySelector('#run-file').click()");
    await until(() => evaluate("!document.querySelector('#run-file').disabled"), 45000);
    const result = await evaluate("({transcript:document.querySelector('#final').textContent, verdict:document.querySelector('#verdict').textContent, elapsed:document.querySelector('#elapsed').textContent, lookupAnswer:document.querySelector('#lookup-result').hidden ? '' : document.querySelector('#lookup-answer').textContent})");
    return { code: country.code, country: country.name, expected: country.capital, ...result };
  }

  const results = [];
  for (const country of countries) {
    results.push(await recognize(country, country.code));
    if (results.length % 10 === 0 || results.length === countries.length) {
      console.log('Tested ' + results.length + '/' + countries.length + '; correct ' + results.filter(row => row.verdict === 'Correct').length);
    }
  }
  const sriLankaCountry = data.find(country => country.code === 'lk');
  const focusCases = [
    ['lk', sriLankaCountry.capital, true],
    ['lk-kotte', 'Kotte', true],
    ['lk-jayewardenepura', 'Sri Jayewardenepura Kotte', true],
    ['lk-jayawardhanapura', 'Sri Jayawardhanapura Kotte', true],
    ['lk-jayawardenapura', 'Sri Jayawardenapura Kotte', true],
    ['lk-it-is-kotte', 'It is Kotte', true],
    ['lk-colombo', 'Colombo', false]
  ];
  const focus = [];
  for (const [fixture, spoken, shouldAccept] of lookupOnly ? [] : focusCases) {
    const result = await recognize(sriLankaCountry, fixture);
    focus.push({ spoken, shouldAccept, ...result });
    console.log('Sri Lanka:', spoken, '→', result.transcript, '(' + result.verdict + ')');
  }
  const lookupTests = [];
  if (lookupOnly) {
    const setMode = mode => evaluate("document.querySelector('#mode').value=" + JSON.stringify(mode) + ";document.querySelector('#mode').dispatchEvent(new Event('change'))");
    await evaluate("document.querySelector('#speak-result').checked=false");
    for (const [mode, code, fixture, expected] of [
      ['lookup-capital', 'lk', 'country-lk', sriLankaCountry.capital],
      ['lookup-capital', 'jp', 'country-jp', 'Tokyo'],
      ['lookup-country', 'lk', 'lk-kotte', 'Sri Lanka'],
      ['lookup-country', 'jp', 'jp', 'Japan'],
      ['lookup-country', 'gb', 'gb', 'United Kingdom'],
      ['quiz-country', 'lk', 'country-lk', 'Correct'],
      ['quiz-country', 'jp', 'country-in', 'Wrong']
    ]) {
      await setMode(mode);
      const result = await recognize(data.find(country => country.code === code), fixture);
      const actual = mode.startsWith('lookup') ? result.lookupAnswer : result.verdict;
      lookupTests.push({ ...result, mode, fixture, expected, actual });
      console.log(mode, fixture, '→', actual, '(' + result.transcript + ')');
    }
    await setMode('lookup-country');
    for (const [input, expected] of [['Sri Jayawardenepura Kotte', 'Sri Lanka'], ['Kotte', 'Sri Lanka'], ['Belmopan', 'Belize'], ['Colombo', '']]) {
      const actual = await evaluate("document.querySelector('#lookup-text').value=" + JSON.stringify(input) + ";document.querySelector('#lookup-submit').click();document.querySelector('#lookup-result').hidden?'':document.querySelector('#lookup-answer').textContent");
      lookupTests.push({ mode: 'typed lookup-country', fixture: input, expected, actual });
    }
    await setMode('lookup-capital');
    const typed = await evaluate("document.querySelector('#lookup-text').value='Sri Lanka';document.querySelector('#lookup-submit').click();document.querySelector('#lookup-answer').textContent");
    lookupTests.push({ mode: 'typed lookup-capital', fixture: 'Sri Lanka', expected: sriLankaCountry.capital, actual: typed });
  }
  const validationTests = [];
  if (validationFixtures) {
    const positives = ['bi', 'cm', 'sz', 'fm', 'md', 'nr', 'pw', 'py', 'tg', 'to', 'ye', 'lk'].map(code => [code, code + '-fast', true]);
    const cases = [...positives, ['md', 'md-ascii', true], ['md', 'md-alt', true],
      ['lk', 'lk-colombo', false], ['lk', 'negative-london', false], ['jp', 'negative-two', false],
      ['to', 'negative-kuala', false], ['nr', 'negative-tehran', false], ['bi', 'negative-unknown', false],
      ['cm', 'negative-yaounde-mb', false], ['sz', 'negative-yaounde-mb', false]];
    for (const [code, fixture, shouldAccept] of cases) {
      const result = await recognize(data.find(country => country.code === code), fixture, validationFixtures);
      const passed = (result.verdict === 'Correct') === shouldAccept;
      validationTests.push({ fixture, shouldAccept, passed, ...result });
      console.log('Pronunciation validation:', fixture, '→', result.transcript, result.verdict, passed ? 'PASS' : 'FAIL');
    }
  }
  const externalRequests = requests.filter(url => !url.startsWith(baseUrl) && !url.startsWith('blob:') && !url.startsWith('data:'));
  const report = { model: modelId, startup, microphone, results, focus, lookupTests, validationTests, externalRequests, offline };
  const reportName = 'speech-benchmark-' + modelId + (lookupOnly ? '-lookup' : focusOnly ? '-focus' : selectedCodes ? '-selected' : '') + (validationFixtures ? '-pronunciations' : '') + (offline ? '-offline' : '') + '.json';
  await writeFile(resolve(output, reportName), JSON.stringify(report, null, 2) + '\n');
  console.log('Report saved to test-results/' + reportName);
  if (externalRequests.length) throw new Error('Unexpected external app requests: ' + externalRequests.join(', '));
  if (lookupTests.some(test => test.actual !== test.expected)) throw new Error('Lookup smoke test contained failures');
} finally {
  socket?.close();
  browser.kill();
  await new Promise(resolve => server.httpServer.close(resolve));
}
