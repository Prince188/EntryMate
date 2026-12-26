const crypto = require('crypto');
const logger = require('../utils/logger');
const { recordLatency } = require('../services/metricsService');

/**
 * Assigns a traceId (preferring incoming x-request-id / x-correlation-id when safe),
 * sets X-Request-Id on the response, runs the request inside AsyncLocalStorage
 * for structured log correlation, and records per-route latency for p95 monitoring.
 */
function requestContext(req, res, next) {
  const incoming = String(req.headers['x-request-id'] || req.headers['x-correlation-id'] || '').trim();
  const traceId = /^[A-Za-z0-9._-]{8,64}$/.test(incoming) ? incoming : crypto.randomUUID();

  req.traceId = traceId;
  req.requestStartHr = process.hrtime.bigint();
  res.setHeader('X-Request-Id', traceId);

  const ctx = {
    traceId,
    method: req.method,
    path: req.originalUrl || req.url,
  };

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - req.requestStartHr) / 1e6;
    const routeKey = `${req.method} ${(req.baseUrl || '') + (req.route?.path || req.path || '')}`;
    recordLatency(routeKey, durationMs, res.statusCode);
    if (process.env.NODE_ENV !== 'test') {
      logger.info('http.request', {
        traceId,
        method: req.method,
        path: req.originalUrl,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        ip: req.ip,
        userId: req.user?._id ? String(req.user._id) : undefined,
      });
    }
  });

  logger.requestStore.run(ctx, next);
}

module.exports = { requestContext };
