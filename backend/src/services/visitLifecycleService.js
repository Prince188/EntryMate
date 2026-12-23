const { VisitorInvitation, GatePass } = require('../models/Visitor');
const { startOfDay, endOfDay } = require('../utils/helpers');

/**
 * Idempotently expire past-dated invitations that were still pending or
 * approved, and expire their active gate passes so they can no longer be used.
 * For multi-day visits, use visitEndDate (fallback visitDate) as the effective end.
 */
async function expirePastVisits(companyId) {
  const now = startOfDay();
  const query = {
    companyId,
    approvalStatus: { $in: ['pending_approval', 'approved'] },
    $or: [
      { visitEndDate: { $ne: null, $lt: now } },
      { $and: [{ $or: [{ visitEndDate: null }, { visitEndDate: { $exists: false } }] }, { visitDate: { $lt: now } }] },
    ],
  };
  const staleIds = await VisitorInvitation.find(query).distinct('_id');
  if (!staleIds.length) return { expiredInvitations: 0, expiredPasses: 0 };

  const invResult = await VisitorInvitation.updateMany({ _id: { $in: staleIds } }, {
    $set: { approvalStatus: 'expired' },
  });
  const passResult = await GatePass.updateMany(
    { companyId, visitorInvitationId: { $in: staleIds }, status: 'active' },
    { $set: { status: 'expired' } }
  );
  return {
    expiredInvitations: invResult.modifiedCount || 0,
    expiredPasses: passResult.modifiedCount || 0,
  };
}

function visitWindow(inv, fallbackDate = new Date()) {
  const start = startOfDay(inv?.visitDate || fallbackDate);
  const end = endOfDay(inv?.visitEndDate || inv?.visitDate || fallbackDate);
  return { start, end };
}

function isMultiDayInvitation(inv) {
  return Boolean(inv?.isMultiDay || (inv?.visitEndDate && endOfDay(inv.visitEndDate) > endOfDay(inv.visitDate)));
}

/**
 * Parse "HH:MM" (24-hour) or "h:mm AM/PM" into minutes since midnight.
 * Returns null when the value is blank or unparseable.
 */
function parseTimeMinutes(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?:\s*([AaPp][Mm]))?$/);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || minutes > 59 || hours > 23) return null;
  const meridiem = match[3] ? match[3].toLowerCase() : '';
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours !== 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  }
  return hours * 60 + minutes;
}

/**
 * A visitor still marked "inside" is an overstay when they checked in on a
 * previous calendar day, or when today's expected departure time has passed.
 */
function isOverstayLog(log, invitation, now = new Date()) {
  const checkIn = new Date(log?.checkInTime);
  if (!Number.isFinite(checkIn.getTime())) return false;
  if (checkIn < startOfDay(now)) return true;
  const departureMinutes = parseTimeMinutes(invitation?.expectedDeparture);
  if (departureMinutes === null) return false;
  const departureAt = new Date(now);
  departureAt.setHours(Math.floor(departureMinutes / 60), departureMinutes % 60, 0, 0);
  return departureAt.getTime() < now.getTime();
}

module.exports = { expirePastVisits, parseTimeMinutes, isOverstayLog, visitWindow, isMultiDayInvitation };
