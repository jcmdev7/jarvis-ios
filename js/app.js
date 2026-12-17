// JARVIS Web - Application principale
import { AudioCapture } from './audio/capture.js';
import { WakeWordDetector } from './audio/wake-word.js';
import { AudioPlayback } from './audio/playback.js';
import { WSClient } from './ws/client.js';
import { OrbRenderer } from './ui/orb.js';
import { TranscriptUI } from './ui/transcript.js';
import { SettingsUI } from './ui/settings.js';
import { ModelLoader } from './utils/model-loader.js';

class JarvisApp {
  constructor() {
    this.state = {
      connected: false,
      listening: false,
      speaking: false,
      wakeActive: false,
      userId: 'web-user',
      role: 'admin',
      sessionId: null
    };

    this.elements = {};
    this.initDOM();
    this.initModules();
    this.bindEvents();
    this.registerSW();
    this.handleInstallPrompt();
  }

  initDOM() {
    this.elements = {
      statusBadge: document.getElementById('status-badge'),
      orbCanvas: document.getElementById('orb-canvas'),
      orbRing: document.getElementById('orb-ring'),
      transcript: document.getElementById('transcript'),
      micBtn: document.getElementById('mic-btn'),
      micIcon: document.getElementById('mic-icon'),
      modalOverlay: document.getElementById('modal-overlay'),
      settingsContent: document.getElementById('settings-content'),
      installBanner: document.getElementById('install-banner'),
      btnSettings: document.getElementById('btn-settings'),
      btnInstall: document.getElementById('btn-install'),
      btnDismissInstall: document.getElementById('btn-dismiss-install')
    };
  }

  initModules() {
    this.orb = new OrbRenderer(this.elements.orbCanvas);
    this.transcript = new TranscriptUI(this.elements.transcript);
    this.settings = new SettingsUI(this.elements.settingsContent, this);
    this.modelLoader = new ModelLoader();
    this.ws = new WSClient(this.onWSMessage.bind(this), this.onWSStateChange.bind(this));
    this.audioCapture = new AudioCapture(this.onAudioData.bind(this), this.onAudioLevel.bind(this));
    this.wakeWord = new WakeWordDetector(this.modelLoader, this.onWakeDetected.bind(this));
    this.playback = new AudioPlayback();
  }

  bindEvents() {
    // Micro button - toggle manuel
    this.elements.micBtn.addEventListener('click', () => this.toggleListening());

    // Settings modal
    this.elements.btnSettings.addEventListener('click', () => this.openSettings());
    this.elements.modalOverlay.addEventListener('click', (e) => {
      if (e.target === this.elements.modalOverlay) this.closeSettings();
    });

    // Install prompt
    this.elements.btnInstall.addEventListener('click', () => this.installPWA());
    this.elements.btnDismissInstall.addEventListener('click', () => this.hideInstallBanner());

    // Clavier - espace pour talk (accessibilité)
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        this.toggleListening();
      }
    });

    // Visibilité page - pause/reprise
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.pause(); else this.resume();
    });

    // Gestion erreurs globales
    window.addEventListener('error', (e) => this.onError(e.error));
    window.addEventListener('unhandledrejection', (e) => this.onError(e.reason));
  }

  async registerSW() {
    if ('serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js');
        console.log('[App] SW registered:', reg.scope);
        // Vérifier mises à jour
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              this.showUpdatePrompt();
            }
          });
        });
      } catch (err) {
        console.warn('[App] SW registration failed:', err);
      }
    }
  }

  handleInstallPrompt() {
    let deferredPrompt;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPrompt = e;
      this.showInstallBanner();
      this.deferredPrompt = deferredPrompt;
    });
    window.addEventListener('appinstalled', () => {
      this.hideInstallBanner();
      this.deferredPrompt = null;
    });
  }

  showInstallBanner() {
    this.elements.installBanner.classList.add('visible');
  }

  hideInstallBanner() {
    this.elements.installBanner.classList.remove('visible');
  }

  async installPWA() {
    if (this.deferredPrompt) {
      this.deferredPrompt.prompt();
      const { outcome } = await this.deferredPrompt.userChoice;
      if (outcome === 'accepted') console.log('[App] PWA installed');
      this.deferredPrompt = null;
      this.hideInstallBanner();
    }
  }

  showUpdatePrompt() {
    // TODO: toast "Nouvelle version dispo - rafraîchir"
    console.log('[App] Update available');
  }

  // ===== Connexion WebSocket =====
  async connect() {
    const wsUrl = this.getWSUrl();
    this.updateStatus('Connexion...');
    try {
      await this.ws.connect(wsUrl, this.state.userId);
    } catch (err) {
      this.onError(err);
      this.updateStatus('Échec connexion');
      // Retry exponentiel
      setTimeout(() => this.connect(), 5000);
    }
  }

  getWSUrl() {
    // Connexion directe au WebSocket Jarvis via Caddy (wss://jarvisjc.duckdns.org/ws/live/{user_id})
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = location.host; // jarvisjc.duckdns.org
    return `${protocol}//${host}/ws/live/${encodeURIComponent(this.state.userId)}`;
  }

  onWSStateChange(connected) {
    this.state.connected = connected;
    this.updateStatus(connected ? 'Prêt' : 'Déconnecté');
    this.elements.micBtn.disabled = !connected;
    if (connected) {
      this.startWakeWord();
    } else {
      this.stopWakeWord();
    }
  }

  onWSMessage(msg) {
    switch (msg.type) {
      case 'session_started':
        this.state.sessionId = msg.session_id;
        console.log('[App] Session started:', msg.session_id);
        break;
      case 'user_transcript':
        this.transcript.addLine(msg.text, 'user');
        break;
      case 'jarvis_transcript':
        this.transcript.addLine(msg.text, 'jarvis');
        break;
      case 'jarvis_audio':
        this.playback.play(msg.audio_b64, msg.format || 'opus');
        this.setSpeaking(true);
        break;
      case 'jarvis_audio_end':
        this.setSpeaking(false);
        break;
      case 'wake_word':
        this.onWakeDetected(msg.confidence);
        break;
      case 'state_change':
        this.handleStateChange(msg.state);
        break;
      case 'error':
        this.onError(new Error(msg.message));
        break;
      case 'pong':
        // keepalive
        break;
      default:
        console.log('[App] Unknown message:', msg);
    }
  }

  handleStateChange(state) {
    // États possibles: idle, listening, thinking, speaking, error
    this.setListening(state === 'listening');
    this.setSpeaking(state === 'speaking');
    this.setWakeActive(state === 'wake_detected');
  }

  // ===== Audio & Wake Word =====
  async startWakeWord() {
    if (this.state.wakeActive) return;
    try {
      await this.audioCapture.start();
      await this.wakeWord.loadModel();
      this.wakeWord.start();
      this.state.wakeActive = true;
      console.log('[App] Wake word active');
    } catch (err) {
      this.onError(err);
      this.transcript.addLine('Micro non autorisé. Activez dans les réglages.', 'system');
    }
  }

  stopWakeWord() {
    this.wakeWord.stop();
    this.audioCapture.stop();
    this.state.wakeActive = false;
  }

  toggleListening() {
    if (!this.state.connected) return;
    if (this.state.listening) {
      this.stopManualListening();
    } else {
      this.startManualListening();
    }
  }

  async startManualListening() {
    this.setListening(true);
    this.ws.send({ type: 'start_listening', manual: true });
  }

  stopManualListening() {
    this.setListening(false);
    this.ws.send({ type: 'stop_listening', manual: true });
  }

  onWakeDetected(confidence) {
    if (!this.state.connected) return;
    this.setWakeActive(true);
    this.transcript.addLine('🎯 Wake word détecté', 'system');
    this.ws.send({
      type: 'wake_detected',
      confidence,
      timestamp: Date.now()
    });
    // Le serveur répondra par state_change -> listening
  }

  onAudioData(pcmData) {
    if (!this.state.connected) return;
    // Envoi audio vers serveur (binaire)
    this.ws.sendBinary(pcmData);
  }

  onAudioLevel(level) {
    // Level pour orb visualisation
    this.orb.setAudioLevel(level);
  }

  setListening(active) {
    this.state.listening = active;
    this.elements.micBtn.classList.toggle('listening', active);
    this.elements.micBtn.classList.toggle('active', !active && this.state.wakeActive);
    this.elements.micBtn.setAttribute('aria-pressed', active);
    this.orb.setState(active ? 'listening' : (this.state.wakeActive ? 'wake' : 'idle'));
    this.elements.orbRing.classList.toggle('listening', active);
  }

  setSpeaking(active) {
    this.state.speaking = active;
    this.orb.setState(active ? 'speaking' : (this.state.listening ? 'listening' : 'idle'));
    this.elements.orbRing.classList.toggle('speaking', active);
    // Coupe le wake word pendant que Jarvis parle (anti-écho)
    if (active) this.wakeWord.pause(); else this.wakeWord.resume();
  }

  setWakeActive(active) {
    this.state.wakeActive = active;
    this.elements.orbRing.classList.toggle('wake', active);
    if (active) {
      this.orb.setState('wake');
      // Auto-retour idle après 3s si pas de suite
      clearTimeout(this.wakeTimeout);
      this.wakeTimeout = setTimeout(() => this.setWakeActive(false), 3000);
    }
  }

  updateStatus(text) {
    this.elements.statusBadge.textContent = text;
    this.elements.statusBadge.classList.toggle('active', this.state.connected);
  }

  openSettings() {
    this.settings.render();
    this.elements.modalOverlay.classList.add('visible');
  }

  closeSettings() {
    this.elements.modalOverlay.classList.remove('visible');
  }

  pause() {
    if (this.state.listening) this.stopManualListening();
    this.wakeWord.pause();
    this.audioCapture.pause();
  }

  resume() {
    this.audioCapture.resume();
    this.wakeWord.resume();
  }

  onError(err) {
    console.error('[App] Error:', err);
    this.transcript.addLine(`⚠️ ${err.message || err}`, 'system');
    this.orb.setState('error');
    this.elements.orbRing.classList.add('error');
    setTimeout(() => this.elements.orbRing.classList.remove('error'), 2000);
  }

  // API pour modules
  sendMessage(type, payload = {}) {
    this.ws.send({ type, ...payload });
  }

  sendBinary(data) {
    this.ws.sendBinary(data);
  }

  getState() {
    return { ...this.state };
  }
}

// Démarrage
document.addEventListener('DOMContentLoaded', () => {
  window.jarvisApp = new JarvisApp();
  window.jarvisApp.connect();
});

// Export pour debug console
export { JarvisApp };