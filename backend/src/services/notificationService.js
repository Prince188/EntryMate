const { Notification } = require('../models/AuditNotification');
const { CircuitBreaker } = require('../utils/circuitBreaker');
const { registerCircuitBreaker } = require('./metricsService');
const { triggerAlert } = require('./alertService');
const { registerHandler, enqueue } = require('./queueService');
const logger = require('../utils/logger');

const resendBreaker = new CircuitBreaker('resend_email', {
  failureThreshold: 5,
  resetTimeoutMs: 60000,
  callTimeoutMs: Number(process.env.EMAIL_TIMEOUT_MS || 10000),
  onStateChange: ({ breaker, to, reason }) => {
    if (to === 'OPEN') {
      triggerAlert({
        type: 'circuit_open',
        severity: 'warning',
        title: `Circuit breaker opened: ${breaker}`,
        message: `Email provider calls are failing (${reason})`,
        details: { breaker, reason },
        dedupeKey: `circuit:${breaker}`,
      }).catch(() => {});
    }
  },
});
registerCircuitBreaker(resendBreaker);

async function deliverNotification(record, { attachments = null, isRetry = false, throwOnFailure = false } = {}) {
  try {
    if (process.env.RESEND_API_KEY) {
      const { Resend } = require('resend');
      const resend = new Resend(process.env.RESEND_API_KEY);
      const payload = {
        from: process.env.RESEND_FROM || 'EntryMate <onboarding@resend.dev>',
        to: record.recipient,
        subject: record.subject,
        text: record.body || '',
      };
      if (record.html) payload.html = record.html;
      if (Array.isArray(attachments) && attachments.length) payload.attachments = attachments;
      const { error } = await resendBreaker.exec(() => resend.emails.send(payload));
      if (error) throw new Error(error.message || 'Resend error');
      record.deliveryStatus = 'sent';
      record.error = '';
      record.sentAt = new Date();
    } else {
      record.deliveryStatus = 'logged';
      record.error = '';
      record.sentAt = new Date();
      if (process.env.NODE_ENV !== 'test') {
        logger.info('email.logged', { recipient: record.recipient, subject: record.subject, type: record.notificationType });
      }
    }
  } catch (e) {
    record.deliveryStatus = 'failed';
    record.error = e.message;
    record.retryCount = (record.retryCount || 0) + 1;
    logger.error('email.delivery_failed', { recipient: record.recipient, error: e.message, retryCount: record.retryCount });
    if (isRetry) record.lastRetryAt = new Date();
    await record.save();
    if (throwOnFailure) throw e;
    return record;
  }
  if (isRetry) record.lastRetryAt = new Date();
  await record.save();
  return record;
}

registerHandler('email.deliver', async ({ notificationId, attachments = null }) => {
  const record = await Notification.findById(notificationId);
  if (!record) return null;
  // Deserialize base64 attachments if queued over Redis/JSON
  const hydrated = Array.isArray(attachments)
    ? attachments.map((a) => ({
        filename: a.filename,
        content: a.contentBase64 ? Buffer.from(a.contentBase64, 'base64') : a.content,
      }))
    : null;
  return deliverNotification(record, { attachments: hydrated, throwOnFailure: true });
});

/**
 * Persist notification record immediately and offload delivery onto the background
 * queue so HTTP requests do not block on SMTP/Resend latency. Exhausted retries
 * automatically land in DeadLetterJob.
 */
async function sendEmail({ companyId = null, recipient, subject, body, html = '', attachments = null, type = 'email', referenceId = '' }) {
  const record = await Notification.create({
    companyId,
    recipient,
    channel: 'email',
    notificationType: type,
    subject,
    body,
    html: html || '',
    referenceId,
    deliveryStatus: 'pending',
  });

  const serializableAttachments = Array.isArray(attachments) && attachments.length
    ? attachments.map((a) => ({
        filename: a.filename,
        contentBase64: Buffer.isBuffer(a.content) ? a.content.toString('base64') : undefined,
        content: Buffer.isBuffer(a.content) ? undefined : a.content,
      }))
    : null;

  await enqueue('email.deliver', {
    notificationId: String(record._id),
    attachments: serializableAttachments,
  });

  return record;
}

async function retryNotification(id, companyId) {
  const record = await Notification.findOne({ _id: id, companyId });
  if (!record) return null;
  return deliverNotification(record, { isRetry: true });
}

async function retryFailedEmails({ limit = 20, maxRetries = 3 } = {}) {
  const failed = await Notification.find({
    channel: 'email',
    deliveryStatus: 'failed',
    retryCount: { $lt: maxRetries },
  }).sort({ updatedAt: 1 }).limit(limit);
  const results = [];
  for (const record of failed) {
    results.push(await deliverNotification(record, { isRetry: true }));
  }
  return results;
}

module.exports = { sendEmail, deliverNotification, retryNotification, retryFailedEmails, resendBreaker };
