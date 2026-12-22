import { Model } from 'vosk-browser';

export class SpeechEngine {
  model = null;

  async load(url, onProgress) {
    const started = performance.now();
    onProgress('Loading local model and initializing Vosk…');
    // Use a stable URL so Vosk can reuse its IndexedDB model cache between visits.
    const model = new Model(new URL(url, location.href).href, 0);
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Model download or initialization timed out.')), 15 * 60 * 1000);
        model.on('load', message => {
          clearTimeout(timeout);
          if (message.result) resolve();
          else reject(new Error('Vosk could not initialize the model.'));
        });
        model.on('error', message => {
          clearTimeout(timeout);
          reject(new Error(message.error || 'Model loading failed.'));
        });
      });
      this.model = model;
      return (performance.now() - started) / 1000;
    } catch (error) {
      model.terminate();
      throw error;
    }
  }
  recognizer(sampleRate, grammar, onPartial, onResult) {
    if (!this.model?.ready) throw new Error('Speech model is not ready.');
    const recognizer = new this.model.KaldiRecognizer(sampleRate, JSON.stringify(grammar));
    recognizer.on('partialresult', message => onPartial(message.result.partial ?? ''));
    recognizer.on('result', message => onResult(message.result.text ?? ''));
    return recognizer;
  }

  async microphone(deviceId, grammar, callbacks) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true
      }
    });
    let context;
    let recognizer;
    try {
      context = new AudioContext({ sampleRate: 16000 });
      await context.audioWorklet.addModule(new URL(import.meta.env.BASE_URL + 'pcm-capture.js', location.href).href);
      const node = new AudioWorkletNode(context, 'pcm-capture');
      const source = context.createMediaStreamSource(stream);
      const gain = context.createGain();
      gain.gain.value = 0;
      recognizer = this.recognizer(context.sampleRate, grammar, callbacks.partial, callbacks.result);
      let stopped = false;
      let pendingReplies = 0;
      let flushComplete;
      const received = () => {
        pendingReplies--;
        if (pendingReplies === 0) flushComplete?.();
      };
      recognizer.on('partialresult', received);
      recognizer.on('result', received);
      node.port.onmessage = ({ data }) => {
        if (stopped) return;
        let sum = 0;
        for (const sample of data) sum += sample * sample;
        callbacks.level(Math.min(1, Math.sqrt(sum / data.length) * 4));
        pendingReplies++;
        recognizer.acceptWaveformFloat(data, context.sampleRate);
      };
      source.connect(node).connect(gain).connect(context.destination);
      await context.resume();
      const stop = async () => {
        if (stopped) return;
        stopped = true;
        node.port.onmessage = null;
        source.disconnect();
        node.disconnect();
        stream.getTracks().forEach(track => track.stop());
        await context.close();
        let timeout;
        try {
          await new Promise((resolve, reject) => {
            flushComplete = resolve;
            timeout = setTimeout(() => reject(new Error('Speech recognition timed out.')), 30000);
            pendingReplies++;
            recognizer.retrieveFinalResult();
          });
        } finally {
          clearTimeout(timeout);
          recognizer.remove();
          callbacks.level(0);
        }
      };
      for (const track of stream.getTracks()) track.addEventListener('ended', callbacks.disconnected, { once: true });
      return { stop };
    } catch (error) {
      recognizer?.remove();
      stream.getTracks().forEach(track => track.stop());
      await context?.close();
      throw error;
    }
  }

  async audioFile(file, grammar, callbacks) {
    const context = new OfflineAudioContext(1, 1, 16000);
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const recognizer = this.recognizer(buffer.sampleRate, grammar, callbacks.partial, callbacks.result);
    let timeout;
    try {
      const channel = buffer.getChannelData(0);
      // Vosk emits one partial or final event per submitted chunk and one for the flush.
      // Wait for every reply so a slower model cannot lose the end of an utterance.
      const expectedReplies = Math.ceil(channel.length / 2048) + 2;
      let replies = 0;
      const finished = new Promise((resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('Speech recognition timed out.')), 30000);
        const received = () => {
          if (++replies === expectedReplies) resolve();
        };
        recognizer.on('partialresult', received);
        recognizer.on('result', received);
      });
      for (let offset = 0; offset < channel.length; offset += 2048) {
        recognizer.acceptWaveformFloat(channel.subarray(offset, offset + 2048), buffer.sampleRate);
      }
      recognizer.acceptWaveformFloat(new Float32Array(16000), buffer.sampleRate);
      recognizer.retrieveFinalResult();
      await finished;
    } finally {
      clearTimeout(timeout);
      recognizer.remove();
    }
  }
}
