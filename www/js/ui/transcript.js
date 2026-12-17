// Transcript UI - Affichage conversation avec animations
export class TranscriptUI {
  constructor(container) {
    this.container = container;
    this.lines = [];
    this.maxLines = 50;
    this.visible = false;
  }

  addLine(text, type = 'jarvis') {
    const line = document.createElement('div');
    line.className = `transcript-line ${type}`;
    line.textContent = text;
    line.style.opacity = '0';
    line.style.transform = 'translateY(10px)';

    this.container.insertBefore(line, this.container.firstChild);
    this.lines.unshift({ element: line, type, text });

    // Animation entrée
    requestAnimationFrame(() => {
      line.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
      line.style.opacity = '1';
      line.style.transform = 'translateY(0)';
    });

    // Limiter nombre lignes
    if (this.lines.length > this.maxLines) {
      const old = this.lines.pop();
      this.fadeOutAndRemove(old.element);
    }

    // Afficher container
    if (!this.visible) {
      this.container.classList.add('visible');
      this.visible = true;
    }

    // Auto-scroll pas nécessaire (position fixed bottom)
    // Mais on peut ajouter scroll si container déborde
    this.checkOverflow();
  }

  fadeOutAndRemove(element) {
    element.style.transition = 'opacity 0.3s ease, transform 0.3s ease';
    element.style.opacity = '0';
    element.style.transform = 'translateY(-10px)';
    setTimeout(() => element.remove(), 300);
  }

  checkOverflow() {
    // Si trop de lignes, masquer les plus anciennes
    const maxHeight = this.container.offsetHeight;
    let totalHeight = 0;
    for (const { element } of this.lines) {
      totalHeight += element.offsetHeight;
      if (totalHeight > maxHeight) {
        element.style.display = 'none';
      } else {
        element.style.display = 'block';
      }
    }
  }

  clear() {
    this.lines.forEach(({ element }) => this.fadeOutAndRemove(element));
    this.lines = [];
    this.container.classList.remove('visible');
    this.visible = false;
  }

  setTyping(active) {
    // Indicateur "JARVIS tape..." ou "Écoute..."
    let indicator = this.container.querySelector('.typing-indicator');
    if (active) {
      if (!indicator) {
        indicator = document.createElement('div');
        indicator.className = 'transcript-line system typing-indicator';
        indicator.innerHTML = '<span class="dots"><span>.</span><span>.</span><span>.</span></span>';
        this.container.appendChild(indicator);
      }
    } else if (indicator) {
      indicator.remove();
    }
  }
}

// Styles pour typing indicator (injectés via JS pour éviter CSS séparé)
const style = document.createElement('style');
style.textContent = `
  .typing-indicator .dots { display: inline-flex; gap: 3px; }
  .typing-indicator .dots span {
    width: 6px; height: 6px; border-radius: 50%; background: currentColor;
    animation: bounce 1.4s ease-in-out infinite both;
  }
  .typing-indicator .dots span:nth-child(2) { animation-delay: 0.2s; }
  .typing-indicator .dots span:nth-child(3) { animation-delay: 0.4s; }
  @keyframes bounce { 0%,80%,100% { transform: scale(0.5); opacity: 0.5; } 40% { transform: scale(1); opacity: 1; } }
`;
document.head.appendChild(style);