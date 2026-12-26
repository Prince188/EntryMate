const { ApiError } = require('../utils/helpers');
const logger = require('../utils/logger');
const { captureException } = require('../utils/errorReporter');

const FIELD_LABELS = {
  visitorPhone: 'Mobile number', phone: 'Mobile number', adminPhone: 'Admin mobile number',
  companyPhone: 'Phone', contactPhone: 'Phone',
  visitorName: 'Visitor name', fullName: 'Full name', adminName: 'Full name', name: 'Name',
  companyName: 'Company name', email: 'Email', companyEmail: 'Company email', adminEmail: 'Owner email',
  password: 'Password', visitDate: 'Visit date', visitEndDate: 'End date',
  expectedArrival: 'Expected arrival', expectedDeparture: 'Expected departure',
  gateId: 'Gate', locationId: 'Location', hostUserId: 'Host', hostEmail: 'Host email',
  postalCode: 'Postal code', gstin: 'GSTIN',
  otpExpiryMinutes: 'OTP validity', passValidityHours: 'Pass validity', dataRetentionDays: 'Data retention',
  accompanyingCount: 'Accompanying guests', role: 'Role', status: 'Status', planSlug: 'Plan',
  expiresInDays: 'Expiry days', maxSubmissions: 'Max submissions', months: 'Months',
};
function humanize(field) {
  return field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
}
function fieldLabel(path) {
  const key = (path || []).join('.');
  const last = (path && path.length ? path[path.length - 1] : '') || '';
  return FIELD_LABELS[key] || FIELD_LABELS[last] || (key ? humanize(key) : 'This field');
}
function formatZodIssues(issues) {
  return (issues || []).map((i) => {
    const msg = i.message || 'Invalid value';
    return i.path && i.path.length ? `${fieldLabel(i.path)}: ${msg}` : msg;
  }).join('; ');
}

function notFound(req, res) {
  res.status(404).json({ success: false, code: 'NOT_FOUND', message: `Route ${req.originalUrl} not found`, traceId: req.traceId });
}

// Centralised error handler — consistent API response format everywhere
function errorHandler(err, req, res, next) {
  const traceId = req.traceId;
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, code: err.code, message: err.message, traceId });
  }
  if (err.name === 'ZodError') {
    const issues = err.errors || err.issues || [];
    const message = formatZodIssues(issues) || 'Please check the highlighted fields and try again';
    const errors = issues.map((i) => ({ ...i, field: (i.path || []).join('.') }));
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message, errors, traceId });
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ success: false, code: 'DUPLICATE', message: `A record with this ${field} already exists`, traceId });
  }
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => e.message).filter(Boolean);
    return res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: details.length ? details.join('; ') : err.message, traceId });
  }
  logger.error('http.unhandled_error', {
    traceId,
    method: req.method,
    path: req.originalUrl,
    error: err,
  });
  captureException(err, {
    traceId,
    companyId: req.companyId,
    userId: req.user?._id,
    extra: { method: req.method, path: req.originalUrl },
  });
  return res.status(500).json({ success: false, code: 'SERVER_ERROR', message: 'Internal server error', traceId });
}

module.exports = { notFound, errorHandler, formatZodIssues };
