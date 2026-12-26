const { AsyncLocalStorage } = require('async_hooks');

const requestStore = new AsyncLocalStorage();

const REDACT_KEYS = new Set([
  'password', 'passwordhash', 'token', 'refreshtoken', 'refreshtokenhash',
  'accesstoken', 'otp', 'otphash', 'qrtoken', 'qrtokenhash', 'authorization',
  'cookie', 'set-cookie', 'secret', 'cashfree_secret_key', 'resend_api_key',
  'jwt_access_secret', 'jwt_refresh_secret', 'otp_pepper',
]);

function redact(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return { name: value.name, message: value.message, code: value.code, stack: value.stack };
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => redact(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACT_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redact(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

function getTraceContext() {
  return requestStore.getStore() || {};
}

function formatEntry(level, msg, meta = {}) {
  const ctx = getTraceContext();
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: 'entrymate-api',
    ...(ctx.traceId ? { traceId: ctx.traceId } : {}),
    ...(ctx.method ? { method: ctx.method, path: ctx.path } : {}),
    msg,
    ...redact(meta),
  };
  return JSON.stringify(entry);
}

const isSilent = () => process.env.LOG_LEVEL === 'silent';

const logger = {
  requestStore,
  getTraceContext,
  info(msg, meta) {
    if (isSilent()) return;
    console.log(formatEntry('info', msg, meta));
  },
  warn(msg, meta) {
    if (isSilent()) return;
    console.warn(formatEntry('warn', msg, meta));
  },
  error(msg, meta) {
    if (isSilent()) return;
    console.error(formatEntry('error', msg, meta));
  },
  debug(msg, meta) {
    if (isSilent() || process.env.NODE_ENV === 'production') return;
    console.debug(formatEntry('debug', msg, meta));
  },
};

module.exports = logger;
