# Speech recognition validation

## Purpose

This milestone tests local Vosk inference with all country and capital data, rather than implementing the full game. The final acceptance target remains at least 90% correct answers from 50 live answers by several children on the exhibition laptop.

## Recorded results

See [initial browser benchmark and model decision](benchmark-summary.md) for the original small-model results and the [model comparison](model-comparison.md) for the matched 195-country benchmarks and dedicated Sri Lanka trials.

The [pronunciation adaptation report](pronunciation-adaptation.md) documents the subsequent dynamic-graph improvements, the full native comparison and the additional validation cases.

## Test types

- Automated matching: all 195 capitals and 103 aliases, normalization, unknown input, incorrect input and multi-country answers.
- Model vocabulary audit: each accepted answer checked against the model graph. A missing word means the complete phrase cannot be recognized reliably by the constrained grammar.
- Browser model test: local Vite static build served to Chrome with the bundled model. Synthetic speech files produced by the Windows installed Microsoft Zira Desktop voice are fed into the actual Vosk recognition path. This is repeatable and does not involve recording people.
- Microphone simulation: Chrome's fake audio capture exercises getUserMedia, Web Audio and AudioWorklet. Live microphones still need a hardware test.

## Reproduce the synthetic browser benchmark

On Windows, run these commands from the repository root with Chrome installed:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/generate-speech-fixtures.ps1
npm run build
npm run benchmark
```

The benchmark opens an isolated headless Chrome profile, blocks HTTPS network requests at the test page, tests the actual microphone path with a fake audio device, and feeds one synthetic sample for each country into the speech lab. The JSON report is written to `test-results/speech-benchmark-small.json`. Set `CHROME_PATH` if Chrome is installed in a different location. Set `BENCHMARK_LIMIT` for a smaller country smoke run, or `FIXTURE_DIR` to use another synthetic fixture directory. The browser profile and generated WAV files are test artifacts ignored by Git. The full benchmark takes several minutes and includes seven additional Sri Lanka trials.

To test the larger model against the same WAV files (the build prepares it automatically):

```powershell
npm run build
$env:BENCHMARK_MODEL = 'lgraph'
npm run benchmark
```

The larger model produces `test-results/speech-benchmark-lgraph.json`. Use `BENCHMARK_FOCUS_ONLY=1` to run just the Sri Lanka speech trials and simulated microphone, or set `BENCHMARK_MODEL=small` to select the original model. If reusing fixtures generated before the Sri Lanka extensions were added, run `scripts/generate-speech-fixtures.ps1 -OutputDirectory <fixture-directory> -FocusOnly` to generate the additional test cases while retaining the existing canonical capital file.

Set `BENCHMARK_OFFLINE=1` alongside the desired benchmark mode to wait for the deployed cache to be ready, stop the local preview server, reload the app and run recognition from the cached assets.

To include the pronunciation validation cases in a full dynamic-graph browser benchmark:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/generate-pronunciation-validation-fixtures.ps1
npm run build
$env:BENCHMARK_MODEL = 'lgraph'
$env:BENCHMARK_PRONUNCIATION_FIXTURES = 'test-results/pronunciation-validation-fixtures'
npm run benchmark
```

The report `test-results/speech-benchmark-lgraph-pronunciations.json` includes the original 195 capitals, seven Sri Lanka trials and the additional pronunciation validation cases. `BENCHMARK_COUNTRY_CODES` can optionally select a comma-separated subset for a quick retest.

The production-build test using this option passed all 12 lookup and reverse-quiz cases after the preview server was stopped. The larger model recognized both Sri Lanka and Kotte, and no external app requests were observed. The [offline lookup results](offline-lookup-results.csv) record these trials.

### Two-way quiz and lookup

Both vocabulary reports include the recognized country-name forms alongside the capital forms. Each of the 195 countries has at least one complete country-name form in both models. The automated matching tests verify every country's canonical name and accepted aliases, as well as every capital and alias, in both lookup directions. Recognition accuracy depends on speech conditions.

Run the targeted browser tests using the existing fixtures and installed dynamic-graph model:

```powershell
$env:BENCHMARK_MODEL = 'lgraph'
$env:BENCHMARK_LOOKUP_ONLY = '1'
npm run benchmark
```

This tests spoken country-to-capital lookup, capital-to-country lookup (including Kotte), the reverse quiz with valid and invalid answers, and typed lookup. The report is saved to `test-results/speech-benchmark-lgraph-lookup.json`. The fixture generator includes country-name voice samples. The headless benchmark checks the displayed lookup result and disables spoken output. To test audible output, enable the local voice checkbox in a browser with an installed English voice and speak or type a lookup name.

The initial dynamic-graph smoke test passed all 12 cases (seven synthetic audio cases and five typed cases), with zero external app requests. The [lookup test results](two-way-lookup-results.csv) include the Sri Lanka, Kotte, Japan, Tokyo and London recognition cases, reverse quiz answers, and typed fallback for Belmopan. Colombo returned no match as intended.

## Model vocabulary findings

14 of the 195 countries have no complete recognized phrase in the small model's dictionary:

| Country | Missing word(s) in primary answer |
|---|---|
| Belize | belmopan |
| Brunei | begawan |
| Burundi | gitega |
| Dominica | roseau |
| Lesotho | maseru |
| Marshall Islands | majuro |
| Micronesia | palikir |
| Nauru | yaren |
| Palau | ngerulmud |
| Saint Kitts and Nevis | basseterre |
| Sri Lanka | jayawardenepura, kotte |
| Tanzania | dodoma |
| Tonga | nukualofa |
| Tuvalu | funafuti |

Review the complete vocabulary report before making a country available for automatic marking. A name being present in the dictionary does not demonstrate speech accuracy.

## Manual procedure on the exhibition laptop

1. Install and build while connected, launch the local preview, and allow microphone access in Chrome or Edge.
2. Disconnect Wi-Fi and Ethernet. Refresh the localhost page and check that the model loads and flags display.
3. Choose Japan, speak "Tokyo", then repeat with "it is Tokyo". Both should be correct.
4. Speak "London" for Japan. The result should be wrong.
5. Speak "Tokyo or London". The result should be wrong.
6. Remain silent until the timer ends. No recognized answer should appear.
7. Select Sri Lanka and try the official name and Kotte. Record the missing-vocabulary behavior.
8. Select every country needed for the event; speak its answer and accepted aliases. Use several children, an actual close-talk microphone, and representative room noise. Export the CSV.
9. Test microphone denial, disconnect/reconnect, repeated recognition, and model-load retry.
10. Compare startup time against 30 seconds, final recognition latency against 2 seconds after speech, and correct answer acceptance against 90%.

Record the browser version, model hash, microphone, speaker conditions, number of correct responses, false positives, wrong answers and unknowns. The speech lab records elapsed test time, which includes the listening window and is not a measurement of endpoint latency. Measure speech-end latency independently for final acceptance.

Actual child accuracy, room noise, and long-running stability are pending target-laptop validation.
