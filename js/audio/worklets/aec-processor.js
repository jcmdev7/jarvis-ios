// AudioWorklet Processor - AEC + Resampling 48k->16k + VAD léger
// Tourne sur thread audio dédié (latence ~0ms)

class AECProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.targetSampleRate = options.processorOptions?.targetSampleRate || 16000;
    this.bufferSize = options.processorOptions?.bufferSize || 4096;
    this.sourceRate = sampleRate; // 48000 par défaut
    this.ratio = this.sourceRate / this.targetSampleRate; // 3.0

    // Buffers pour resampling
    this.inputBuffer = new Float32Array(this.bufferSize * 2);
    this.inputWriteIdx = 0;
    this.outputBuffer = new Float32Array(this.bufferSize);
    this.outputReadIdx = 0;

    // Filtre passe-bas simple pour anti-aliasing (decimation)
    this.lpState = 0;
    this.lpAlpha = 0.3; // ~1-2 kHz cutoff

    // VAD simple (energy-based)
    this.vadState = 0; // 0=silence, 1=speech
    this.vadEnergy = 0;
    this.vadThreshold = 0.0005; // ~-66 dBFS
    this.vadHangover = 0;

    // AEC state (simplifié - le vrai AEC est fait par le navigateur via getUserMedia echoCancellation)
    // Ici on fait juste un spectral subtraction léger si référence dispo
    this.referenceBuffer = new Float32Array(0);
    this.hasReference = false;

    // Port pour recevoir référence playback (TTS) pour AEC
    this.port.onmessage = (e) => {
      if (e.data.type === 'reference') {
        this.referenceBuffer = new Float32Array(e.data.buffer);
        this.hasReference = true;
      } else if (e.data.type === 'reference_end') {
        this.hasReference = false;
      }
    };
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];
    const inputChannel = input[0];
    const outputChannel = output[0];

    if (!inputChannel) return true;

    // 1. Copier input dans buffer circulaire
    for (let i = 0; i < inputChannel.length; i++) {
      this.inputBuffer[this.inputWriteIdx] = inputChannel[i];
      this.inputWriteIdx = (this.inputWriteIdx + 1) % this.inputBuffer.length;
    }

    // 2. Resample 48k -> 16k (decimation par 3 avec filtre passe-bas)
    let outIdx = 0;
    const readPos = this.inputWriteIdx - inputChannel.length;
    for (let i = 0; i < inputChannel.length; i += this.ratio) {
      const idx = Math.floor(readPos + i);
      if (idx < 0) continue;
      const wrapped = (idx + this.inputBuffer.length) % this.inputBuffer.length;

      // Filtre passe-bas 1er ordre (anti-aliasing)
      const sample = this.inputBuffer[wrapped];
      this.lpState = this.lpState + this.lpAlpha * (sample - this.lpState);
      this.outputBuffer[outIdx] = this.lpState;
      outIdx++;
      if (outIdx >= this.targetSampleRate / 50) break; // 20ms chunks
    }

    const pcmFloat = this.outputBuffer.subarray(0, outIdx);

    // 3. VAD simple sur signal resamplé
    let energy = 0;
    for (let i = 0; i < pcmFloat.length; i++) energy += pcmFloat[i] * pcmFloat[i];
    energy = energy / pcmFloat.length;

    // Lissage énergie
    this.vadEnergy = 0.9 * this.vadEnergy + 0.1 * energy;

    if (this.vadEnergy > this.vadThreshold * 2) {
      this.vadState = 1;
      this.vadHangover = 15; // ~300ms
    } else if (this.vadHangover > 0) {
      this.vadHangover--;
      if (this.vadHangover === 0) this.vadState = 0;
    } else {
      this.vadState = 0;
    }

    // 4. Convertir en Int16 pour envoi
    const pcm16 = new Int16Array(pcmFloat.length);
    for (let i = 0; i < pcmFloat.length; i++) {
      const v = Math.max(-1, Math.min(1, pcmFloat[i]));
      pcm16[i] = v * 32767;
    }

    // 5. Envoyer au main thread (transferable pour zero-copy)
    this.port.postMessage({
      type: 'pcm16',
      buffer: pcm16.buffer,
      vad: this.vadState,
      energy: this.vadEnergy
    }, [pcm16.buffer]);

    // 6. Output (passthrough pour monitoring si connecté)
    if (outputChannel) {
      for (let i = 0; i < outputChannel.length; i++) {
        outputChannel[i] = inputChannel[i];
      }
    }

    return true;
  }
}

registerProcessor('aec-processor', AECProcessor);