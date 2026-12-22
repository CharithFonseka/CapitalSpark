import './style.css';
import { buildGrammar, createMatcher } from './answers.js';
import { SpeechEngine } from './speech.js';
import { models } from './models.js';

const $ = id => document.getElementById(id);
const engine = new SpeechEngine();
let countries = [], vocabulary = new Map(), grammar, match, active = false, ready = false, recording, timer;
let history = [], transcript = [], started = 0;
const base = import.meta.env.BASE_URL;
const current = () => countries.find(country => country.code === $('country').value);
const requestedModel = new URLSearchParams(location.search).get('model');
const modelId = Object.hasOwn(models, requestedModel) ? requestedModel : 'small';
const selectedModel = models[modelId];
for (const [id, model] of Object.entries(models)) $('model-select').add(new Option(model.name, id));
$('model-select').value = modelId;
$('model-select').addEventListener('change', () => {
  const url = new URL(location.href);
  url.searchParams.set('model', $('model-select').value);
  location.href = url.href;
});

function controls() {
  for (const id of ['country', 'random', 'next']) $(id).disabled = active || !grammar;
  for (const id of ['mic', 'devices', 'duration', 'clear']) $(id).disabled = active;
  $('listen').disabled = !ready || active;
  $('audio').disabled = !ready || active;
  $('run-file').disabled = !ready || active || !$('audio').files.length;
  $('stop').disabled = !recording;
  $('model-select').disabled = active;
}

function displayCountry() {
  const country = current();
  $('country-name').textContent = country.name;
  $('capital').textContent = country.capital;
  $('flag').src = base + country.flag;
  $('flag').alt = country.name + ' flag';
  $('aliases').textContent = country.aliases.length ? 'Accepted alternatives: ' + country.aliases.join(', ') : '';
  $('notes').textContent = country.notes ?? '';
  const report = vocabulary.get(country.code);
  const missing = report?.answers.filter(answer => answer.missingWords.length) ?? [];
  const unsupported = report?.answers.every(answer => answer.missingWords.length);
  $('coverage').textContent = unsupported
    ? 'Model vocabulary: no complete answer. Automatic recognition is unreliable for this country.'
    : missing.length
      ? 'Model vocabulary: some accepted forms unavailable (' + missing.map(answer => answer.answer).join(', ') + ').'
      : 'Model vocabulary: all accepted forms available.';
  $('coverage').classList.toggle('needs-review', Boolean(unsupported || missing.length));
}

async function load() {
  ready = false;
  controls();
  $('retry').hidden = true;
  try {
    if (!grammar) {
      const response = await fetch(base + 'countries.json');
      if (!response.ok) throw new Error('Cannot load country dataset.');
      countries = (await response.json()).filter(country => country.enabled);
      const vocabularyResponse = await fetch(base + selectedModel.vocabulary);
      if (!vocabularyResponse.ok) throw new Error('Cannot load model vocabulary report.');
      vocabulary = new Map((await vocabularyResponse.json()).map(record => [record.code, record]));
      const unsupported = new Set([...vocabulary.values()].flatMap(record => record.answers.filter(answer => answer.missingWords.length).map(answer => answer.phrase)));
      grammar = buildGrammar(countries).filter(phrase => !unsupported.has(phrase));
      match = createMatcher(countries);
      $('country').replaceChildren();
      for (const country of countries) $('country').add(new Option(country.name, country.code));
      $('country').value = 'jp';
      displayCountry();
      controls();
    }
    if (selectedModel.optional) {
      const response = await fetch(base + selectedModel.archive, { method: 'HEAD' });
      if (!response.ok || response.headers.get('content-type')?.includes('text/html')) {
        throw new Error('Install the optional model using the setup script before rebuilding.');
      }
    }
    const seconds = await engine.load(base + selectedModel.archive, status => $('model-status').textContent = status);
    $('model-status').textContent = 'Model ready · ' + seconds.toFixed(1) + ' s · ' + countries.length + ' countries';
    ready = true;
  } catch (error) {
    $('model-status').textContent = 'Model unavailable: ' + (error?.message ?? 'initialization failed');
    $('retry').hidden = false;
  } finally {
    controls();
  }
}

async function devices() {
  try {
    const selected = $('mic').value;
    const input = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audioinput' && device.deviceId !== 'default');
    $('mic').replaceChildren(new Option('System default', ''));
    input.forEach((device, index) => $('mic').add(new Option(device.label || 'Microphone ' + (index + 1), device.deviceId)));
    if (input.some(device => device.deviceId === selected)) $('mic').value = selected;
  } catch (error) {
    $('mic-status').textContent = error.message;
  }
}

function begin() {
  active = true;
  transcript = [];
  started = performance.now();
  $('partial').textContent = '—';
  $('final').textContent = '—';
  $('verdict').className = 'verdict';
  $('verdict').textContent = 'Listening / processing…';
  $('elapsed').textContent = '';
  controls();
}

const callbacks = {
  partial: text => $('partial').textContent = text || '—',
  result: text => {
    if (text) transcript.push(text);
    $('final').textContent = transcript.join(' ') || '—';
    $('partial').textContent = '—';
  },
  level: value => $('level').value = value,
  disconnected: () => {
    $('mic-status').textContent = 'Microphone disconnected.';
    stopListening();
  }
};

function finish(source) {
  const country = current();
  const recognized = transcript.join(' ');
  const { verdict } = match(recognized, country.code);
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  $('verdict').className = 'verdict ' + verdict;
  $('verdict').textContent = { correct: 'Correct', wrong: 'Wrong', unknown: 'No recognized answer' }[verdict];
  $('elapsed').textContent = 'Test elapsed: ' + seconds + ' seconds';
  history.push([country.name, country.capital, recognized, verdict, source, seconds]);
  updateHistory();
  active = false;
  controls();
}

function failure(error) {
  $('verdict').className = 'verdict wrong';
  $('verdict').textContent = error?.message ?? 'Recognition failed';
  active = false;
  controls();
}

async function startListening() {
  begin();
  try {
    recording = await engine.microphone($('mic').value, grammar, callbacks);
    started = performance.now();
    $('mic-status').textContent = 'Listening…';
    const duration = Math.max(2, Math.min(60, Number($('duration').value) || 10));
    timer = setTimeout(stopListening, duration * 1000);
    controls();
    await devices();
  } catch (error) {
    $('mic-status').textContent = 'Microphone error: ' + error.message;
    failure(error);
  }
}

async function stopListening() {
  if (!recording) return;
  clearTimeout(timer);
  const currentRecording = recording;
  recording = undefined;
  controls();
  try {
    await currentRecording.stop();
    $('mic-status').textContent = 'Microphone stopped.';
    finish('microphone');
  } catch (error) { failure(error); }
}

async function recognizeFile() {
  const file = $('audio').files[0];
  if (!file) return;
  begin();
  try {
    await engine.audioFile(file, grammar, callbacks);
    finish('audio file');
  } catch (error) { failure(error); }
}

function updateHistory() {
  const correct = history.filter(row => row[3] === 'correct').length;
  $('summary').textContent = history.length ? correct + ' correct / ' + history.length + ' tests (' + Math.round(correct / history.length * 100) + '%)' : 'No tests yet.';
  $('history').replaceChildren();
  for (const row of [...history].reverse()) {
    const tr = document.createElement('tr');
    for (const value of row) {
      const td = document.createElement('td');
      td.textContent = value || '—';
      tr.append(td);
    }
    $('history').append(tr);
  }
}

function exportHistory() {
  const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
  const csv = [['country', 'expected', 'recognized', 'verdict', 'source', 'elapsed_seconds'], ...history].map(row => row.map(quote).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'capitalspark-recognition-tests.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('country').addEventListener('change', displayCountry);
$('random').onclick = () => { $('country').selectedIndex = Math.floor(Math.random() * countries.length); displayCountry(); };
$('next').onclick = () => { $('country').selectedIndex = ($('country').selectedIndex + 1) % countries.length; displayCountry(); };
$('devices').onclick = devices;
$('retry').onclick = load;
$('listen').onclick = startListening;
$('stop').onclick = stopListening;
$('audio').onchange = controls;
$('run-file').onclick = recognizeFile;
$('clear').onclick = () => { history = []; updateHistory(); };
$('export').onclick = exportHistory;
window.addEventListener('pagehide', () => { recording?.stop(); engine.model?.terminate(); });
load();
devices();
