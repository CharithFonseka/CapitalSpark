# CapitalSpark

CapitalSpark is an offline-first, voice-based capital quiz designed for an exhibition. This repository currently implements milestone 1, the **speech recognition prototype**. The purpose is to test whether the model can identify capital names reliably before building the game, host controls, and separate audience display.

## Quick start

Windows 10/11, current Chrome or Edge, Node.js 22.12+ (Node 24 tested), and a microphone are recommended.

Clone and install once while online:

```bash
git clone https://github.com/CharithFonseka/CapitalSpark.git
cd CapitalSpark
npm ci
```

The country dataset, flags and approximately 40 MB Vosk model are already included in the repository. No runtime API key or model download is required.

For development:

```bash
npm run dev
```

Open the localhost address printed in the terminal. For a production build and local test:

```bash
npm run build
npm run preview -- --port 4173
```

On Windows, double-click **start.bat** after installation to build and launch the local preview. Keep the terminal running. The preview uses localhost (a secure browser context for microphone permissions) and can operate with Wi-Fi disconnected after setup. The eventual HTTPS-hosted PWA and service worker are planned for a later milestone.

## Using the speech lab

1. Wait for **Model ready** and note the reported startup time.
2. Choose one of the 195 countries. The expected answer, flag, aliases and vocabulary warning are displayed.
3. Click **Start listening**, grant microphone permission, and speak the capital. The default listening window is 10 seconds. Stop early when finished or allow the timer to finish.
4. Inspect the partial transcript, final transcript and diagnostic verdict. Use the microphone level meter to check the input. Refresh the microphone list after the first permission prompt to see device labels.
5. Choose an existing WAV or other browser-decodable audio file to repeat a test with the same speech.
6. Export the test history as CSV to compare models, pronunciations and microphone conditions. The history is held in memory until the page is closed or cleared.

The prototype evaluates the transcript at the end of the listening window. It does not automatically resolve questions while the child speaks. It does not save microphone recordings or send audio anywhere. Do not include children's names or personal information in exported test data.

## Implementation

```text
Microphone ── Web Audio / AudioWorklet ──┐
                                         ├── Vosk WASM worker ── partial / final text
Local WAV ── Web Audio decode ───────────┘                         │
                                                                   ▼
countries.json + vocabulary-report.json ── grammar + matcher ── test verdict
```

- Vite and vanilla JavaScript provide the interface and bundled app.
- Vosk Browser 0.0.8 runs the small US English model in a worker using WebAssembly.
- The microphone input is processed in memory, with native mono audio and 16 kHz requested.
- One recognizer is created per test and released after use. The model is reused.
- The grammar contains the supported capital and alias phrases, common answer prefixes and unknown token.
- Model files, data and SVG flags are served from the same local origin.

## Country data and model vocabulary

The full master set has 195 records and 195 local flag SVGs. See [Country dataset documentation](docs/country-data.md).

For speech recognition, a **dictionary entry is necessary but insufficient for accurate recognition**. The included [vocabulary report](public/vocabulary-report.json) audits every answer against the embedded word symbols in the model. A warning is shown when a country's canonical answer or aliases contain missing words. Fourteen countries have no complete answer in the selected model vocabulary. In particular, the Sri Lanka capital and Kotte are missing. Unsupported phrases are withheld from the restricted grammar to avoid partial phrases becoming misleading matches. The full reference dataset stays available to the operator and future models.

The audit is reproducible from the downloaded model graph:

```bash
node scripts/audit-vocabulary.mjs /path/to/extracted/model/graph/Gr.fst
```

The prototype will help decide whether the small model is suitable, additional model vocabulary is required, or the documented local speech service fallback is needed. Model training and alternative backends are not included in this milestone.

## Verification

Run the automated dataset, grammar, and matching tests:

```bash
npm test
npm run build
```

For browser recognition evidence and procedures, see [Speech recognition testing](docs/speech-testing.md) and the [initial benchmark results](docs/benchmark-summary.md). The full synthetic benchmark accepted 175 of 195 answers (89.74%); live child speech accuracy remains to be measured.

## Project structure

```text
src/
  main.js                  Speech-lab UI and test orchestration
  speech.js                Vosk model and audio lifecycle
  answers.js               Normalization, grammar and diagnostic matching
  style.css                Responsive operator interface
public/
  countries.json           195 country entries
  flags/                   Local SVG images and license
  models/                  Vosk model and license
  vocabulary-report.json   Per-answer vocabulary audit
  pcm-capture.js           Microphone AudioWorklet
scripts/
  audit-vocabulary.mjs     Model vocabulary inspection
tests/
  answers.test.js          Automated test suite
docs/                      Dataset, setup and speech test documentation
```

## Roadmap

1. Validate offline microphone capture, grammar, vocabulary and capital pronunciation.
2. Complete and harden the answer matching rules and settings.
3. Implement the session state machine and operator panel.
4. Add the synchronized full-screen audience panel.
5. Add question voice, sound, scorekeeping and PWA offline precaching.
6. Perform target-laptop, child accuracy and four-hour reliability acceptance tests.

## Third-party components

- [Vosk Browser](https://github.com/ccoreilly/vosk-browser), Apache 2.0
- [Vosk small US English model](https://alphacephei.com/vosk/models), Apache 2.0, copyright 2020 Alpha Cephei Inc. The official ZIP was repackaged as a gzipped tar archive for browser use. Model notices are under public/models.
- [flag-icons](https://github.com/lipis/flag-icons), version 7.9.0, MIT license included under public/flags.
