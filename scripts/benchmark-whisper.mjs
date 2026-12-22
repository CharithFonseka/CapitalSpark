import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, stat, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createMatcher } from '../src/answers.js';

const [cliPath, modelPath, fixturePath] = process.argv.slice(2);
if (!cliPath || !modelPath || !fixturePath) {
  throw new Error('Usage: node scripts/benchmark-whisper.mjs <whisper-cli> <model.bin> <fixture-directory>');
}
const cli = resolve(cliPath);
const model = resolve(modelPath);
const fixtures = resolve(fixturePath);
const countries = JSON.parse(await readFile(new URL('../public/countries.json', import.meta.url), 'utf8'));
const matcher = createMatcher(countries);
const output = resolve('test-results/whisper-small-en');
const threads = Number(process.env.WHISPER_THREADS || 6);
const focusOnly = process.env.BENCHMARK_FOCUS_ONLY === '1';
const audioContext = Number(process.env.WHISPER_AUDIO_CONTEXT || 0);
const focus = [
  ['lk', 'Sri Jayawardenepura Kotte', true],
  ['lk-kotte', 'Kotte', true],
  ['lk-jayewardenepura', 'Sri Jayewardenepura Kotte', true],
  ['lk-jayawardhanapura', 'Sri Jayawardhanapura Kotte', true],
  ['lk-jayawardenapura', 'Sri Jayawardenapura Kotte', true],
  ['lk-it-is-kotte', 'It is Kotte', true],
  ['lk-colombo', 'Colombo', false]
];
const cases = focusOnly ? [] : countries.map(country => ({ code: country.code, fixture: country.code, spoken: country.capital }));
for (const [fixture, spoken, shouldAccept] of focus) {
  cases.push({ code: 'lk', fixture, spoken, shouldAccept });
}
// The canonical Sri Lanka sample is shared by both reports.
const unique = new Map(cases.map(item => [item.fixture, item]));
await mkdir(output, { recursive: true });
for (const fixture of unique.keys()) await stat(resolve(fixtures, fixture + '.wav'));

async function transcribe(fixture) {
  const prefix = resolve(output, fixture);
  await rm(prefix + '.txt', { force: true });
  const args = ['-m', model, '-f', resolve(fixtures, fixture + '.wav'), '-of', prefix,
    '-otxt', '-nt', '-ng', '-t', String(threads), '-l', 'en', '-mc', '0'];
  if (audioContext) args.push('-ac', String(audioContext));
  const start = performance.now();
  return new Promise((resolveResult, reject) => {
    const child = spawn(cli, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let diagnostics = '';
    child.stderr.on('data', chunk => { diagnostics += chunk; });
    child.stdout.resume();
    child.once('error', reject);
    child.once('close', async code => {
      if (code !== 0) return reject(new Error('Whisper failed for ' + fixture + ': ' + diagnostics));
      try {
        const transcript = (await readFile(prefix + '.txt', 'utf8')).trim();
        resolveResult({ transcript, elapsedSeconds: (performance.now() - start) / 1000 });
      } catch (error) { reject(error); }
    });
  });
}

const transcriptions = new Map();
let completed = 0;
for (const [fixture, item] of unique) {
  const decoded = await transcribe(fixture);
  transcriptions.set(fixture, decoded);
  const verdict = matcher(decoded.transcript, item.code).verdict;
  if (++completed % 10 === 0 || item.code === 'lk' || completed === unique.size) {
    console.log(`${completed}/${unique.size} ${fixture}: ${decoded.transcript || '(empty)'} [${verdict}] ${decoded.elapsedSeconds.toFixed(2)}s`);
  }
}
const score = item => {
  const decoded = transcriptions.get(item.fixture);
  const verdict = matcher(decoded.transcript, item.code).verdict;
  return { ...item, ...decoded, verdict };
};
const results = focusOnly ? [] : countries.map(country => score({ code: country.code, country: country.name, fixture: country.code, spoken: country.capital }));
const sriLanka = focus.map(([fixture, spoken, shouldAccept]) => score({ code: 'lk', fixture, spoken, shouldAccept }));
const report = { model: model.split(/[\\/]/).pop(), threads, audioContext, results, sriLanka };
const reportPath = resolve(output, focusOnly ? 'focus.json' : 'results.json');
await writeFile(reportPath, JSON.stringify(report, null, 2));
console.log(`Correct capitals: ${results.filter(row => row.verdict === 'correct').length}/${results.length}`);
console.log(`Sri Lanka valid inputs accepted: ${sriLanka.filter(row => row.shouldAccept && row.verdict === 'correct').length}/6`);
console.log('Report:', reportPath);
