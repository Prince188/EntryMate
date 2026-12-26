const logger = require('../utils/logger');

const LAST_ALERT_AT = new Map();
const COOLDOWN_MS = Number(process.env.ALERT_COOLDOWN_MS || 5 * 60 * 1000);
const RECENT_ALERTS = [];
const MAX_RECENT = 50;

/**
 * Send automated operational alerts (p95 latency spike, circuit breaker open, DLQ spike).
 * Delivers to ALERT_WEBHOOK_URL (Slack/Discord/PagerDuty compatible JSON) if configured,
 * logs structured critical events, and notifies connected super_admin clients via Socket.IO.
 */
async function triggerAlert({ type, severity = 'warning', title, message, details = {}, dedupeKey = type }) {
  const now = Date.now();
  const prev = LAST_ALERT_AT.get(dedupeKey) || 0;
  if (now - prev < COOLDOWN_MS) return false;
  LAST_ALERT_AT.set(dedupeKey, now);

  const alertPayload = {
    id: `${type}:${now}`,
    type,
    severity,
    title,
    message,
    details,
    triggeredAt: new Date(now).toISOString(),
  };

  RECENT_ALERTS.unshift(alertPayload);
  if (RECENT_ALERTS.length > MAX_RECENT) RECENT_ALERTS.length = MAX_RECENT;

  logger.error('ops.alert', alertPayload);

  try {
    const { emitSuperAdmin } = require('./realtimeService');
    emitSuperAdmin('admin:ops_alert', alertPayload);
  } catch {}

  const webhookUrl = process.env.ALERT_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: `[EntryMate ${severity.toUpperCase()}] ${title}: ${message}`,
          ...alertPayload,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch (e) {
      logger.warn('ops.alert_webhook_failed', { error: e.message });
    }
  }
  return true;
}

function getRecentAlerts() {
  return [...RECENT_ALERTS];
}

module.exports = { triggerAlert, getRecentAlerts };
