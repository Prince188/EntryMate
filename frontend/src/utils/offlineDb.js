/**
 * IndexedDB offline cache + offline mutation sync queue for EntryMate Guard PWA
 * and flaky gate Wi-Fi resilience.
 */
const DB_NAME = 'entrymate_offline_v1';
const DB_VERSION = 1;
const CACHE_STORE = 'cache';
const QUEUE_STORE = 'sync_queue';

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.createObjectStore(QUEUE_STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function setOfflineCache(key, value) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put({ key, value, updatedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

export async function getOfflineCache(key, maxAgeMs = 24 * 3600 * 1000) {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(key);
      req.onsuccess = () => {
        const rec = req.result;
        if (!rec) return resolve(null);
        if (maxAgeMs && Date.now() - rec.updatedAt > maxAgeMs) return resolve(null);
        resolve(rec.value);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function enqueueOfflineAction({ method = 'POST', url, data = {}, idempotencyKey }) {
  const key = idempotencyKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  const db = await openDb();
  const item = {
    method,
    url,
    data,
    idempotencyKey: key,
    createdAt: Date.now(),
    attempts: 0,
    lastError: '',
  };
  await new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    tx.objectStore(QUEUE_STORE).add(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  notifyQueueChange();
  return item;
}

export async function listOfflineQueue() {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(QUEUE_STORE, 'readonly');
      const req = tx.objectStore(QUEUE_STORE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function removeOfflineQueueItem(id) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE, 'readwrite');
      tx.objectStore(QUEUE_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    notifyQueueChange();
  } catch {}
}

function notifyQueueChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('entrymate:offline-queue'));
  }
}

let flushing = false;
export async function flushOfflineQueue(apiClient) {
  if (flushing || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return { synced: 0, remaining: (await listOfflineQueue()).length };
  }
  flushing = true;
  let synced = 0;
  try {
    const items = await listOfflineQueue();
    for (const item of items) {
      try {
        await apiClient.request({
          method: item.method,
          url: item.url,
          data: item.data,
          headers: { 'Idempotency-Key': item.idempotencyKey },
        });
        await removeOfflineQueueItem(item.id);
        synced += 1;
      } catch (err) {
        // Drop deterministic 4xx business rejections after recording so queue doesn't wedge forever
        const status = err?.response?.status;
        if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
          await removeOfflineQueueItem(item.id);
        } else {
          // Network or 5xx error — stop flushing until connectivity recovers
          break;
        }
      }
    }
    const remaining = (await listOfflineQueue()).length;
    return { synced, remaining };
  } finally {
    flushing = false;
  }
}
