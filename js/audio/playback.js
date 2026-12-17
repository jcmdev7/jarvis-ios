// Audio Playback - Streaming TTS (Opus/PCM) via Web Audio API
export class AudioPlayback {
  constructor() {
    this.ctx = null;
    this.queue = [];
    this.playing = false;
    this.currentSource = null;
    this.gainNode = null;
    this.volume = 1.0;
    this.muted = false;
  }

  async init() {
    if (this.ctx) return;
    this.ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = this.volume;
    this.gainNode.connect(this.ctx.destination);

    // Débloquer contexte sur interaction utilisateur (iOS/Safari)
    document.addEventListener('click', () => this.unlock(), { once: true });
    document.addEventListener('keydown', () => this.unlock(), { once: true });
  }

  unlock() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  async play(base64Audio, format = 'opus') {
    await this.init();

    let audioBuffer;
    if (format === 'opus' || format === 'ogg') {
      audioBuffer = await this.decodeOpus(base64Audio);
    } else if (format === 'pcm16' || format === 'raw') {
      audioBuffer = this.decodePCM16(base64Audio);
    } else if (format === 'wav') {
      audioBuffer = await this.decodeWAV(base64Audio);
    } else {
      console.warn('[Playback] Unknown format:', format);
      return;
    }

    this.queue.push(audioBuffer);
    this.processQueue();
  }

  async decodeOpus(base64) {
    // Opus dans conteneur OGG - utiliser decodeAudioData natif
    const binary = this.base64ToArrayBuffer(base64);
    return await this.ctx.decodeAudioData(binary);
  }

  decodePCM16(base64) {
    // PCM 16-bit brut -> AudioBuffer
    const binary = this.base64ToArrayBuffer(base64);
    const int16 = new Int16Array(binary);
    const float32 = new Float32Array(int16.length);
    for (let i = 0; i < int16.length; i++) {
      float32[i] = int16[i] / 32768;
    }
    // Assumer 24kHz ou 16kHz selon serveur
    const sampleRate = 24000; // Gemini Live TTS = 24kHz
    const buffer = this.ctx.createBuffer(1, float32.length, sampleRate);
    buffer.copyToChannel(float32, 0);
    return buffer;
  }

  async decodeWAV(base64) {
    const binary = this.base64ToArrayBuffer(base64);
    return await this.ctx.decodeAudioData(binary);
  }

  base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  processQueue() {
    if (this.playing || this.queue.length === 0) return;
    this.playing = true;
    this.playNext();
  }

  playNext() {
    if (this.queue.length === 0) {
      this.playing = false;
      return;
    }

    const buffer = this.queue.shift();
    this.currentSource = this.ctx.createBufferSource();
    this.currentSource.buffer = buffer;
    this.currentSource.connect(this.gainNode);

    this.currentSource.onended = () => {
      this.currentSource = null;
      this.playNext();
    };

    this.currentSource.start(0);
  }

  stop() {
    if (this.currentSource) {
      this.currentSource.stop();
      this.currentSource.disconnect();
      this.currentSource = null;
    }
    this.queue = [];
    this.playing = false;
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.gainNode) this.gainNode.gain.value = this.muted ? 0 : this.volume;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.gainNode) this.gainNode.gain.value = muted ? 0 : this.volume;
  }

  // Envoyer référence au worklet AEC pour annulation d'écho
  sendReferenceToAEC(workletPort) {
    if (!this.currentSource || !workletPort) return;

    // Créer un nœud pour capturer le signal de playback
    // Note: en pratique, on utiliserait un MediaStreamAudioDestinationNode
    // ou on connecterait le TTS source au worklet directement
  }
}