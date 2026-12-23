const QRCode = require('qrcode');
const { GatePass } = require('../models/Visitor');
const { generateOtp, hashWithPepper, randomToken } = require('../utils/helpers');
const { sendEmail } = require('./notificationService');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildGatePassHtml({ visitor, invitation, company, location, gate, host, otp, otpMinutes, qrDataUrl, isMultiDay }) {
  const visitDate = new Date(invitation.visitDate).toDateString();
  const visitEndDate = invitation.visitEndDate ? new Date(invitation.visitEndDate).toDateString() : '';
  const visitLabel = isMultiDay && visitEndDate ? `${visitDate} – ${visitEndDate}` : visitDate;
  const arrival = invitation.expectedArrival || '';
  const rows = [
    ['Reference', invitation.referenceId],
    ['Company', company?.companyName || 'EntryMate company'],
    ['Location', location?.locationName || ''],
    ['Gate', gate?.gateName || ''],
    ['Person to meet', host?.fullName || ''],
    ['Visit date', `${visitLabel}${arrival ? ` (${arrival})` : ''}`],
  ];
  return `<!DOCTYPE html>
<html>
  <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,Helvetica,sans-serif;color:#182230;">
    <div style="max-width:560px;margin:24px auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#243b5a;color:#ffffff;padding:20px 24px;">
        <div style="font-size:18px;font-weight:700;">EntryMate Gate Pass</div>
        <div style="font-size:13px;opacity:0.85;margin-top:4px;">Your visit is approved</div>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 14px;font-size:15px;">Hello <strong>${escapeHtml(visitor?.fullName || 'Visitor')}</strong>,</p>
        <p style="margin:0 0 18px;font-size:14px;line-height:1.5;">Your visit to <strong>${escapeHtml(company?.companyName || 'EntryMate company')}</strong> is approved. Show the QR code below or provide the OTP at the security gate.</p>
        <div style="text-align:center;padding:16px;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">
          <img src="cid:gatepass-qr" alt="Gate pass QR code" width="200" height="200" style="display:block;margin:0 auto 10px;width:200px;height:200px;" />
          <div style="font-size:13px;color:#5a6b7e;">Scan at the gate</div>
          <div style="margin-top:14px;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#5a6b7e;">One-time OTP</div>
          <div style="font-size:30px;font-weight:700;letter-spacing:0.18em;color:#182230;margin-top:4px;">${escapeHtml(otp)}</div>
          <div style="font-size:12px;color:#5a6b7e;margin-top:6px;">Valid for ${Number(otpMinutes)} minutes</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-top:20px;font-size:14px;">
          ${rows.map(([label, value]) => `<tr><td style="padding:7px 0;color:#5a6b7e;width:40%;border-bottom:1px solid #eef2f6;">${escapeHtml(label)}</td><td style="padding:7px 0;font-weight:600;border-bottom:1px solid #eef2f6;">${escapeHtml(value)}</td></tr>`).join('')}
        </table>
        ${qrDataUrl ? `<p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#5a6b7e;">If the QR image does not display in your email client, you can also open this QR code: <a href="${qrDataUrl}" style="color:#243b5a;">view QR</a>.</p>` : ''}
        <p style="margin:18px 0 0;font-size:12px;color:#5a6b7e;line-height:1.5;">Please do not share your OTP or QR code with anyone. ${isMultiDay ? 'This pass is valid for the approved date range shown above.' : 'This pass can be used only once on the visit date.'}</p>
      </div>
      <div style="padding:14px 24px;background:#f8fafc;color:#5a6b7e;font-size:12px;">— EntryMate</div>
    </div>
  </body>
</html>`;
}

/**
 * Issues (or re-issues) the digital gate pass for an approved invitation.
 * Plain OTP / QR token are returned ONCE to the caller (for email + UI);
 * only their peppered SHA-256 hashes are stored.
 */
async function issueGatePass({ companyId, invitation, visitor, company, location, gate, host }) {
  const otp = generateOtp();
  const qrToken = randomToken(32);
  const validFrom = new Date(Date.now() - 60 * 60 * 1000); // tolerate clock skew
  const visitDayEnd = new Date(invitation.visitDate);
  visitDayEnd.setHours(23, 59, 59, 999);
  const visitRangeEnd = new Date(invitation.visitEndDate || invitation.visitDate);
  visitRangeEnd.setHours(23, 59, 59, 999);
  const validityHours = company?.settings?.passValidityHours || parseInt(process.env.PASS_VALIDITY_HOURS || '12', 10);
  const isMultiDay = Boolean(invitation.isMultiDay || (invitation.visitEndDate && visitRangeEnd.getTime() > visitDayEnd.getTime()));
  const validUntil = isMultiDay
    ? visitRangeEnd
    : new Date(Math.min(new Date(Date.now() + validityHours * 3600 * 1000).getTime(), visitDayEnd.getTime() + 24 * 3600 * 1000));
  const otpMinutes = company?.settings?.otpExpiryMinutes || parseInt(process.env.OTP_EXPIRY_MINUTES || '30', 10);
  const otpExpiresAt = isMultiDay ? validUntil : new Date(Date.now() + otpMinutes * 60 * 1000);

  const pass = await GatePass.findOneAndUpdate(
    { visitorInvitationId: invitation._id },
    {
      companyId,
      branchId: invitation.branchId || invitation.locationId || location?._id || null,
      visitorInvitationId: invitation._id,
      otpHash: hashWithPepper(otp), qrTokenHash: hashWithPepper(qrToken),
      validFrom, validUntil, otpExpiresAt,
      status: 'active', usedAt: null, usedVia: null, failedAttempts: 0,
    },
    { upsert: true, new: true }
  );

  const visitLabel = isMultiDay
    ? `${new Date(invitation.visitDate).toDateString()} – ${visitRangeEnd.toDateString()}`
    : `${new Date(invitation.visitDate).toDateString()} (${invitation.expectedArrival || ''})`;
  const otpLabel = isMultiDay
    ? `Your one-time OTP: ${otp}  (valid for the full approved date range — show it to the security guard at the gate)`
    : `Your one-time OTP: ${otp}  (valid ${otpMinutes} minutes — show it to the security guard at the gate)`;

  const body = [
    `Hello ${visitor.fullName},`,
    ``,
    `Your visit to ${company?.companyName || 'EntryMate company'} is APPROVED.`,
    `Reference: ${invitation.referenceId}`,
    `Location: ${location?.locationName || ''} | Gate: ${gate?.gateName || ''}`,
    `Person to meet: ${host?.fullName || ''}`,
    `Visit date: ${visitLabel}`,
    ``,
    otpLabel,
    `You can also use the QR code on your digital pass sent along with this email / shown by your host.`,
    `Please do not share your OTP or QR code with anyone.`,
    ``,
    `— EntryMate`,
  ].join('\n');

  if (visitor.email) {
    let attachments;
    let html = '';
    try {
      const qrBuffer = await QRCode.toBuffer(qrToken, { type: 'png', width: 360, margin: 2, errorCorrectionLevel: 'M' });
      attachments = [{
        filename: 'gatepass-qr.png',
        content: qrBuffer.toString('base64'),
        content_type: 'image/png',
        content_id: 'gatepass-qr',
      }];
      const qrDataUrl = `data:image/png;base64,${qrBuffer.toString('base64')}`;
      html = buildGatePassHtml({ visitor, invitation, company, location, gate, host, otp, otpMinutes, qrDataUrl, isMultiDay });
    } catch (e) {
      console.error('[EntryMate] Failed to generate gate pass QR image:', e.message);
    }
    await sendEmail({
      companyId,
      recipient: visitor.email,
      subject: `Your EntryMate gate pass — ${invitation.referenceId}`,
      body,
      html,
      attachments,
      type: 'gate_pass',
      referenceId: invitation.referenceId,
    });
  }

  return { otp, qrToken, pass };
}

async function invalidateGatePass(invitationId) {
  await GatePass.findOneAndUpdate({ visitorInvitationId: invitationId }, { status: 'cancelled' }, { new: true });
}

module.exports = { issueGatePass, invalidateGatePass };
