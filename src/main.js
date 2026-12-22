import './style.css';
import { answerNames, recognitionSettings, createMatcher, createResolver } from './answers.js';
import { SpeechEngine } from './speech.js';
import { models } from './models.js';

const $ = id => document.getElementById(id);
const engine = new SpeechEngine();
let countries = [], vocabulary = new Map(), grammar, match, resolveName, resolveSpeechName, active = false, ready = false, recording, timer;
let history = [], transcript = [], started = 0;
const base = import.meta.env.BASE_URL;
const current = () => countries.find(country => country.code === $('country').value);
const modes = {
  'quiz-capital': { kind: 'capital', lookup: false, description: 'Choose a country and speak its capital.' },
  'quiz-country': { kind: 'country', lookup: false, description: 'Choose a capital and speak its country.' },
  'lookup-capital': { kind: 'country', lookup: true, description: 'Say or type a country name to find its capital.' },
  'lookup-country': { kind: 'capital', lookup: true, description: 'Say or type a capital name to find its country.' }
};
const mode = () => modes[$('mode').value];
const requestedModel = new URLSearchParams(location.search).get('model');
const modelId = Object.hasOwn(models, requestedModel) ? requestedModel : 'lgraph';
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
  $('mode').disabled = active || !grammar;
  $('lookup-submit').disabled = active || !resolveName;
  $('lookup-text').disabled = active || !resolveName;
}

function displayCountry() {
  const country = current();
  if (!country) return;
  $('country-name').textContent = country.name;
  $('capital').textContent = country.capital;
  const countryAnswer = mode().kind === 'country';
  $('question-prompt').textContent = countryAnswer ? country.capital : country.name;
  $('expected-answer').textContent = countryAnswer ? country.name : country.capital;
  $('flag').src = base + country.flag;
  $('flag').alt = country.name + ' flag';
  const aliases = answerNames(country, mode().kind).slice(1);
  $('aliases').textContent = aliases.length ? 'Accepted alternatives: ' + aliases.join(', ') : '';
  $('notes').textContent = country.notes ?? '';
  const report = vocabulary.get(country.code);
  const forms = countryAnswer ? report?.countryAnswers : report?.answers;
  const missing = forms?.filter(answer => answer.missingWords.length) ?? [];
  const available = forms?.filter(answer => !answer.missingWords.length).map(answer => answer.answer) ?? [];
  const unsupported = forms?.every(answer => answer.missingWords.length);
  const adapted = !countryAnswer && modelId === 'lgraph' && report?.speechPronunciations?.some(answer => !answer.missingWords.length);
  let coverageText = 'Model vocabulary: all accepted forms available.';
  if (unsupported) {
    coverageText = adapted
      ? 'Voice recognition uses pronunciation variants for this capital.'
      : 'Model vocabulary: no complete answer. Automatic recognition is unreliable for this country.';
  } else if (missing.length) {
    coverageText = 'Voice vocabulary supports: ' + available.join(', ') + (adapted
      ? '. Additional pronunciation variants are enabled.' : '. Longer or alternative forms may be misrecognized.') + ' All accepted names work in typed lookup.';
  } else if (adapted) {
    coverageText = 'Model vocabulary includes additional pronunciation variants.';
  }
  $('coverage').textContent = coverageText;
  $('coverage').classList.toggle('needs-review', Boolean((unsupported || missing.length) && !adapted));
}

function configureMode() {
  const { kind, lookup, description } = mode();
  const settings = recognitionSettings(countries, kind, [...vocabulary.values()], modelId === 'lgraph');
  const { speechForms } = settings;
  grammar = settings.grammar;
  match = createMatcher(countries, kind, speechForms);
  resolveName = createResolver(countries, kind);
  resolveSpeechName = createResolver(countries, kind, speechForms);
  $('mode-description').textContent = description;
  $('question-controls').hidden = lookup;
  $('lookup-controls').hidden = !lookup;
  $('lookup-result').hidden = true;
  $('lookup-instruction').textContent = description;
  $('lookup-text').placeholder = kind === 'country' ? 'e.g. Sri Lanka' : 'e.g. Kotte';
  $('grammar-description').textContent = 'Grammar includes available ' + (kind === 'country' ? 'country names' : 'capital names') + ', accepted aliases, common answer phrases and an unknown token.';
  const selected = $('country').value || 'jp';
  $('question-label').textContent = kind === 'country' ? 'Capital' : 'Country';
  $('country').replaceChildren();
  for (const country of countries) {
    $('country').add(new Option(kind === 'country' ? country.capital : country.name, country.code));
  }
  $('country').value = selected;
  displayCountry();
  $('partial').textContent = '—';
  $('final').textContent = '—';
  $('elapsed').textContent = '';
  $('verdict').className = 'verdict';
  $('verdict').textContent = lookup ? 'Ready to look up a name' : 'Awaiting test';
  controls();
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
      configureMode();
    }
    await prepareOfflineController();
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

let offlineController;
let offlinePreparationStarted = false;

async function prepareOfflineController() {
  if (import.meta.env.DEV) {
    $('offline-status').textContent = 'Local development server';
    return;
  }
  if (!('serviceWorker' in navigator)) throw new Error('Open the app using HTTPS or localhost in a supported browser.');
  if (!offlineController) {
    $('offline-status').textContent = 'Preparing offline storage…';
    await navigator.serviceWorker.register(base + 'sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }));
    }
    offlineController = navigator.serviceWorker.controller;
  }
  if (offlinePreparationStarted) return;
  offlinePreparationStarted = true;
  const channel = new MessageChannel();
  channel.port1.onmessage = ({ data }) => {
    if (data.ready) {
      $('offline-status').textContent = 'Ready for offline use';
      channel.port1.close();
    } else if (data.error) {
      $('offline-status').textContent = 'Offline setup incomplete. Refresh while connected and try again.';
      offlinePreparationStarted = false;
      channel.port1.close();
    } else {
      $('offline-status').textContent = 'Preparing offline files · ' + data.completed + '/' + data.total;
    }
  };
  offlineController.postMessage('prepare-offline', [channel.port2]);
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
  window.speechSynthesis?.cancel();
  active = true;
  transcript = [];
  started = performance.now();
  $('partial').textContent = '—';
  $('final').textContent = '—';
  $('verdict').className = 'verdict';
  $('verdict').textContent = 'Listening / processing…';
  $('elapsed').textContent = '';
  $('lookup-result').hidden = true;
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
  const recognized = transcript.join(' ');
  const seconds = ((performance.now() - started) / 1000).toFixed(2);
  if (mode().lookup) {
    finishLookup(recognized, source, seconds);
    return;
  }
  const country = current();
  const { verdict } = match(recognized, country.code);
  $('verdict').className = 'verdict ' + verdict;
  $('verdict').textContent = { correct: 'Correct', wrong: 'Wrong', unknown: 'No recognized answer' }[verdict];
  $('elapsed').textContent = 'Test elapsed: ' + seconds + ' seconds';
  history.push([country.name, mode().kind === 'country' ? country.name : country.capital, recognized, verdict, source, seconds, $('mode').value]);
  updateHistory();
  active = false;
  controls();
}

function speakLocal(text) {
  if (!$('speak-result').checked) return;
  const voice = window.speechSynthesis?.getVoices().find(item => item.localService && item.lang.startsWith('en'));
  if (!voice) {
    $('voice-status').textContent = 'No local English voice available. The result is displayed above.';
    return;
  }
  $('voice-status').textContent = '';
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
}

function finishLookup(recognized, source, seconds) {
  const resolve = source === 'text' ? resolveName : resolveSpeechName;
  const { status, matches } = resolve(recognized);
  const country = status === 'matched' ? countries.find(item => item.code === matches[0]) : undefined;
  const returnCapital = mode().kind === 'country';
  const answer = country ? (returnCapital ? country.capital : country.name) : '';
  $('lookup-result').hidden = !country;
  $('verdict').className = 'verdict ' + (country ? 'correct' : 'unknown');
  $('verdict').textContent = country ? 'Match found' : status === 'ambiguous'
    ? 'Multiple matches: ' + matches.map(code => countries.find(item => item.code === code).name).join(', ')
    : 'No match. Try again or enter the name.';
  if (country) {
    $('lookup-flag').src = base + country.flag;
    $('lookup-flag').alt = country.name + ' flag';
    $('lookup-label').textContent = returnCapital ? 'Country · ' + country.name : 'Capital · ' + country.capital;
    $('lookup-answer').textContent = answer;
    $('lookup-detail').textContent = returnCapital ? 'Capital' : 'Country';
    speakLocal(answer);
  }
  $('elapsed').textContent = 'Test elapsed: ' + seconds + ' seconds';
  history.push([country?.name ?? '', answer, recognized, country ? 'found' : status, source, seconds, $('mode').value]);
  updateHistory();
  active = false;
  controls();
}

function typedLookup() {
  const name = $('lookup-text').value.trim();
  if (!name || !mode().lookup) return;
  begin();
  transcript = [name];
  $('final').textContent = name;
  finish('text');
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
  const correct = history.filter(row => row[3] === 'correct' || row[3] === 'found').length;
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
  const csv = [['country', 'answer', 'recognized', 'verdict', 'source', 'elapsed_seconds', 'mode'], ...history].map(row => row.map(quote).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'capitalspark-recognition-tests.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

$('country').addEventListener('change', displayCountry);
$('mode').addEventListener('change', () => { window.speechSynthesis?.cancel(); configureMode(); });
$('lookup-submit').onclick = typedLookup;
$('lookup-text').addEventListener('keydown', event => { if (event.key === 'Enter') typedLookup(); });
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
