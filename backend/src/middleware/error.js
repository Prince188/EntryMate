const { ApiError } = require('../utils/helpers');

function notFound(req, res) {
  res.status(404).json({ success: false, code: 'NOT_FOUND', message: `Route ${req.originalUrl} not found` });
}

// Centralised error handler — consistent API response format everywhere
function errorHandler(err, req, res, next) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, code: err.code, message: err.message });
  }
  if (err.name === 'ZodError') {
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'Validation failed', errors: err.errors || err.issues });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ success: false, code: 'DUPLICATE', message: `A record with this ${field} already exists` });
  }
  if (err.name === 'ValidationError') {
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: err.message });
  }
  console.error(err);
  return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Internal server error' });
}

module.exports = { notFound, errorHandler };
