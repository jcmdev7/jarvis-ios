// Model Loader - Chargement modèles TF.js avec cache IndexedDB
export class ModelLoader {
  constructor() {
    this.cacheName = 'jarvis-models';
    this.db = null;
    this.initDB();
  }

  async initDB() {
    return new Promise((resolve) => {
      const request = indexedDB.open(this.cacheName, 1);
      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('models')) {
          db.createObjectStore('models');
        }
      };
      request.onsuccess = (e) => {
        this.db = e.target.result;
        resolve();
      };
      request.onerror = () => resolve(); // Fallback sans cache
    });
  }

  async load(modelName, url) {
    // 1. Essayer IndexedDB
    const cached = await this.getFromCache(modelName);
    if (cached) {
      console.log(`[ModelLoader] ${modelName} loaded from IndexedDB`);
      return cached;
    }

    // 2. Charger depuis réseau
    console.log(`[ModelLoader] ${modelName} loading from network...`);
    const model = await tf.loadGraphModel(url);

    // 3. Mettre en cache
    await this.saveToCache(modelName, model);

    return model;
  }

  async getFromCache(modelName) {
    if (!this.db) return null;
    return new Promise((resolve) => {
      const tx = this.db.transaction('models', 'readonly');
      const store = tx.objectStore('models');
      const request = store.get(modelName);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });
  }

  async saveToCache(modelName, model) {
    if (!this.db) return;
    // TF.js models ont une méthode save pour IndexedDB
    try {
      await model.save(`indexeddb://${this.cacheName}/${modelName}`);
    } catch (e) {
      console.warn('[ModelLoader] Cache save failed:', e);
    }
  }

  async clearCache() {
    if (!this.db) return;
    return new Promise((resolve) => {
      const tx = this.db.transaction('models', 'readwrite');
      const store = tx.objectStore('models');
      const request = store.clear();
      request.onsuccess = resolve;
      request.onerror = resolve;
    });
  }

  // Pour convertir modèle ONNX -> TF.js (à faire côté build)
  // Voir script convert_onnx_to_tfjs.py ci-dessous
}