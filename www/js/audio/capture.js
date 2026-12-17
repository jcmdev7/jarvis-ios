// Audio Capture - Web Audio API avec AEC natif (AudioWorklet)
export class AudioCapture {
  constructor(onDataCallback, onLevelCallback) {
    this.onData = onDataCallback;
    this.onLevel = onLevelCallback;
    this.ctx = null;
    this.stream = null;
    this.source = null;
    this.processor = null;
    this.workletNode = null;
    this.running = false;
    this.paused = false;
    this.bufferSize = 4096; // 4096 samples @ 48kHz = ~85ms
    this.sampleRate = 48000;
    this.targetSampleRate = 16000; // Pour wake word / serveur
    this.resampleBuffer = new Float32Array(0);
    this.resampleRatio = this.sampleRate / this.targetSampleRate;
  }

  async start() {
    if (this.running) return;

    // Demander permission micro avec echoCancellation: true (AEC natif navigateur)
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        sampleRate: this.sampleRate,
        channelCount: 1,
        echoCancellation: true,      // AEC natif (WebRTC)
        noiseSuppression: true,      // NS natif
        autoGainControl: false       // On gère le gain nous-même
      }
    });

    this.ctx = new AudioContext({ sampleRate: this.sampleRate, latencyHint: 'interactive' });

    // Charger AudioWorklet pour AEC avancé + resampling
    await this.ctx.audioWorklet.addModule('/js/audio/worklets/aec-processor.js');

    this.source = this.ctx.createMediaStreamSource(this.stream);

    // Worklet node pour traitement temps-réel
    this.workletNode = new AudioWorkletNode(this.ctx, 'aec-processor', {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [1],
      processorOptions: {
        targetSampleRate: this.targetSampleRate,
        bufferSize: this.bufferSize
      }
    });

    // Recevoir données PCM 16kHz du worklet
    this.workletNode.port.onmessage = (e) => {
      if (e.data.type === 'pcm16' && this.running && !this.paused) {
        this.onData(e.data.buffer);
        // Level pour UI
        let sum = 0;
        const view = new Int16Array(e.data.buffer);
        for (let i = 0; i < view.length; i++) sum += view[i] * view[i];
        const rms = Math.sqrt(sum / view.length) / 32768;
        this.onLevel(rms);
      }
    };

    // Connecter: source -> worklet -> destination (pour entendre si besoin)
    this.source.connect(this.workletNode);
    // this.workletNode.connect(this.ctx.destination); // Pas de monitoring par défaut

    this.running = true;
    console.log('[AudioCapture] Started at', this.sampleRate, '->', this.targetSampleRate);
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.paused = false;

    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode = null;
    }
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close();
      this.ctx = null;
    }
    console.log('[AudioCapture] Stopped');
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
  }

  // Pour compatibilité: envoi manuel PCM (si pas de worklet)
  sendPCM16(pcm16) {
    if (this.onData) this.onData(pcm16);
  }

  getAudioContext() {
    return this.ctx;
  }
}

// Fallback sans AudioWorklet (Safari ancien, etc.)
export class AudioCaptureFallback {
  constructor(onDataCallback, onLevelCallback) {
    this.onData = onDataCallback;
    this.onLevel = onLevelCallback;
    this.ctx = null;
    this.stream = null;
    this.processor = null;
    this.running = false;
    this.bufferSize = 4096;
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { sampleRate: 48000, channelCount: 1, echoCancellation: true, noiseSuppression: true }
    });
    this.ctx = new AudioContext({ sampleRate: 48000 });
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.processor = this.ctx.createScriptProcessor(this.bufferSize, 1, 1);
    this.processor.onaudioprocess = (e) => this.onAudioProcess(e);
    this.source.connect(this.processor);
    this.processor.connect(this.ctx.destination);
    this.running = true;
  }

  onAudioProcess(e) {
    if (!this.running) return;
    const input = e.inputBuffer.getChannelData(0);
    // Downsample 48k -> 16k (simple decimation avec filtre)
    const output = new Int16Array(Math.floor(input.length / 3));
    for (let i = 0, j = 0; i < input.length; i += 3, j++) {
      // Moyenne simple 3 échantillons (anti-aliasing basique)
      const v = (input[i] + input[i+1] + input[i+2]) / 3;
      output[j] = Math.max(-32768, Math.min(32767, v * 32768));
    }
    this.onData(output.buffer);
    // Level
    let sum = 0;
    for (let i = 0; i < output.length; i++) sum += output[i] * output[i];
    this.onLevel(Math.sqrt(sum / output.length) / 32768);
  }

  stop() {
    this.running = false;
    if (this.processor) { this.processor.disconnect(); this.processor = null; }
    if (this.source) { this.source.disconnect(); this.source = null; }
    if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; }
    if (this.ctx) { this.ctx.close(); this.ctx = null; }
  }

  pause() { this.running = false; }
  resume() { this.running = true; }
}