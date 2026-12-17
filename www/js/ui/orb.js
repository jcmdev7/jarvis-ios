// Orb Renderer - Canvas 2D animé (réactif audio/état)
export class OrbRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
    this.width = 0;
    this.height = 0;
    this.dpr = window.devicePixelRatio || 1;

    this.state = 'idle'; // idle, wake, listening, speaking, error
    this.audioLevel = 0;
    this.targetLevel = 0;

    // Animation
    this.time = 0;
    this.particles = [];
    this.ringPhase = 0;
    this.pulseScale = 1;
    this.targetPulseScale = 1;

    // Couleurs par état
    this.colors = {
      idle: { primary: '#00ff88', secondary: '#00cc6a', glow: 'rgba(0,255,136,0.4)' },
      wake: { primary: '#ffcc00', secondary: '#ffaa00', glow: 'rgba(255,204,0,0.6)' },
      listening: { primary: '#00ff88', secondary: '#00dd77', glow: 'rgba(0,255,136,0.7)' },
      speaking: { primary: '#00ff88', secondary: '#00ee77', glow: 'rgba(0,255,136,0.9)' },
      error: { primary: '#ff4466', secondary: '#cc3355', glow: 'rgba(255,68,102,0.7)' }
    };

    this.init();
    this.animate();
  }

  init() {
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.createParticles(30);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width * this.dpr;
    this.height = rect.height * this.dpr;
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = rect.width + 'px';
    this.canvas.style.height = rect.height + 'px';
    this.ctx.scale(this.dpr, this.dpr);
    this.centerX = rect.width / 2;
    this.centerY = rect.height / 2;
    this.baseRadius = Math.min(this.centerX, this.centerY) * 0.6;
  }

  createParticles(count) {
    this.particles = [];
    for (let i = 0; i < count; i++) {
      this.particles.push({
        angle: Math.random() * Math.PI * 2,
        radius: this.baseRadius * (0.8 + Math.random() * 0.4),
        speed: 0.002 + Math.random() * 0.005,
        size: 1 + Math.random() * 2.5,
        alpha: 0.2 + Math.random() * 0.5,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  setState(state) {
    if (this.state !== state) {
      this.state = state;
      // Transition pulse
      this.targetPulseScale = state === 'speaking' ? 1.15 : (state === 'wake' ? 1.1 : 1.0);
    }
  }

  setAudioLevel(level) {
    this.targetLevel = Math.min(1, level * 8); // Amplifier pour visuel
  }

  animate() {
    this.time += 0.016; // ~60fps
    this.ringPhase += 0.02;

    // Interpolation smooth
    this.audioLevel += (this.targetLevel - this.audioLevel) * 0.15;
    this.pulseScale += (this.targetPulseScale - this.pulseScale) * 0.1;

    this.draw();
    requestAnimationFrame(() => this.animate());
  }

  draw() {
    const ctx = this.ctx;
    const w = this.canvas.width / this.dpr;
    const h = this.canvas.height / this.dpr;

    // Clear
    ctx.clearRect(0, 0, w, h);

    const colors = this.colors[this.state];
    const radius = this.baseRadius * this.pulseScale;
    const audioBoost = 1 + this.audioLevel * 0.3;

    // 1. Glow extérieur (pulsant)
    const glowRadius = radius * (1.5 + this.audioLevel * 0.5);
    const gradient = ctx.createRadialGradient(this.centerX, this.centerY, 0, this.centerX, this.centerY, glowRadius);
    gradient.addColorStop(0, colors.glow);
    gradient.addColorStop(1, 'transparent');
    ctx.beginPath();
    ctx.arc(this.centerX, this.centerY, glowRadius, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();

    // 2. Anneaux concentriques animés
    this.drawRings(ctx, radius, colors, audioBoost);

    // 3. Particules orbite
    this.drawParticles(ctx, radius, colors, audioBoost);

    // 4. Sphère centrale
    this.drawCore(ctx, radius, colors, audioBoost);

    // 5. Ondes audio (quand speaking/listening)
    if (this.state === 'speaking' || this.state === 'listening') {
      this.drawWaveform(ctx, radius, colors);
    }
  }

  drawRings(ctx, radius, colors, audioBoost) {
    const numRings = 3;
    for (let i = 0; i < numRings; i++) {
      const ringRadius = radius * (1.1 + i * 0.15) * audioBoost;
      const phase = this.ringPhase + i * 1.5;
      const opacity = 0.15 * (1 - i / numRings) * (this.state === 'speaking' ? 1.5 : 1);

      ctx.beginPath();
      ctx.arc(this.centerX, this.centerY, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle = this.hexToRgba(colors.primary, opacity * (0.5 + 0.5 * Math.sin(phase)));
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  drawParticles(ctx, radius, colors, audioBoost) {
    for (const p of this.particles) {
      p.angle += p.speed * (this.state === 'speaking' ? 3 : 1);
      const r = radius * p.radius / this.baseRadius * audioBoost;
      const x = this.centerX + Math.cos(p.angle) * r;
      const y = this.centerY + Math.sin(p.angle) * r;
      const size = p.size * (0.5 + 0.5 * Math.sin(this.time * 3 + p.phase)) * audioBoost;

      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fillStyle = this.hexToRgba(colors.primary, p.alpha * (this.state === 'speaking' ? 1.5 : 1));
      ctx.fill();
    }
  }

  drawCore(ctx, radius, colors, audioBoost) {
    const coreRadius = radius * 0.65 * audioBoost;

    // Gradient radial
    const grad = ctx.createRadialGradient(
      this.centerX, this.centerY, 0,
      this.centerX, this.centerY, coreRadius
    );
    grad.addColorStop(0, this.lightenColor(colors.primary, 40));
    grad.addColorStop(0.5, colors.primary);
    grad.addColorStop(1, colors.secondary);

    ctx.beginPath();
    ctx.arc(this.centerX, this.centerY, coreRadius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Highlight supérieur
    const highlight = ctx.createRadialGradient(
      this.centerX - coreRadius * 0.3, this.centerY - coreRadius * 0.3, 0,
      this.centerX - coreRadius * 0.3, this.centerY - coreRadius * 0.3, coreRadius * 0.7
    );
    highlight.addColorStop(0, 'rgba(255,255,255,0.3)');
    highlight.addColorStop(1, 'transparent');
    ctx.beginPath();
    ctx.arc(this.centerX, this.centerY, coreRadius, 0, Math.PI * 2);
    ctx.fillStyle = highlight;
    ctx.fill();
  }

  drawWaveform(ctx, radius, colors) {
    const bars = 64;
    const barWidth = (radius * 2) / bars;
    const maxHeight = radius * 0.8;

    ctx.save();
    ctx.translate(this.centerX - radius, this.centerY);

    for (let i = 0; i < bars; i++) {
      // pseudo-waveform basée sur temps + audioLevel
      const phase = this.time * 10 + i * 0.3;
      const baseHeight = maxHeight * (0.1 + 0.4 * this.audioLevel);
      const variation = Math.sin(phase) * maxHeight * 0.3 * this.audioLevel;
      const height = Math.max(2, baseHeight + variation);

      const x = i * barWidth;
      const y = (radius - height / 2);

      const grad = ctx.createLinearGradient(0, y, 0, y + height);
      grad.addColorStop(0, this.hexToRgba(colors.primary, 0.8));
      grad.addColorStop(1, this.hexToRgba(colors.secondary, 0.3));

      ctx.fillStyle = grad;
      ctx.fillRect(x + 1, y, barWidth - 2, height);
    }
    ctx.restore();
  }

  hexToRgba(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  lightenColor(hex, percent) {
    const num = parseInt(hex.slice(1), 16);
    const amt = Math.round(2.55 * percent);
    const R = Math.min(255, (num >> 16) + amt);
    const G = Math.min(255, ((num >> 8) & 0xFF) + amt);
    const B = Math.min(255, (num & 0xFF) + amt);
    return `#${(0x1000000 + R * 0x10000 + G * 0x100 + B).toString(16).slice(1)}`;
  }
}