// Wake Word Detector - TensorFlow.js (modèle 500 Ko quantifié)
import * as tf from 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.20.0/dist/tf.min.js';

export class WakeWordDetector {
  constructor(modelLoader, onDetectCallback) {
    this.modelLoader = modelLoader;
    this.onDetect = onDetectCallback;
    this.model = null;
    this.running = false;
    this.paused = false;

    // Config
    this.sampleRate = 16000;
    this.frameSize = 512; // 32ms @ 16kHz
    this.frameShift = 160; // 10ms
    this.numMfcc = 40;
    this.numFrames = 49; // ~490ms context window
    this.threshold = 0.85;
    this.minInterval = 2000; // ms entre détections
    this.lastDetect = 0;

    // Buffers MFCC
    this.audioBuffer = new Float32Array(0);
    this.mfccBuffer = []; // Array de frames [numFrames, numMfcc]
    this.frameCount = 0;

    // Précalcul filtres Mel
    this.melFilters = null;
    this.dctMatrix = null;
    this.window = null;

    // State
    this.smoothing = 0;
  }

  async loadModel() {
    // Charger modèle TF.js depuis IndexedDB ou réseau
    this.model = await this.modelLoader.load('wake-word', '/models/wake-word/model.json');
    this.model.predict(tf.zeros([1, this.numFrames, this.numMfcc, 1])); // Warmup
    this.initMfcc();
    console.log('[WakeWord] Model loaded');
  }

  initMfcc() {
    // Fenêtre Hann
    this.window = new Float32Array(this.frameSize);
    for (let i = 0; i < this.frameSize; i++) {
      this.window[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (this.frameSize - 1)));
    }

    // Filtres Mel (40 filtres, 16kHz, 512 FFT)
    this.melFilters = this.createMelFilters(this.numMfcc, this.frameSize, this.sampleRate);

    // DCT Matrix pour MFCC
    this.dctMatrix = this.createDCTMatrix(this.numMfcc, this.numMfcc);
  }

  createMelFilters(numFilters, fftSize, sampleRate) {
    const melMin = this.hzToMel(0);
    const melMax = this.hzToMel(sampleRate / 2);
    const melPoints = new Float32Array(numFilters + 2);
    for (let i = 0; i < melPoints.length; i++) {
      melPoints[i] = melMin + (melMax - melMin) * i / (numFilters + 1);
    }
    const hzPoints = melPoints.map(m => this.melToHz(m));
    const binPoints = hzPoints.map(hz => Math.floor((fftSize + 1) * hz / sampleRate));

    const filters = new Float32Array(numFilters * (fftSize / 2 + 1));
    for (let m = 1; m <= numFilters; m++) {
      const fPrev = binPoints[m - 1];
      const fCurr = binPoints[m];
      const fNext = binPoints[m + 1];
      for (let k = fPrev; k < fCurr; k++) {
        filters[(m - 1) * (fftSize / 2 + 1) + k] = (k - fPrev) / (fCurr - fPrev);
      }
      for (let k = fCurr; k < fNext; k++) {
        filters[(m - 1) * (fftSize / 2 + 1) + k] = (fNext - k) / (fNext - fCurr);
      }
    }
    return filters;
  }

  createDCTMatrix(numMfcc, numFilters) {
    const matrix = new Float32Array(numMfcc * numFilters);
    for (let i = 0; i < numMfcc; i++) {
      for (let j = 0; j < numFilters; j++) {
        matrix[i * numFilters + j] = Math.cos(Math.PI * i * (j + 0.5) / numFilters);
      }
    }
    return matrix;
  }

  hzToMel(hz) { return 2595 * Math.log10(1 + hz / 700); }
  melToHz(mel) { return 700 * (Math.pow(10, mel / 2595) - 1); }

  start() {
    this.running = true;
    this.paused = false;
    this.audioBuffer = new Float32Array(0);
    this.mfccBuffer = [];
    this.frameCount = 0;
    this.smoothing = 0;
    console.log('[WakeWord] Started');
  }

  stop() {
    this.running = false;
    this.paused = true;
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; }

  // Appelé par AudioCapture avec PCM 16kHz Int16
  feedPCM16(int16Buffer) {
    if (!this.running || this.paused || !this.model) return;

    // Convertir Int16 -> Float32 [-1, 1]
    const float32 = new Float32Array(int16Buffer.length);
    const view = new Int16Array(int16Buffer);
    for (let i = 0; i < view.length; i++) {
      float32[i] = view[i] / 32768;
    }

    // Ajouter au buffer circulaire
    this.appendAudio(float32);

    // Traiter frames complètes
    while (this.audioBuffer.length >= this.frameSize) {
      this.processFrame();
    }
  }

  appendAudio(newAudio) {
    const newLen = this.audioBuffer.length + newAudio.length;
    const combined = new Float32Array(newLen);
    combined.set(this.audioBuffer);
    combined.set(newAudio, this.audioBuffer.length);
    this.audioBuffer = combined;
  }

  processFrame() {
    // Extraire frame avec fenêtre
    const frame = new Float32Array(this.frameSize);
    frame.set(this.audioBuffer.subarray(0, this.frameSize));
    for (let i = 0; i < this.frameSize; i++) frame[i] *= this.window[i];

    // Décaler buffer
    this.audioBuffer = this.audioBuffer.subarray(this.frameShift);

    // FFT -> Power Spectrum
    const spectrum = this.computePowerSpectrum(frame);

    // Filtres Mel -> log energies
    const melEnergies = this.applyMelFilters(spectrum);

    // DCT -> MFCC
    const mfcc = this.applyDCT(melEnergies);

    // CMVN (Cepstral Mean Variance Normalization) simple
    this.normalizeMFCC(mfcc);

    // Ajouter au buffer MFCC
    this.mfccBuffer.push(mfcc);
    this.frameCount++;

    // Garder seulement numFrames dernières frames
    if (this.mfccBuffer.length > this.numFrames) {
      this.mfccBuffer.shift();
    }

    // Inférence quand buffer plein
    if (this.mfccBuffer.length === this.numFrames) {
      this.runInference();
    }
  }

  computePowerSpectrum(frame) {
    // FFT radix-2 simple (512 points)
    const N = this.frameSize;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    real.set(frame);

    // FFT itérative (Cooley-Tukey)
    this.fft(real, imag, N);

    // Power spectrum (N/2 + 1)
    const spectrum = new Float32Array(N / 2 + 1);
    for (let k = 0; k <= N / 2; k++) {
      spectrum[k] = real[k] * real[k] + imag[k] * imag[k];
    }
    return spectrum;
  }

  fft(real, imag, N) {
    // Bit-reverse
    for (let i = 1, j = 0; i < N; i++) {
      let bit = N >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [real[i], real[j]] = [real[j], real[i]];
        [imag[i], imag[j]] = [imag[j], imag[i]];
      }
    }
    // Danielson-Lanczos
    for (let len = 2; len <= N; len <<= 1) {
      const angle = -2 * Math.PI / len;
      const wlenR = Math.cos(angle);
      const wlenI = Math.sin(angle);
      for (let i = 0; i < N; i += len) {
        let wR = 1, wI = 0;
        for (let j = 0; j < len / 2; j++) {
          const uR = real[i + j];
          const uI = imag[i + j];
          const vR = real[i + j + len/2] * wR - imag[i + j + len/2] * wI;
          const vI = real[i + j + len/2] * wI + imag[i + j + len/2] * wR;
          real[i + j] = uR + vR;
          imag[i + j] = uI + vI;
          real[i + j + len/2] = uR - vR;
          imag[i + j + len/2] = uI - vI;
          // Next w
          const nwR = wR * wlenR - wI * wlenI;
          const nwI = wR * wlenI + wI * wlenR;
          wR = nwR; wI = nwI;
        }
      }
    }
  }

  applyMelFilters(spectrum) {
    const numFilters = this.numMfcc;
    const fftBins = spectrum.length;
    const energies = new Float32Array(numFilters);
    for (let m = 0; m < numFilters; m++) {
      let sum = 0;
      const filter = this.melFilters.subarray(m * fftBins, (m + 1) * fftBins);
      for (let k = 0; k < fftBins; k++) {
        sum += filter[k] * spectrum[k];
      }
      energies[m] = Math.log(Math.max(sum, 1e-10));
    }
    return energies;
  }

  applyDCT(melEnergies) {
    const mfcc = new Float32Array(this.numMfcc);
    for (let i = 0; i < this.numMfcc; i++) {
      let sum = 0;
      for (let j = 0; j < this.numMfcc; j++) {
        sum += this.dctMatrix[i * this.numMfcc + j] * melEnergies[j];
      }
      mfcc[i] = sum;
    }
    return mfcc;
  }

  normalizeMFCC(mfcc) {
    // CMVN simple: soustraire moyenne mobile, diviser par écart-type
    // Pour simplifier: juste centrer sur frame courante
    let mean = 0;
    for (let i = 0; i < this.numMfcc; i++) mean += mfcc[i];
    mean /= this.numMfcc;
    for (let i = 0; i < this.numMfcc; i++) mfcc[i] -= mean;
  }

  async runInference() {
    // Input shape: [1, numFrames, numMfcc, 1]
    const input = tf.tensor4d(this.mfccBuffer.flat(), [1, this.numFrames, this.numMfcc, 1]);

    const prediction = await this.model.predict(input).data();
    input.dispose();

    const confidence = prediction[0]; // Supposons sortie sigmoid [0,1]

    // Lissage temporel
    this.smoothing = 0.7 * this.smoothing + 0.3 * confidence;

    // Détection avec seuil + intervalle minimum
    const now = Date.now();
    if (this.smoothing > this.threshold && now - this.lastDetect > this.minInterval) {
      this.lastDetect = now;
      this.onDetect(this.smoothing);
      this.smoothing = 0; // Reset après détection
    }
  }

  // Pour debug: ajuster seuil
  setThreshold(t) { this.threshold = t; }
  getThreshold() { return this.threshold; }
}