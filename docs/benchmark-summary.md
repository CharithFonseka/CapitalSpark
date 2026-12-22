# Initial browser benchmark results

For the subsequent matched benchmark of the small and larger models, see [Offline Vosk English model comparison](model-comparison.md).

Date: 21 December 2026. Environment: Windows, Chrome headless, Vosk Browser 0.0.8, Vosk small US English model 0.15, Vite production build served on localhost. Synthetic speech was generated with Microsoft's Zira Desktop voice at 16 kHz mono, one WAV for each of the 195 primary capital names.

| Measure | Observed result |
|---|---:|
| Model startup | 1.6 seconds |
| Country names tested | 195 |
| Correct recognition and matching | 175 (89.74%) |
| Incorrect matches | 13 |
| No recognized answer | 7 |
| Complete dictionary answer available | 181 countries |
| Correct results among the 181 vocabulary-supported countries | 175 (96.69%) |
| Countries without complete vocabulary support | 14 |
| Simulated microphone test | Passed (Tokyo) |
| External app requests observed | 0 |

See [all 195 results](benchmark-results.csv) and [the targeted smoke samples](speech-smoke-results.csv).

The targeted test recognized Tokyo, "It is New Delhi", London, Kathmandu, Seoul, Riyadh, Washington D.C. and Brasília. The Sri Lanka official capital returned unknown. "Tokyo or London" was rejected for Japan as intended. The simulated microphone test used the actual browser getUserMedia and AudioWorklet path with an artificial Tokyo audio input and produced a correct result. The full benchmark blocked HTTPS requests from the test page; the only app requests were local.

After the full benchmark, the checked-in benchmark command was smoke-tested again on the final build with three samples. It passed all three, verified the Sri Lanka vocabulary warning and recognized the repeated Tokyo fake microphone input correctly. Looping the simulated microphone audio prevents a short artificial sample from ending before capture starts.

## Failure cases

All fourteen countries flagged by the vocabulary audit failed their primary-answer test. Six additional countries had a complete accepted phrase in the vocabulary but still failed this single-voice test: Cameroon, Laos, Moldova, Paraguay, Qatar and Togo. The model sometimes returned the name of a different capital for a difficult word, which could cause unintended scoring unless the operator can override.

The overall synthetic result is slightly below 90%. The 90% target in the requirements is specifically based on live child speech, so the exhibition acceptance test remains unmeasured. A synthetic voice does not reproduce children's pronunciation, background noise, speaking speed or microphone placement. The measured model initialization time is not a guarantee on other laptops, and the prototype's elapsed file-test time includes a post-processing wait.

## Model decision

The browser-based implementation is viable for offline inference. The selected model is insufficient if all 195 capitals must receive reliable automatic scoring, particularly Sri Lanka. Keep all country data. For the next model evaluation, compare a more complete Vosk model or an offline recognizer with broader vocabulary. Reusing the same small Vosk model in Python would retain its dictionary limitations. A local Python speech service using Vosk with a suitable model or faster-whisper is an alternative if the browser model cannot meet the accuracy target; it requires an explicit architecture change from the static PWA requirement. Keep manual scoring available in the future game workflow.

Timing requirements, live child speech accuracy, actual offline Wi-Fi-disconnected operation on the target laptop and four-hour reliability testing still need validation.
