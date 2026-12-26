const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function corsOriginCheck(origin, cb) {
  if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
    return cb(null, true);
  }
  return cb(new Error('Not allowed by CORS'));
}

/**
 * Strict Socket.IO CORS origin allowlist:
 * In production, every WebSocket/polling handshake must present an Origin header
 * present in FRONTEND_URL allowlist (no wildcard / missing-origin bypass).
 */
function socketCorsOriginCheck(origin, cb) {
  if (process.env.NODE_ENV !== 'production') {
    if (!origin || allowedOrigins.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      return cb(null, true);
    }
    return cb(new Error('Socket.IO origin not allowed'));
  }
  if (origin && allowedOrigins.includes(origin)) {
    return cb(null, true);
  }
  return cb(new Error('Socket.IO origin not allowed by CORS allowlist'));
}

module.exports = { allowedOrigins, corsOriginCheck, socketCorsOriginCheck };
