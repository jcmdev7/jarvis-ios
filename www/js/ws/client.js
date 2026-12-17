// WebSocket Client - Connexion binaire vers serveur Jarvis
export class WSClient {
  constructor(onMessage, onStateChange) {
    this.onMessage = onMessage;
    this.onStateChange = onStateChange;
    this.ws = null;
    this.url = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.reconnectDelay = 1000;
    this.maxReconnectDelay = 30000;
    this.heartbeatInterval = null;
    this.heartbeatTimeout = null;
    this.binaryType = 'arraybuffer';
    this.pendingBinary = false; // Pour éviter collision envoi/reception
  }

  async connect(url, userId) {
    this.url = url;
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(url);
        this.ws.binaryType = this.binaryType;

        this.ws.onopen = () => {
          console.log('[WS] Connected');
          this.reconnectAttempts = 0;
          this.startHeartbeat();
          this.onStateChange(true);
          resolve();
        };

        this.ws.onmessage = (event) => this.onMessageReceived(event);

        this.ws.onerror = (err) => {
          console.error('[WS] Error:', err);
          if (this.reconnectAttempts === 0) reject(err);
        };

        this.ws.onclose = (e) => {
          console.log('[WS] Closed:', e.code, e.reason);
          this.stopHeartbeat();
          this.onStateChange(false);
          this.scheduleReconnect();
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  onMessageReceived(event) {
    if (event.data instanceof ArrayBuffer) {
      // Message binaire (audio serveur -> client)
      // Format: [type:1 byte][length:4 bytes][payload...]
      this.handleBinaryMessage(event.data);
    } else if (typeof event.data === 'string') {
      // Message JSON
      try {
        const msg = JSON.parse(event.data);
        this.onMessage(msg);
        window.dispatchEvent(new CustomEvent('jarvis-ws-event', { detail: msg }));
      } catch (e) {
        console.warn('[WS] Invalid JSON:', event.data);
      }
    }
  }

  handleBinaryMessage(buffer) {
    const view = new DataView(buffer);
    if (buffer.byteLength < 5) return;

    const type = view.getUint8(0);
    const length = view.getUint32(1, true);
    const payload = buffer.slice(5, 5 + length);

    // Types binaires:
    // 0x01 = audio Opus
    // 0x02 = audio PCM16
    // 0x03 = wake word trigger
    switch (type) {
      case 0x01: // Opus audio
        this.onMessage({
          type: 'jarvis_audio',
          audio_b64: this.arrayBufferToBase64(payload),
          format: 'opus'
        });
        break;
      case 0x02: // PCM16 audio
        this.onMessage({
          type: 'jarvis_audio',
          audio_b64: this.arrayBufferToBase64(payload),
          format: 'pcm16'
        });
        break;
      case 0x03: // Wake word
        this.onMessage({ type: 'wake_word', confidence: view.getFloat32(5, true) });
        break;
      default:
        console.log('[WS] Unknown binary type:', type);
    }
  }

  send(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      console.warn('[WS] Not connected, queuing:', msg.type);
    }
  }

  sendBinary(arrayBuffer) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      // Format: [0x00 = client audio][length:4][payload]
      const header = new ArrayBuffer(5);
      const view = new DataView(header);
      view.setUint8(0, 0x00); // type: client audio
      view.setUint32(1, arrayBuffer.byteLength, true);
      const combined = new Uint8Array(header.byteLength + arrayBuffer.byteLength);
      combined.set(new Uint8Array(header));
      combined.set(new Uint8Array(arrayBuffer), header.byteLength);
      this.ws.send(combined.buffer);
    }
  }

  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
        this.heartbeatTimeout = setTimeout(() => {
          console.warn('[WS] Heartbeat timeout, reconnecting');
          this.ws.close();
        }, 10000);
      }
    }, 25000);
  }

  stopHeartbeat() {
    clearInterval(this.heartbeatInterval);
    clearTimeout(this.heartbeatTimeout);
    this.heartbeatInterval = null;
    this.heartbeatTimeout = null;
  }

  scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('[WS] Max reconnect attempts reached');
      return;
    }
    const delay = Math.min(
      this.reconnectDelay * Math.pow(2, this.reconnectAttempts) + Math.random() * 1000,
      this.maxReconnectDelay
    );
    this.reconnectAttempts++;
    console.log(`[WS] Reconnecting in ${Math.round(delay)}ms (attempt ${this.reconnectAttempts})`);
    setTimeout(() => this.connect(this.url), delay);
  }

  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, chunk);
    }
    return btoa(binary);
  }

  disconnect() {
    this.stopHeartbeat();
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
  }
}