# Offline Whisper versus Vosk

This comparison evaluates the same 195 primary-capital WAV files and seven Sri Lanka trials used for the earlier [Vosk model comparison](model-comparison.md). The files were generated locally with Microsoft Zira Desktop at 16 kHz mono. CapitalSpark's existing normalized answer matcher scored all transcripts using the same approved capital names and aliases.

## Model and configuration

Whisper Small English (`ggml-small.en-q5_1.bin`) was run with whisper.cpp 1.8.3 on the Windows laptop, using CPU inference, six threads, English transcription, no previous text context, and an audio context of 256 for these clips (all shorter than three seconds). This reduced processing time considerably compared with the default full audio context in a preliminary two-sample trial. No answer-specific prompt or restricted decoding grammar was supplied. Both Vosk models used their existing restricted all-capitals grammars. The recorded comparison therefore evaluates each recognizer as configured for this prototype.

- [Whisper.cpp release](https://github.com/ggml-org/whisper.cpp/releases/tag/v1.8.3)
- [Pinned quantized Whisper model](https://huggingface.co/ggerganov/whisper.cpp/blob/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-small.en-q5_1.bin)
- Model size: 190,098,681 bytes (181.3 MiB)
- Verified SHA-256: `bfdff4894dcb76bbf647d56263ea2a96645423f1669176f4844a1bf8e478ad30`

All speech inference ran locally after downloading the model and native executable. The Whisper implementation used here is a native command-line benchmark, and browser/Vercel integration would require a separate WebAssembly or WebGPU implementation and validation.

## All 195 capitals

| Model | Correct | Wrong or unrecognized | Correct-answer acceptance |
|---|---:|---:|---:|
| Vosk Small US English 0.15 | 174 | 21 | 89.23% |
| Vosk dynamic graph US English 0.22 | 184 | 11 | 94.36% |
| Whisper Small English Q5_1 | 127 | 68 | 65.13% |

Whisper accepted 57 fewer primary capitals than the dynamic-graph Vosk model. It recovered Paraguay (Asunción), while 58 capitals previously accepted by Vosk failed with Whisper. Ten of Vosk's eleven failed capitals also failed with Whisper. See the [195-country transcript comparison](whisper-comparison-results.csv).

Whisper's median file-test time was 1.46 seconds and its mean was 1.82 seconds. These times include a fresh native executable invocation and model loading for each clip. Vosk's earlier browser test measured a median 4.57 seconds using the dynamic-graph model. The timings include different execution environments, so direct latency conclusions require a browser-to-browser benchmark.

## Sri Lanka

| Spoken input | Vosk dynamic graph | Whisper Small English | Whisper verdict |
|---|---|---|---|
| Sri Jayawardenepura Kotte | `st [unk] kotte` | `Sri Jayawardinapurakot` | Wrong |
| Kotte | `kotte` | `cot` | Wrong |
| Sri Jayewardenepura Kotte | `st georges port kotte` | `Sri J. Wardeen Porakot Sri J. Wardeen Porakot` | Wrong |
| Sri Jayawardhanapura Kotte | `st [unk] kotte` | `Sree J. Awad Hanapurakot` | Wrong |
| Sri Jayawardenapura Kotte | `st [unk] kotte` | `Sree J. Awardinapurakot` | Wrong |
| It is Kotte | `it is kotte` | `It is caught.` | Wrong |
| Colombo | `[unk]` | `Colombo Colombo` | Rejected |

Vosk dynamic graph accepted five of the six valid inputs. Whisper accepted zero of six. Both rejected Colombo under the quiz rules. The [Sri Lanka transcript comparison](whisper-comparison-sri-lanka.csv) also includes the small Vosk model. Phonetic substitutions such as `cot` and `caught` were kept as wrong answers under the existing matcher.

A preliminary three-clip Whisper grammar experiment (all accepted capital names) also failed to recover Kotte or the full capital. Its strongly restricted output sometimes ended in an incomplete name. This was a diagnostic exploration, and the reported 195-country results use the unconstrained configuration above.

## Decision

Keep the Vosk dynamic-graph model as the production default. The tested Whisper variant has lower correct-answer acceptance, particularly for Sri Lanka. A larger Whisper variant or a task-adapted recognizer could have different results and would need the same benchmark. These results are from one synthetic voice; live child speech, accents, competing noise and false-acceptance rates remain to be measured.

## Reproduce locally

Download the whisper.cpp Windows x64 release and pinned model above. Generate the original WAV fixtures using `scripts/generate-speech-fixtures.ps1` if necessary. From the repository root, run:

```powershell
$env:WHISPER_AUDIO_CONTEXT = '256'
$env:WHISPER_THREADS = '6'
node scripts/benchmark-whisper.mjs <path-to-whisper-cli.exe> <path-to-ggml-small.en-q5_1.bin> <path-to-fixtures>
```

The script creates `test-results/whisper-small-en/results.json` with all 195 capital results and seven Sri Lanka cases. Set `$env:BENCHMARK_FOCUS_ONLY = '1'` for only the latter. The model weights and benchmark binaries are local setup files and are unnecessary for the Vosk web deployment.
