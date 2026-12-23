const { Notification } = require('../models/AuditNotification');

async function deliverNotification(record, { attachments = null, isRetry = false } = {}) {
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
      const { error } = await resend.emails.send(payload);
      if (error) throw new Error(error.message || 'Resend error');
      record.deliveryStatus = 'sent';
      record.error = '';
      record.sentAt = new Date();
    } else {
      record.deliveryStatus = 'logged';
      record.error = '';
      record.sentAt = new Date();
      console.log(`\n[EntryMate email → ${record.recipient}] ${record.subject}\n${record.body}\n`);
      if (attachments?.length) {
        console.log(`[EntryMate email attachments: ${attachments.map((a) => a.filename || 'attachment').join(', ')}]`);
      }
    }
  } catch (e) {
    record.deliveryStatus = 'failed';
    record.error = e.message;
    record.retryCount = (record.retryCount || 0) + 1;
    console.error(`[EntryMate email failed → ${record.recipient}]`, e.message);
  }
  if (isRetry) record.lastRetryAt = new Date();
  await record.save();
  return record;
}

/**
 * Email via Resend when RESEND_API_KEY is set; otherwise the notification is
 * recorded (deliveryStatus: 'logged') and printed to the console so local dev
 * works end-to-end without an email account. Failures are logged + retryable
 * (see retryCount) and never break the originating request.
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
  return deliverNotification(record, { attachments });
}

async function retryNotification(id, companyId) {
  const record = await Notification.findOne({ _id: id, companyId });
  if (!record) return null;
  // Large attachment payloads are not stored in Mongo; retry uses stored html/body.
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

module.exports = { sendEmail, deliverNotification, retryNotification, retryFailedEmails };
