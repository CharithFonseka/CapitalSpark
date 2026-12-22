import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createMatcher, recognitionSettings } from '../src/answers.js';

const [pythonPath, modelPath, fixturePath] = process.argv.slice(2);
if (!pythonPath || !modelPath || !fixturePath) {
  throw new Error('Usage: node scripts/benchmark-vosk-pronunciations.mjs <python> <extracted-model-directory> <fixture-directory>');
}
const countries = JSON.parse(await readFile(new URL('../public/countries.json', import.meta.url), 'utf8'));
const vocabulary = JSON.parse(await readFile(new URL('../public/vocabulary-report-lgraph.json', import.meta.url), 'utf8'));
const focus = ['lk', 'lk-kotte', 'lk-jayewardenepura', 'lk-jayawardhanapura', 'lk-jayawardenapura', 'lk-it-is-kotte', 'lk-colombo'];
const files = [...new Set([...countries.map(country => country.code), ...focus])].sort().map(code => resolve(fixturePath, code + '.wav'));
const output = resolve('test-results/pronunciation-native');
await mkdir(output, { recursive: true });

async function benchmark(adapt) {
  const name = adapt ? 'adapted' : 'baseline';
  const settings = recognitionSettings(countries, 'capital', vocabulary, adapt);
  const configuration = resolve(output, name + '-configuration.json');
  const resultsPath = resolve(output, name + '-results.json');
  await writeFile(configuration, JSON.stringify({ grammar: settings.grammar, files }));
  await new Promise((resolveRun, reject) => {
    const child = spawn(resolve(pythonPath), [resolve('scripts/transcribe-vosk.py'), resolve(modelPath), configuration, resultsPath], { stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('close', code => code === 0 ? resolveRun() : reject(new Error(`Native Vosk exited with code ${code}`)));
  });
  const rows = JSON.parse(await readFile(resultsPath, 'utf8'));
  const match = createMatcher(countries, 'capital', settings.speechForms);
  const results = countries.map(country => {
    const row = rows.find(item => item.fixture === country.code);
    return { code: country.code, country: country.name, capital: country.capital, ...row, verdict: match(row.transcript, country.code).verdict };
  });
  const sriLanka = focus.map(fixture => {
    const row = rows.find(item => item.fixture === fixture);
    return { ...row, shouldAccept: fixture !== 'lk-colombo', verdict: match(row.transcript, 'lk').verdict };
  });
  return { results, sriLanka };
}

const baseline = await benchmark(false);
const adapted = await benchmark(true);
const count = report => report.results.filter(row => row.verdict === 'correct').length;
console.log(`Baseline: ${count(baseline)}/${countries.length}; adapted: ${count(adapted)}/${countries.length}`);
await writeFile(resolve(output, 'comparison.json'), JSON.stringify({ baseline, adapted }, null, 2) + '\n');
