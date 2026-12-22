const { GatePass } = require('../models/Visitor');
const { generateOtp, hashWithPepper, randomToken } = require('../utils/helpers');
const { sendEmail } = require('./notificationService');

/**
 * Issues (or re-issues) the digital gate pass for an approved invitation.
 * Plain OTP / QR token are returned ONCE to the caller (for email + UI);
 * only their peppered SHA-256 hashes are stored.
 */
async function issueGatePass({ companyId, invitation, visitor, company, location, gate, host }) {
  const otp = generateOtp();
  const qrToken = randomToken(32);
  const validFrom = new Date(Date.now() - 60 * 60 * 1000); // tolerate clock skew, valid from 1h ago in this tz-agnostic model
  const visitDayEnd = new Date(invitation.visitDate);
  visitDayEnd.setHours(23, 59, 59, 999);
  const validityHours = company?.settings?.passValidityHours || parseInt(process.env.PASS_VALIDITY_HOURS || '12', 10);
  const validUntil = new Date(Math.min(new Date(Date.now() + validityHours * 3600 * 1000), visitDayEnd.getTime() + 24 * 3600 * 1000));
  const otpMinutes = company?.settings?.otpExpiryMinutes || parseInt(process.env.OTP_EXPIRY_MINUTES || '30', 10);

  const pass = await GatePass.findOneAndUpdate(
    { visitorInvitationId: invitation._id },
    {
      companyId,
      branchId: invitation.branchId || invitation.locationId || location?._id || null,
      visitorInvitationId: invitation._id,
      otpHash: hashWithPepper(otp), qrTokenHash: hashWithPepper(qrToken),
      validFrom, validUntil, otpExpiresAt: new Date(Date.now() + otpMinutes * 60 * 1000),
      status: 'active', usedAt: null, usedVia: null, failedAttempts: 0,
    },
    { upsert: true, new: true }
  );

  const body = [
    `Hello ${visitor.fullName},`,
    ``,
    `Your visit to ${company?.companyName || 'EntryMate company'} is APPROVED.`,
    `Reference: ${invitation.referenceId}`,
    `Location: ${location?.locationName || ''} | Gate: ${gate?.gateName || ''}`,
    `Person to meet: ${host?.fullName || ''}`,
    `Visit date: ${new Date(invitation.visitDate).toDateString()} (${invitation.expectedArrival || ''})`,
    ``,
    `Your one-time OTP: ${otp}  (valid ${otpMinutes} minutes — show it to the security guard at the gate)`,
    pass ? `` : ``,
    `You can also use the QR code on your digital pass sent along with this email / shown by your host.`,
    `Please do not share your OTP or QR code with anyone.`,
    ``,
    `— EntryMate`,
  ].join('\n');

  if (visitor.email) {
    await sendEmail({ companyId, recipient: visitor.email, subject: `Your EntryMate gate pass — ${invitation.referenceId}`, body, type: 'gate_pass', referenceId: invitation.referenceId });
  }

  return { otp, qrToken, pass };
}

async function invalidateGatePass(invitationId) {
  await GatePass.findOneAndUpdate({ visitorInvitationId: invitationId }, { status: 'cancelled' }, { new: true });
}

module.exports = { issueGatePass, invalidateGatePass };
