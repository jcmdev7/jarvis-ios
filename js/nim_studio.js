// Studio NVIDIA NIM pour Jarvis Web (Mac & future tablette) :
// 1) "Regarde ca" : capture Webcam ou photo -> POST /api/vision/analyze
// 2) "FLUX.1" : generation d'image HD -> POST /api/image/generate
(function () {
  function getToken() {
    try {
      const s = JSON.parse(localStorage.getItem('jarvis-settings') || '{}');
      const cand = s.token || s.apiToken || localStorage.getItem('jarvis_token') || localStorage.getItem('jarvis-api-token') || '';
      if (cand) return cand;
    } catch {}
    const entered = window.prompt('Token API Jarvis (enregistre une seule fois dans ce navigateur) :', '');
    if (entered && entered.trim()) {
      localStorage.setItem('jarvis-api-token', entered.trim());
      return entered.trim();
    }
    return '';
  }

  const style = document.createElement('style');
  style.textContent = `
    #nim-fab { position: fixed; right: 18px; bottom: 18px; z-index: 9999; display: flex; gap: 10px; }
    .nim-btn {
      background: rgba(15, 23, 42, 0.85); color: #e2e8f0; border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 999px; padding: 10px 16px; font: 600 13px/1 system-ui, -apple-system, sans-serif;
      cursor: pointer; backdrop-filter: blur(12px); box-shadow: 0 6px 20px rgba(0,0,0,0.4);
      transition: transform .15s, border-color .15s;
    }
    .nim-btn:hover { transform: translateY(-1px); border-color: #38bdf8; }
    #nim-modal {
      position: fixed; inset: 0; z-index: 10000; display: none; align-items: center; justify-content: center;
      background: rgba(2, 6, 23, 0.78); backdrop-filter: blur(8px); padding: 16px;
    }
    #nim-modal.open { display: flex; }
    .nim-card {
      width: min(620px, 96vw); max-height: 90vh; overflow-y: auto;
      background: rgba(15, 23, 42, 0.96); color: #f8fafc; border: 1px solid rgba(56, 189, 248, 0.35);
      border-radius: 18px; padding: 18px; font-family: system-ui, -apple-system, sans-serif;
      box-shadow: 0 20px 50px rgba(0,0,0,0.6);
    }
    .nim-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
    .nim-head h3 { margin: 0; font-size: 16px; color: #38bdf8; }
    .nim-close { background: none; border: none; color: #94a3b8; font-size: 22px; cursor: pointer; }
    .nim-input {
      width: 100%; box-sizing: border-box; background: rgba(30, 41, 59, 0.9); color: #fff;
      border: 1px solid rgba(148, 163, 184, 0.3); border-radius: 10px; padding: 10px 12px;
      font-size: 14px; margin: 8px 0 10px;
    }
    .nim-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
    .nim-primary {
      background: linear-gradient(135deg, #0284c7, #2563eb); color: #fff; border: none;
      border-radius: 10px; padding: 10px 16px; font-weight: 600; cursor: pointer;
    }
    .nim-primary:disabled { opacity: 0.5; cursor: wait; }
    .nim-preview { width: 100%; border-radius: 12px; background: #020617; max-height: 320px; object-fit: contain; display: none; margin-bottom: 10px; }
    .nim-out {
      background: rgba(2, 6, 23, 0.7); border: 1px solid rgba(148,163,184,0.2); border-radius: 10px;
      padding: 12px; font-size: 14px; line-height: 1.5; white-space: pre-wrap; color: #e2e8f0; display: none;
    }
  `;
  document.head.appendChild(style);

  const fab = document.createElement('div');
  fab.id = 'nim-fab';
  fab.innerHTML = `
    <button class="nim-btn" id="nim-open-vision">📷 Regarde ça</button>
    <button class="nim-btn" id="nim-open-flux">🎨 FLUX.1</button>
  `;
  document.body.appendChild(fab);

  const modal = document.createElement('div');
  modal.id = 'nim-modal';
  modal.innerHTML = `
    <div class="nim-card">
      <div class="nim-head">
        <h3 id="nim-title">Studio NVIDIA NIM</h3>
        <button class="nim-close" id="nim-close">&times;</button>
      </div>
      <div id="nim-body"></div>
    </div>
  `;
  document.body.appendChild(modal);

  let activeStream = null;
  function stopCam() {
    if (activeStream) {
      activeStream.getTracks().forEach(t => t.stop());
      activeStream = null;
    }
  }
  function closeModal() {
    stopCam();
    modal.classList.remove('open');
  }
  document.getElementById('nim-close').onclick = closeModal;
  modal.onclick = (e) => { if (e.target === modal) closeModal(); };

  // --- Mode 1 : Webcam / Photo -> Vision NVIDIA NIM ---
  document.getElementById('nim-open-vision').onclick = async () => {
    stopCam();
    document.getElementById('nim-title').textContent = '📷 Regarde ça — Vision NVIDIA NIM';
    const body = document.getElementById('nim-body');
    body.innerHTML = `
      <video id="nim-video" class="nim-preview" autoplay playsinline muted></video>
      <img id="nim-img" class="nim-preview" />
      <input id="nim-vprompt" class="nim-input" value="Décris précisément ce que tu vois sur cette image en français." placeholder="Ta question sur l'image..." />
      <div class="nim-row">
        <button class="nim-primary" id="nim-snap">Capturer & Analyser</button>
        <label class="nim-btn" style="padding:9px 14px;">📁 Choisir une image<input type="file" id="nim-file" accept="image/*" style="display:none;"></label>
      </div>
      <div id="nim-vout" class="nim-out"></div>
    `;
    modal.classList.add('open');

    const video = document.getElementById('nim-video');
    const imgEl = document.getElementById('nim-img');
    const outEl = document.getElementById('nim-vout');
    const snapBtn = document.getElementById('nim-snap');
    let uploadedB64 = '';

    try {
      activeStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = activeStream;
      video.style.display = 'block';
    } catch {
      outEl.style.display = 'block';
      outEl.textContent = 'Webcam indisponible : utilise "Choisir une image".';
    }

    document.getElementById('nim-file').onchange = (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        uploadedB64 = String(reader.result || '');
        stopCam();
        video.style.display = 'none';
        imgEl.src = uploadedB64;
        imgEl.style.display = 'block';
      };
      reader.readAsDataURL(f);
    };

    snapBtn.onclick = async () => {
      const token = getToken();
      if (!token) return;
      let b64 = uploadedB64;
      if (!b64 && video.videoWidth > 0) {
        const c = document.createElement('canvas');
        const scale = Math.min(1, 960 / video.videoWidth);
        c.width = Math.round(video.videoWidth * scale);
        c.height = Math.round(video.videoHeight * scale);
        c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
        b64 = c.toDataURL('image/jpeg', 0.82);
        imgEl.src = b64;
        imgEl.style.display = 'block';
      }
      if (!b64) {
        outEl.style.display = 'block';
        outEl.textContent = 'Aucune image à analyser.';
        return;
      }
      snapBtn.disabled = true;
      outEl.style.display = 'block';
      outEl.textContent = 'Analyse Vision NVIDIA en cours...';
      try {
        const r = await fetch('/api/vision/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({ image_base64: b64, prompt: document.getElementById('nim-vprompt').value }),
        });
        const d = await r.json();
        outEl.textContent = r.ok ? (d.analysis || JSON.stringify(d)) : ('Erreur : ' + (d.detail || r.status));
      } catch (err) {
        outEl.textContent = 'Erreur réseau : ' + err;
      } finally {
        snapBtn.disabled = false;
      }
    };
  };

  // --- Mode 2 : Générateur d'images FLUX.1 ---
  document.getElementById('nim-open-flux').onclick = () => {
    stopCam();
    document.getElementById('nim-title').textContent = '🎨 Générateur HD — FLUX.1 (NVIDIA NIM)';
    const body = document.getElementById('nim-body');
    body.innerHTML = `
      <input id="nim-fprompt" class="nim-input" placeholder="Ex: Futuristic Alpine chalet at night, neon reflections, ultra detailed" />
      <div class="nim-row">
        <button class="nim-primary" id="nim-gen">Générer l'image</button>
      </div>
      <img id="nim-fimg" class="nim-preview" />
      <div id="nim-fout" class="nim-out"></div>
    `;
    modal.classList.add('open');

    const genBtn = document.getElementById('nim-gen');
    const fimg = document.getElementById('nim-fimg');
    const fout = document.getElementById('nim-fout');

    genBtn.onclick = async () => {
      const token = getToken();
      const prompt = document.getElementById('nim-fprompt').value.trim();
      if (!token || !prompt) return;
      genBtn.disabled = true;
      fout.style.display = 'block';
      fout.textContent = 'Génération FLUX.1 en cours (~5s)...';
      fimg.style.display = 'none';
      try {
        const r = await fetch('/api/image/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
          body: JSON.stringify({ prompt }),
        });
        const d = await r.json();
        if (r.ok && d.image_base64) {
          fimg.src = d.image_base64;
          fimg.style.display = 'block';
          fout.textContent = `Image prête (${Math.round((d.jpeg_bytes || 0) / 1024)} Ko, 800×480).`;
        } else {
          fout.textContent = 'Erreur : ' + (d.detail || r.status);
        }
      } catch (err) {
        fout.textContent = 'Erreur réseau : ' + err;
      } finally {
        genBtn.disabled = false;
      }
    };
  };

  // --- Mode 3 : Actions telephone iPhone / Web (Appel, SMS, WhatsApp par NOM) ---
  window.addEventListener('jarvis-ws-event', (ev) => {
    const msg = ev.detail || {};
    if (msg.type !== 'phone_action') return;
    const action = msg.action || '';
    const contactName = msg.name || msg.phone || 'Contact';
    const phone = msg.phone || '';
    const text = msg.text || '';
    const waDigits = msg.wa_digits || phone.replace(/\D/g, '');

    let href = '';
    let label = '';
    if (action === 'call' && phone) {
      href = 'tel:' + phone;
      label = `📞 Appeler ${contactName}`;
    } else if (action === 'sms' && phone) {
      href = 'sms:' + phone + (text ? '&body=' + encodeURIComponent(text) : '');
      label = `💬 Envoyer SMS à ${contactName}`;
    } else if (action === 'whatsapp' && waDigits) {
      href = 'https://wa.me/' + waDigits + (text ? '?text=' + encodeURIComponent(text) : '');
      label = `🟢 Ouvrir WhatsApp (${contactName})`;
    }
    if (!href) return;

    // Affiche une banniere cliquable (au cas ou iOS bloque la redirection auto sans tap) + tente l'ouverture directe
    let banner = document.getElementById('nim-phone-banner');
    if (banner) banner.remove();
    banner = document.createElement('div');
    banner.id = 'nim-phone-banner';
    banner.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:10001;background:rgba(15,23,42,0.96);border:1px solid #38bdf8;border-radius:16px;padding:12px 18px;display:flex;gap:12px;align-items:center;box-shadow:0 12px 35px rgba(0,0,0,0.6);font-family:system-ui,-apple-system,sans-serif;color:#f8fafc;';
    banner.innerHTML = `<a href="${href}" style="color:#38bdf8;font-weight:700;text-decoration:none;font-size:15px;">${label}</a><button style="background:none;border:none;color:#94a3b8;font-size:18px;cursor:pointer;">&times;</button>`;
    banner.querySelector('button').onclick = () => banner.remove();
    document.body.appendChild(banner);
    setTimeout(() => { if (banner.parentNode) banner.remove(); }, 25000);

    try { window.location.href = href; } catch {}
  });
})();
