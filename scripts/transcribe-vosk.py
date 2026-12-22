import json
import sys
import wave
from pathlib import Path
from time import monotonic

from vosk import KaldiRecognizer, Model, SetLogLevel


def transcribe(model, grammar, path):
    started = monotonic()
    parts = []
    with wave.open(str(path), "rb") as audio:
        recognizer = KaldiRecognizer(model, audio.getframerate(), json.dumps(grammar))
        while True:
            chunk = audio.readframes(4000)
            if not chunk:
                break
            if recognizer.AcceptWaveform(chunk):
                parts.append(json.loads(recognizer.Result())["text"])
        parts.append(json.loads(recognizer.FinalResult())["text"])
    return {"fixture": path.stem, "transcript": " ".join(filter(None, parts)), "seconds": monotonic() - started}


def main():
    model_path, configuration_path, output_path = sys.argv[1:4]
    configuration = json.loads(Path(configuration_path).read_text(encoding="utf-8"))
    SetLogLevel(-1)
    model = Model(model_path)
    results = []
    for filename in configuration["files"]:
        result = transcribe(model, configuration["grammar"], Path(filename))
        print(json.dumps(result), flush=True)
        results.append(result)
    Path(output_path).write_text(json.dumps(results, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
