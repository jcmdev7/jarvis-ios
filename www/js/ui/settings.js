// Settings UI - Panneau paramètres modal
export class SettingsUI {
  constructor(container, app) {
    this.container = container;
    this.app = app;
    this.settings = this.loadSettings();
  }

  loadSettings() {
    try {
      return JSON.parse(localStorage.getItem('jarvis-settings') || '{}');
    } catch {
      return {};
    }
  }

  saveSettings() {
    localStorage.setItem('jarvis-settings', JSON.stringify(this.settings));
  }

  get(key, defaultValue) {
    return this.settings[key] ?? defaultValue;
  }

  set(key, value) {
    this.settings[key] = value;
    this.saveSettings();
  }

  render() {
    this.container.innerHTML = `
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Wake Word</span>
          <span class="setting-desc">Détection "Jarvis" toujours active</span>
        </div>
        <button class="toggle ${this.get('wakeEnabled', true) ? 'active' : ''}" data-key="wakeEnabled" aria-pressed="${this.get('wakeEnabled', true)}"></button>
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Seuil wake word</span>
          <span class="setting-desc">Sensibilité (0.5 - 0.95)</span>
        </div>
        <input type="range" min="0.5" max="0.95" step="0.01" value="${this.get('wakeThreshold', 0.85)}" data-key="wakeThreshold" style="width: 120px;">
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Réponse vocale</span>
          <span class="setting-desc">JARVIS parle (TTS)</span>
        </div>
        <button class="toggle ${this.get('ttsEnabled', true) ? 'active' : ''}" data-key="ttsEnabled" aria-pressed="${this.get('ttsEnabled', true)}"></button>
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Volume</span>
          <span class="setting-desc">Volume sortie audio</span>
        </div>
        <input type="range" min="0" max="1" step="0.05" value="${this.get('volume', 1)}" data-key="volume" style="width: 120px;">
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Profil utilisateur</span>
          <span class="setting-desc">Rôle pour permissions</span>
        </div>
        <select class="select" data-key="role">
          <option value="admin" ${this.get('role', 'admin') === 'admin' ? 'selected' : ''}>Admin</option>
          <option value="adult" ${this.get('role', 'admin') === 'adult' ? 'selected' : ''}>Adulte</option>
          <option value="child" ${this.get('role', 'admin') === 'child' ? 'selected' : ''}>Enfant</option>
          <option value="guest" ${this.get('role', 'admin') === 'guest' ? 'selected' : ''}>Invité</option>
        </select>
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">User ID</span>
          <span class="setting-desc">Identifiant unique</span>
        </div>
        <input type="text" value="${this.get('userId', 'web-user')}" data-key="userId" style="width: 140px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); color: var(--fg); font-size: 14px;">
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Serveur WebSocket</span>
          <span class="setting-desc">Adresse du serveur Jarvis</span>
        </div>
        <input type="text" value="${this.get('wsHost', '')}" data-key="wsHost" placeholder="Auto (même hôte)" style="width: 140px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg); color: var(--fg); font-size: 14px;">
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Microphone</span>
          <span class="setting-desc">Tester le niveau d'entrée</span>
        </div>
        <button class="icon-btn" id="btn-test-mic" style="width: auto; padding: 0 16px;">Tester</button>
      </div>
      <div class="setting-row">
        <div class="setting-info">
          <span class="setting-label">Réinitialiser</span>
          <span class="setting-desc">Effacer tous les réglages locaux</span>
        </div>
        <button class="icon-btn" id="btn-reset-settings" style="width: auto; padding: 0 16px; color: var(--danger);">Réinitialiser</button>
      </div>
    `;

    this.bindEvents();
  }

  bindEvents() {
    // Toggles
    this.container.querySelectorAll('.toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        const newVal = !this.get(key, false);
        this.set(key, newVal);
        btn.classList.toggle('active', newVal);
        btn.setAttribute('aria-pressed', newVal);
        this.applySetting(key, newVal);
      });
    });

    // Range inputs
    this.container.querySelectorAll('input[type="range"]').forEach(input => {
      input.addEventListener('input', () => {
        const key = input.dataset.key;
        const val = parseFloat(input.value);
        this.set(key, val);
        this.applySetting(key, val);
      });
    });

    // Select
    this.container.querySelector('[data-key="role"]').addEventListener('change', (e) => {
      this.set('role', e.target.value);
      this.applySetting('role', e.target.value);
    });

    // Text inputs
    this.container.querySelector('[data-key="userId"]').addEventListener('change', (e) => {
      this.set('userId', e.target.value);
      this.applySetting('userId', e.target.value);
    });

    this.container.querySelector('[data-key="wsHost"]').addEventListener('change', (e) => {
      this.set('wsHost', e.target.value);
      // Reconnect nécessaire
    });

    // Test mic
    this.container.querySelector('#btn-test-mic').addEventListener('click', () => this.testMicrophone());

    // Reset
    this.container.querySelector('#btn-reset-settings').addEventListener('click', () => {
      if (confirm('Réinitialiser tous les réglages ?')) {
        localStorage.removeItem('jarvis-settings');
        this.settings = {};
        this.render();
        this.applyAllSettings();
      }
    });
  }

  applySetting(key, value) {
    switch (key) {
      case 'wakeEnabled':
        if (value) this.app.startWakeWord(); else this.app.stopWakeWord();
        break;
      case 'wakeThreshold':
        this.app.wakeWord.setThreshold(value);
        break;
      case 'ttsEnabled':
        // Géré côté serveur via message
        this.app.sendMessage('set_tts', { enabled: value });
        break;
      case 'volume':
        this.app.playback.setVolume(value);
        break;
      case 'role':
        this.app.state.role = value;
        this.app.sendMessage('set_role', { role: value });
        break;
      case 'userId':
        this.app.state.userId = value;
        // Reconnexion nécessaire
        this.app.connect();
        break;
    }
  }

  applyAllSettings() {
    Object.entries(this.settings).forEach(([k, v]) => this.applySetting(k, v));
  }

  async testMicrophone() {
    const btn = this.container.querySelector('#btn-test-mic');
    btn.textContent = 'Test...';
    btn.disabled = true;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      let maxLevel = 0;

      const measure = () => {
        analyser.getByteFrequencyData(data);
        const avg = data.reduce((a, b) => a + b, 0) / data.length;
        maxLevel = Math.max(maxLevel, avg);
        if (ctx.state === 'running') requestAnimationFrame(measure);
      };
      measure();

      setTimeout(() => {
        stream.getTracks().forEach(t => t.stop());
        ctx.close();
        btn.textContent = `Niveau: ${Math.round(maxLevel/255*100)}%`;
        setTimeout(() => { btn.textContent = 'Tester'; btn.disabled = false; }, 2000);
      }, 3000);
    } catch (err) {
      btn.textContent = 'Erreur: ' + err.message;
      setTimeout(() => { btn.textContent = 'Tester'; btn.disabled = false; }, 3000);
    }
  }
}