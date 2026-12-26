const logger = require('../utils/logger');

let redisClient = null;
let redisConnecting = false;

// In-memory LRU/TTL fallback when REDIS_URL is not configured (dev / single-node / test)
const memStore = new Map();
const MAX_MEM_ENTRIES = 2000;
const stats = { hits: 0, misses: 0, sets: 0, backend: 'memory' };

function getRedisClient() {
  if (redisClient || redisConnecting || !process.env.REDIS_URL) return redisClient;
  redisConnecting = true;
  try {
    const Redis = require('ioredis');
    const client = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 5000,
    });
    client.on('ready', () => {
      stats.backend = 'redis';
      logger.info('cache.redis_ready');
    });
    client.on('error', (err) => {
      logger.warn('cache.redis_error', { error: err.message });
    });
    client.connect().catch((err) => {
      logger.warn('cache.redis_connect_failed_using_memory', { error: err.message });
    });
    redisClient = client;
  } catch (e) {
    logger.warn('cache.ioredis_unavailable', { error: e.message });
  } finally {
    redisConnecting = false;
  }
  return redisClient;
}

function memGet(key) {
  const entry = memStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    memStore.delete(key);
    return null;
  }
  // Refresh LRU order
  memStore.delete(key);
  memStore.set(key, entry);
  return entry.value;
}

function memSet(key, value, ttlSeconds) {
  if (memStore.size >= MAX_MEM_ENTRIES) {
    const oldestKey = memStore.keys().next().value;
    memStore.delete(oldestKey);
  }
  memStore.set(key, {
    value,
    expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : 0,
  });
}

async function getJson(key) {
  const client = getRedisClient();
  if (client && client.status === 'ready') {
    try {
      const raw = await client.get(key);
      if (raw !== null) {
        stats.hits += 1;
        return JSON.parse(raw);
      }
      stats.misses += 1;
      return null;
    } catch {
      // Fall through to memory cache on transient Redis error
    }
  }
  const hit = memGet(key);
  if (hit !== null) {
    stats.hits += 1;
    return hit;
  }
  stats.misses += 1;
  return null;
}

async function setJson(key, value, ttlSeconds = 60) {
  stats.sets += 1;
  memSet(key, value, ttlSeconds);
  const client = getRedisClient();
  if (client && client.status === 'ready') {
    try {
      const payload = JSON.stringify(value);
      if (ttlSeconds > 0) await client.set(key, payload, 'EX', ttlSeconds);
      else await client.set(key, payload);
    } catch {}
  }
}

async function del(...keys) {
  const flat = keys.flat().filter(Boolean);
  if (!flat.length) return;
  for (const k of flat) memStore.delete(k);
  const client = getRedisClient();
  if (client && client.status === 'ready') {
    try { await client.del(...flat); } catch {}
  }
}

async function delPrefix(prefix) {
  for (const key of memStore.keys()) {
    if (key.startsWith(prefix)) memStore.delete(key);
  }
  const client = getRedisClient();
  if (client && client.status === 'ready') {
    try {
      let cursor = '0';
      do {
        const [next, found] = await client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 100);
        cursor = next;
        if (found.length) await client.del(...found);
      } while (cursor !== '0');
    } catch {}
  }
}

async function wrap(key, ttlSeconds, loader) {
  const cached = await getJson(key);
  if (cached !== null) return cached;
  const fresh = await loader();
  if (fresh !== undefined && fresh !== null) {
    await setJson(key, fresh, ttlSeconds);
  }
  return fresh;
}

/**
 * Increment a counter with TTL (used by stateless OTP lockout / rate checks).
 */
async function incrWithWindow(key, windowSeconds) {
  const client = getRedisClient();
  if (client && client.status === 'ready') {
    try {
      const count = await client.incr(key);
      if (count === 1) await client.expire(key, windowSeconds);
      return count;
    } catch {}
  }
  const existing = memGet(key);
  const nextCount = (typeof existing === 'number' ? existing : 0) + 1;
  memSet(key, nextCount, windowSeconds);
  return nextCount;
}

function cacheStats() {
  const total = stats.hits + stats.misses;
  return {
    ...stats,
    entries: memStore.size,
    hitRate: total ? Math.round((stats.hits / total) * 10000) / 100 : 0,
  };
}

async function closeCache() {
  memStore.clear();
  if (redisClient) {
    try { await redisClient.quit(); } catch {}
    redisClient = null;
  }
}

module.exports = {
  getRedisClient,
  getJson,
  setJson,
  del,
  delPrefix,
  wrap,
  incrWithWindow,
  cacheStats,
  closeCache,
};
