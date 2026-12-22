# CapitalSpark

CapitalSpark is an offline-first, voice-based country and capital quiz designed for an exhibition. This repository currently implements the **speech recognition prototype**, including quizzes and voice lookup in both directions.

## Quick start

Windows 10/11, current Chrome or Edge, Node.js 22.12+ (Node 24 tested), and a microphone are recommended.

Clone and install once while online:

```bash
git clone https://github.com/CharithFonseka/CapitalSpark.git
cd CapitalSpark
npm ci
```

The country dataset, flags and small Vosk model are included in the repository. The improved **US English 0.22 dynamic graph** model is selected by default. The first `npm run dev` or `npm run build` retrieves the official model ZIP, verifies its SHA-256 checksum, and packages it into three deployment assets below 50 MB each. A previously installed verified model archive is reused automatically. Subsequent runs use the generated local model parts. Vosk receives the compressed archive through a stable local URL. The small model remains selectable in the Recognition model menu.

For development:

```bash
npm run dev
```

Open the localhost address printed in the terminal. For a production build and local test:

```bash
npm run build
npm run preview -- --port 4173
```

On Windows, double-click **start.bat** after installation to build and launch the local preview. Keep the terminal running. The preview uses localhost, a secure browser context for microphone permissions, and can operate with Wi-Fi disconnected.

### Deploy to Vercel

Import the CapitalSpark repository into Vercel using the Git integration. Use the Vite framework, the repository root as the root directory, `npm run build` as the build command, and `dist` as the output directory. `vercel.json` supplies these settings. The build retrieves and validates the official improved model once before generating the static deployment. Git deployment includes both recognition models, the flags and the dataset without an extra model installation command or API key. Allow time for the approximately 125 MiB model download during the first build.

On the deployed HTTPS website, keep the tab open while **Preparing offline files** is displayed. The first visit downloads the static app assets and both speech models (approximately 170 MiB total). Once **Ready for offline use** appears, the site can reload from the local browser cache and recognize speech when disconnected. Test this on the exhibition laptop before the event. Clearing the site's browser data requires downloading the files again.

## Using the speech lab

1. Wait for **Model ready** and note the reported startup time.
2. Select a mode. In a quiz, choose one of the 195 countries or capitals. The expected answer, flag, aliases and model vocabulary warning appear.
3. Click **Start listening**, grant microphone permission, and speak the answer or lookup name. The default listening window is 10 seconds. Stop early when finished or allow the timer to finish.
4. Inspect the partial transcript, final transcript and diagnostic verdict. Use the microphone level meter to check the input. Refresh the microphone list after the first permission prompt to see device labels.
5. Choose an existing WAV or other browser-decodable audio file to repeat a test with the same speech.
6. Export the test history as CSV to compare models, pronunciations and microphone conditions. The history is held in memory until the page is closed or cleared.

| Mode | Example input | Result |
|---|---|---|
| Quiz · Country to capital | Question: Japan, answer: Tokyo | Correct |
| Quiz · Capital to country | Question: Tokyo, answer: Japan | Correct |
| Voice lookup · Say country, get capital | Sri Lanka | Sri Jayawardenepura Kotte |
| Voice lookup · Say capital, get country | Kotte | Sri Lanka |

Voice lookup requires no question selection. It displays the corresponding name and flag, and can speak the result aloud using an installed local English voice. Use the dynamic-graph model for spoken Kotte. You can also type any country or accepted capital name to look it up even when a name is missing from the speech model vocabulary. Ambiguous spoken or typed names are flagged for clarification. A typed lookup of Colombo does not match Sri Lanka's accepted capital list.

The prototype evaluates the transcript at the end of the listening window. It does not automatically resolve questions while the child speaks. It does not save microphone recordings or send audio anywhere. Do not include children's names or personal information in exported test data.

The [offline Whisper comparison](docs/whisper-comparison.md) evaluates the same 195 capitals and Sri Lanka variants as the Vosk benchmark. The tested Whisper Small English model accepted 127 of 195 capitals, compared with 184 for Vosk dynamic graph.

The [pronunciation adaptation](docs/pronunciation-adaptation.md) uses verified speech-only pronunciation sequences for difficult capital names. Both native and browser benchmarks improved from 184/195 to 194/195 (99.49%), with six of six valid Sri Lanka variants accepted.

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
- The grammar adapts to the selected direction. It contains supported country or capital names and aliases, common answer prefixes and the unknown token.
- Model files, data and SVG flags are served from the same local origin.

## Country data and model vocabulary

The full master set has 195 records and 195 local flag SVGs. See [Country dataset documentation](docs/country-data.md).

For speech recognition, a dictionary entry is necessary for the constrained grammar, and actual pronunciation accuracy still requires testing. The [small model vocabulary report](public/vocabulary-report.json) and [dynamic-graph vocabulary report](public/vocabulary-report-lgraph.json) audit every answer against the respective model's embedded word symbols. The small model lacks a complete answer for fourteen countries; the dynamic-graph model reduces that count to five. Sri Lanka's short alias Kotte is present in the larger model's dictionary. The longer capital names still contain an unavailable word. The interface shows a model-specific warning and withholds unsupported phrases from the grammar. All 195 countries remain available in the reference dataset.

The audit is reproducible from the downloaded model graph:

```bash
node scripts/audit-vocabulary.mjs /path/to/extracted/model/graph/Gr.fst public/vocabulary-report-lgraph.json
```

The prototype will help decide whether the small model is suitable, additional model vocabulary is required, or the documented local speech service fallback is needed. Model training and alternative backends are not included in this milestone.

## Verification

Run the automated dataset, grammar, and matching tests:

```bash
npm test
npm run build
```

For browser recognition evidence and procedures, see [Speech recognition testing](docs/speech-testing.md), the [initial benchmark results](docs/benchmark-summary.md) and the [side-by-side model comparison](docs/model-comparison.md). On the matched synthetic benchmark, the dynamic-graph model accepted 184 of 195 answers (94.36%), compared with 174 of 195 (89.23%) for the small model. Live child speech accuracy and live endpoint latency remain to be measured.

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
