# Vosk capital pronunciation adaptation

CapitalSpark extends the Vosk 0.22 dynamic-graph recognition grammar with model-supported phonetic word sequences for the eleven difficult capitals from the previous benchmark and Sri Lanka. Additional Windhoek sequences address a regression found during testing. The [pronunciation dictionary](../src/pronunciations.js) is applied only to speech recognition for the dynamic-graph model. Typed lookup and the official country and capital dataset retain their existing names and aliases.

The phonetic phrases are audited against the model graph using `scripts/audit-vocabulary.mjs`, and the generated report is bundled with the app. All 69 phrases in the larger model's pronunciation dictionary have complete word vocabulary coverage. The recognizer uses one shared grammar for all questions. Speech-only phrases must constitute a complete answer, with an optional common prefix. If multiple countries are recognized, the usual wrong-answer or ambiguous-lookup rule still applies.

## Compiled dictionary limitation

The distributed Vosk acoustic model and lexicon remain byte-for-byte the official model. The new phrases use existing words to approximate the sound of names that are absent from the compiled vocabulary. This enables the browser prototype to adapt pronunciations without recompiling the acoustic graph. A full phoneme-level dictionary rebuild requires Vosk's official US English compilation package (approximately 3 GB), Kaldi, and Linux compilation resources. The available Windows system had about 10 GB of free disk space and no running Linux distribution for compilation. The [Vosk graph adaptation guide](https://alphacephei.com/vosk/lm) describes the full rebuild procedure.

## Matched native benchmark

The native Vosk SDK 0.3.45 used the same official model, 195 reference audio files, grammar filtering and CapitalSpark scoring rules for both runs.

| Measure | Original | Adapted |
|---|---:|---:|
| Correct capitals | 184/195 | 194/195 |
| Correct-answer acceptance | 94.36% | 99.49% |
| Valid Sri Lanka variants accepted | 5/6 | 6/6 |
| Colombo rejected for Sri Lanka | Yes | Yes |

The improvement is 10 capitals, or 5.13 percentage points. A preliminary native baseline accepted 185 of 195, while the final matched baseline accepted 184. Both adapted native retests accepted 194 of 195. The complete transcripts and results are available in the [native comparison CSV](pronunciation-native-results.csv).

The full browser benchmark also accepted **194 of 195 capitals (99.49%)**, up from **184 of 195 (94.36%)** in the original browser comparison. All six valid Sri Lanka trials passed and Colombo was rejected. The [browser comparison CSV](pronunciation-browser-results.csv) and [Sri Lanka comparison](pronunciation-sri-lanka.csv) contain the original and adapted transcripts.

| Country | Capital | Adapted native transcript | Result |
|---|---|---|---|
| Burundi | Gitega | `gite tega` | Correct |
| Cameroon | Yaoundé | `ya un day` | Correct |
| Eswatini | Mbabane | `em baba ne` | Correct |
| Micronesia | Palikir | `pally keer` | Correct |
| Moldova | Chișinău | `jaya new` | Wrong |
| Nauru | Yaren | `yar ren` | Correct |
| Palau | Ngerulmud | `en ger ul mud` | Correct |
| Paraguay | Asunción | `as soon see own` | Correct |
| Togo | Lomé | `lo me` | Correct |
| Tonga | Nukuʻalofa | `nook wah lofa` | Correct |
| Yemen | Sana'a | `sana a` | Correct |
| Sri Lanka | Sri Jayawardenepura Kotte | `sri jayawardena pura kotte` | Correct |
| Namibia | Windhoek | `vind hook` | Correct |

The original accented Chișinău recording was still misrecognized. Two additional recordings, using the accepted aliases Chisinau and Kishinev, resolved correctly. These alternate recordings are counted in validation rather than changing the primary-capital benchmark denominator or substituting a new recording for the failed one.

## Additional native validation

Twelve new faster utterances (SAPI rate +2) and the two Moldova alias recordings were evaluated after adaptation. Thirteen of fourteen positive cases passed in both the native and browser runs. The faster accented Chișinău recording failed. All eight explicit negative cases were rejected, including Colombo for Sri Lanka, Tehran for Nauru, Kuala Lumpur for Tonga and utterances with two different capitals. Scoring each of the 195 decoded native primary-capital transcripts for the other 194 country codes produced zero incorrect-country acceptances out of 37,830 pairs. See the [native validation CSV](pronunciation-native-validation.csv) and [browser validation CSV](pronunciation-browser-validation.csv).

All 195 countries have at least one successfully recognized capital recording across the original and alternate-name trials. The original fixed benchmark remains 194/195. The browser's simulated microphone test passed and no external app requests were observed.

All samples in these tests were generated with a single adult synthetic voice. The pronunciation phrases were refined using the development recordings, so these scores measure development performance. They cannot establish accuracy approaching 100% on unseen voices or real children.

## Reproduction

For the native test, install the Python `vosk==0.3.45` package in a local environment and extract the same Vosk dynamic-graph model used by the application. Generate the original fixtures with `scripts/generate-speech-fixtures.ps1`, then run from the repository root:

```powershell
node scripts/benchmark-vosk-pronunciations.mjs <path-to-python.exe> <extracted-model-directory> <fixture-directory>
```

The script uses the same recognition settings function as the browser and writes `test-results/pronunciation-native/comparison.json`. For the browser benchmark, see the [speech testing guide](speech-testing.md).
