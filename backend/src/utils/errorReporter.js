const logger = require('./logger');

let sentryClient = null;
let initialized = false;

function initErrorReporter() {
  if (initialized) return sentryClient;
  initialized = true;
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return null;
  try {
    const Sentry = require('@sentry/node');
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.1),
    });
    sentryClient = Sentry;
    logger.info('observability.sentry_initialized');
  } catch (e) {
    logger.warn('observability.sentry_unavailable', { error: e.message });
  }
  return sentryClient;
}

function captureException(err, context = {}) {
  if (!sentryClient) return;
  try {
    sentryClient.withScope((scope) => {
      if (context.traceId) scope.setTag('traceId', context.traceId);
      if (context.companyId) scope.setTag('companyId', String(context.companyId));
      if (context.userId) scope.setUser({ id: String(context.userId) });
      if (context.extra) scope.setExtras(context.extra);
      sentryClient.captureException(err);
    });
  } catch {}
}

module.exports = { initErrorReporter, captureException };
