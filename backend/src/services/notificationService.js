const { Notification } = require('../models/AuditNotification');

/**
 * Email via Resend when RESEND_API_KEY is set; otherwise the notification is
 * recorded (deliveryStatus: 'logged') and printed to the console so local dev
 * works end-to-end without an email account. Failures are logged + retryable
 * (see retryCount) and never break the originating request.
 */
async function sendEmail({ companyId = null, recipient, subject, body, html = '', attachments = null, type = 'email', referenceId = '' }) {
  const record = await Notification.create({
    companyId, recipient, channel: 'email', notificationType: type, subject, body, referenceId,
    deliveryStatus: 'pending',
  });
  try {
    if (process.env.RESEND_API_KEY) {
      const { Resend } = require('resend');
      const resend = new Resend(process.env.RESEND_API_KEY);
      const payload = {
        from: process.env.RESEND_FROM || 'EntryMate <onboarding@resend.dev>',
        to: recipient, subject, text: body,
      };
      if (html) payload.html = html;
      if (Array.isArray(attachments) && attachments.length) payload.attachments = attachments;
      const { error } = await resend.emails.send(payload);
      if (error) throw new Error(error.message || 'Resend error');
      record.deliveryStatus = 'sent';
    } else {
      record.deliveryStatus = 'logged';
      console.log(`\n[EntryMate email → ${recipient}] ${subject}\n${body}\n`);
      if (attachments?.length) {
        console.log(`[EntryMate email attachments: ${attachments.map((a) => a.filename || 'attachment').join(', ')}]`);
      }
    }
    record.sentAt = new Date();
  } catch (e) {
    record.deliveryStatus = 'failed';
    record.error = e.message;
    record.retryCount += 1;
    console.error(`[EntryMate email failed → ${recipient}]`, e.message);
  }
  await record.save();
  return record;
}

module.exports = { sendEmail };
