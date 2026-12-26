const zlib = require('zlib');
const { allowedOrigins } = require('../config/cors');
const { ApiError } = require('../utils/helpers');
const logger = require('../utils/logger');

const PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strip MongoDB operator keys ($...) and dotted keys from user input
 * to prevent NoSQL operator injection and prototype pollution.
 */
function stripUnsafeKeys(obj, depth = 0) {
  if (depth > 12 || obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i += 1) {
      obj[i] = stripUnsafeKeys(obj[i], depth + 1);
    }
    return obj;
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.') || PROTOTYPE_KEYS.has(key)) {
      delete obj[key];
      continue;
    }
    obj[key] = stripUnsafeKeys(obj[key], depth + 1);
  }
  return obj;
}

function sanitizeNoSqlInjection(req, _res, next) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    stripUnsafeKeys(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    stripUnsafeKeys(req.query);
  }
  if (req.params && typeof req.params === 'object') {
    stripUnsafeKeys(req.params);
  }
  next();
}

/**
 * Strict Origin / Referer CSRF protection for cookie-authenticated endpoints
 * (such as /auth/refresh and /auth/logout).
 */
function verifyCookieMutationOrigin(req, _res, next) {
  const originHeader = req.headers.origin;
  const refererHeader = req.headers.referer;
  let candidateOrigin = '';

  if (originHeader) {
    candidateOrigin = String(originHeader).trim().replace(/\/+$/, '');
  } else if (refererHeader) {
    try {
      const u = new URL(refererHeader);
      candidateOrigin = `${u.protocol}//${u.host}`;
    } catch {
      return next(new ApiError(403, 'Invalid request origin', 'CSRF_ORIGIN_REJECTED'));
    }
  }

  // Same-origin / browser requests carry Origin or Referer.
  if (candidateOrigin) {
    const isDevLocal = process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(candidateOrigin);
    if (!allowedOrigins.includes(candidateOrigin) && !isDevLocal) {
      logger.warn('security.csrf_origin_blocked', { candidateOrigin, path: req.originalUrl });
      return next(new ApiError(403, 'Request origin not allowed', 'CSRF_ORIGIN_REJECTED'));
    }
    return next();
  }

  // In production, browser cookie mutations must include a valid Origin/Referer
  // (or an explicit custom header when using a non-browser native client).
  if (process.env.NODE_ENV === 'production' && req.cookies?.refreshToken && !req.headers['x-requested-with']) {
    logger.warn('security.csrf_missing_origin', { path: req.originalUrl });
    return next(new ApiError(403, 'Origin verification failed for cookie mutation', 'CSRF_ORIGIN_REQUIRED'));
  }

  return next();
}

/**
 * Request timeout guard so slow DB/external calls never tie up worker connections indefinitely.
 */
function apiTimeoutMiddleware(timeoutMs = Number(process.env.API_TIMEOUT_MS || 25000)) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 25000;
  return (req, res, next) => {
    const timer = setTimeout(() => {
      if (!res.headersSent) {
        logger.error('http.timeout', { method: req.method, path: req.originalUrl, timeoutMs: ms });
        res.status(504).json({
          success: false,
          code: 'GATEWAY_TIMEOUT',
          message: 'Request timed out. Please try again.',
          traceId: req.traceId,
        });
      }
    }, ms);
    if (typeof timer.unref === 'function') timer.unref();
    res.on('finish', () => clearTimeout(timer));
    res.on('close', () => clearTimeout(timer));
    next();
  };
}

const COMPRESSIBLE_RE = /json|text|javascript|xml|svg|csv/i;

/**
 * Native Node.js Brotli (br) + gzip compression middleware for API responses >= 1KB.
 */
function brotliCompression(req, res, next) {
  const accept = String(req.headers['accept-encoding'] || '');
  const useBr = /\bbr\b/i.test(accept);
  const useGzip = !useBr && /\bgzip\b/i.test(accept);
  if (!useBr && !useGzip) return next();
  if (req.headers['x-no-compression']) return next();

  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);
  const chunks = [];
  let bypassed = false;

  function shouldBypass() {
    if (bypassed) return true;
    const ct = String(res.getHeader('content-type') || '');
    const ce = res.getHeader('content-encoding');
    if (ce) return true;
    if (ct && !COMPRESSIBLE_RE.test(ct)) return true;
    return false;
  }

  res.write = function (chunk, encoding, cb) {
    if (bypassed || shouldBypass()) {
      bypassed = true;
      return origWrite(chunk, encoding, cb);
    }
    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
    }
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  };

  res.end = function (chunk, encoding, cb) {
    if (typeof chunk === 'function') {
      cb = chunk;
      chunk = undefined;
      encoding = undefined;
    } else if (typeof encoding === 'function') {
      cb = encoding;
      encoding = undefined;
    }

    if (bypassed || shouldBypass()) {
      bypassed = true;
      return origEnd(chunk, encoding, cb);
    }

    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
    }

    const body = Buffer.concat(chunks);
    if (body.length < 1024) {
      return origEnd(body, cb);
    }

    const compress = useBr
      ? (buf, fn) => zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }, fn)
      : (buf, fn) => zlib.gzip(buf, fn);

    compress(body, (err, compressed) => {
      if (err || !compressed || compressed.length >= body.length) {
        return origEnd(body, cb);
      }
      res.removeHeader('content-length');
      res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      return origEnd(compressed, cb);
    });
    return true;
  };

  next();
}

module.exports = {
  sanitizeNoSqlInjection,
  verifyCookieMutationOrigin,
  apiTimeoutMiddleware,
  brotliCompression,
};
