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

module.exports = { allowedOrigins, corsOriginCheck };
