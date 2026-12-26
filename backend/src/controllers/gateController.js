const { z } = require('zod');
const Company = require('../models/Company');
const User = require('../models/User');
const { Location, Gate } = require('../models/LocationGate');
const { Visitor, VisitorInvitation, GatePass, VisitorLog, ID_PROOF_TYPES } = require('../models/Visitor');
const { ApiError, asyncHandler, audit, hashWithPepper, startOfDay, endOfDay, requiredPhoneSchema, cursorPaginateQuery, sendList } = require('../utils/helpers');
const cache = require('../services/cacheService');
const { sendEmail } = require('../services/notificationService');
const { emitScopedVisitorEvents } = require('../services/realtimeService');
const { expirePastVisits, isOverstayLog, visitWindow, isMultiDayInvitation } = require('../services/visitLifecycleService');

/**
 * Gate verification rules (PRD §11/§14/§26):
 * - OTP and QR verify the SAME invitation; a pass can be used only once.
 * - Company comes from the GUARD's account (never from client input for tenant).
 * - Guard must be assigned to the gate; location must be active; gate active;
 *   invitation approved; visit date is today; pass not expired/cancelled/used.
 * - Atomic claim via findOneAndUpdate(status:'active' -> 'used') prevents duplicate entry.
 * - Failed verifications return generic reasons without exposing visitor PII beyond what the guard needs.
 */

function assertGuardGate(req, gateId) {
  const assigned = (req.user.assignedGates || []).map(String);
  if (req.user.role === 'security_guard' && !assigned.includes(String(gateId))) {
    throw new ApiError(403, 'You are not assigned to this gate', 'WRONG_GATE');
  }
  // supervisors: restrict to assigned locations/gates when assignments exist
  if (req.user.role === 'security_supervisor' && assigned.length && !assigned.includes(String(gateId))) {
    throw new ApiError(403, 'You are not assigned to this gate', 'WRONG_GATE');
  }
}

const GUARD_VISITOR_SELECT = '_id fullName photograph vehicleNumber phone email organization';
const GUARD_VISITOR_FIELDS = '_id fullName photograph vehicleNumber organization';
const GUARD_HOST_FIELDS = '_id fullName';
const GUARD_INVITATION_FIELDS = '_id referenceId hostUserId locationId gateId visitDate visitEndDate isMultiDay expectedArrival expectedDeparture approvalStatus invitationSource rejectionReason accompanyingCount accompanyingNames idProofType idProofLast4 assetsCarried';

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 3) return '*'.repeat(digits.length);
  return `${'*'.repeat(digits.length - 3)}${digits.slice(-3)}`;
}

function maskEmail(email) {
  const raw = String(email || '').trim();
  const at = raw.indexOf('@');
  if (at <= 0) return '';
  const local = raw.slice(0, at);
  const domain = raw.slice(at + 1);
  const maskedLocal = local.length <= 3
    ? '*'.repeat(local.length)
    : `${'*'.repeat(local.length - 3)}${local.slice(-3)}`;
  const dot = domain.lastIndexOf('.');
  if (dot <= 0) return `${maskedLocal}@${'*'.repeat(domain.length)}`;
  const host = domain.slice(0, dot);
  const tld = domain.slice(dot);
  return `${maskedLocal}@${'*'.repeat(host.length)}${tld}`;
}

function sanitizeGuardVisitor(v) {
  if (!v) return null;
  return {
    _id: v._id,
    fullName: v.fullName,
    photograph: v.photograph || '',
    vehicleNumber: v.vehicleNumber || '',
    phone: maskPhone(v.phone),
    email: maskEmail(v.email),
  };
}

async function loadPassContext(req, gate, pass) {
  const inv = await VisitorInvitation.findById(pass.visitorInvitationId);
  if (!inv || inv.companyId.toString() !== req.companyId) throw new ApiError(400, 'Invalid pass', 'INVALID_PASS');
  const visitor = sanitizeGuardVisitor(await Visitor.findById(inv.visitorId).select(GUARD_VISITOR_SELECT).lean());
  const location = await Location.findById(inv.locationId).select('_id locationName city activationStatus').lean();
  const host = await User.findById(inv.hostUserId).select(GUARD_HOST_FIELDS).lean();
  const passGate = await Gate.findById(inv.gateId).select('_id gateName gateId locationId status').lean();
  return { inv, visitor, location, host, passGate };
}

function isInvInsideNow(inv) {
  return inv?.approvalStatus === 'checked_in';
}

async function gateAllowedForPass(req, gate, ctx) {
  const { inv, location, passGate } = ctx;
  if (location._id.toString() !== gate.locationId.toString()) return false;
  if (passGate && passGate._id.toString() === gate._id.toString()) return true;
  const company = await Company.findById(req.companyId).select('settings').lean();
  const s = company?.settings || {};
  if (s.allowAlternateGates && !s.strictGateOnly) return true;
  if (s.supervisorCanAuthorizeAlternate && req.user.role === 'security_supervisor') return true;
  return false;
}

async function validatePassCommon(req, gate, ctx) {
  const { inv, location } = ctx;
  if (!location || location.activationStatus !== 'active') throw new ApiError(400, 'Location is inactive', 'LOCATION_INACTIVE');
  if (gate.status !== 'active') throw new ApiError(400, 'This gate is inactive', 'GATE_INACTIVE');
  if (inv.approvalStatus === 'cancelled') throw new ApiError(400, 'This invitation has been cancelled', 'CANCELLED');
  if (inv.approvalStatus === 'rejected') throw new ApiError(400, 'This visitor was not approved', 'NOT_APPROVED');
  if (inv.approvalStatus === 'expired') throw new ApiError(400, 'This pass has expired', 'EXPIRED');
  if (isInvInsideNow(inv)) throw new ApiError(400, 'This pass has already been used', 'ALREADY_USED');
  if (inv.approvalStatus === 'checked_out') throw new ApiError(400, 'This visitor has already checked out', 'ALREADY_USED');
  if (inv.approvalStatus !== 'approved') throw new ApiError(400, 'This visitor is not approved for entry', 'NOT_APPROVED');
  // visit date window check (supports multi-day passes)
  const todayS = startOfDay();
  const todayE = endOfDay();
  const { start, end } = visitWindow(inv);
  if (todayE < start || todayS > end) throw new ApiError(400, 'Invalid visit date — this pass is not valid today', 'WRONG_DATE');
  // gate check (strict by default; company settings may allow alternates at same location)
  if (!(await gateAllowedForPass(req, gate, ctx))) {
    if (location._id.toString() !== gate.locationId.toString()) throw new ApiError(400, 'Wrong location for this gate', 'WRONG_LOCATION');
    throw new ApiError(400, 'Wrong gate — this visitor is approved for a different gate', 'WRONG_GATE');
  }
}

async function verifyCommon(req, { gateId, via }) {
  if (!gateId) throw new ApiError(400, 'Select your gate first');
  assertGuardGate(req, gateId);
  const gate = await Gate.findOne({ _id: gateId, companyId: req.companyId });
  if (!gate) throw new ApiError(404, 'Gate not found at your company', 'NOT_FOUND');
  return gate;
}

const MAX_VERIFY_FAILURES = 5;
const VERIFY_LOCK_SECONDS = 5 * 60;

function guardFailureKey(req) {
  return `otp_fail:${req.companyId}:${req.user._id}`;
}

async function assertVerifyNotLocked(req) {
  const count = await cache.getJson(guardFailureKey(req));
  if (typeof count === 'number' && count >= MAX_VERIFY_FAILURES) {
    throw new ApiError(429, 'Too many wrong OTP attempts. Wait 5 minutes before trying again.', 'OTP_LOCKED');
  }
}

async function recordVerifyFailure(req) {
  const count = await cache.incrWithWindow(guardFailureKey(req), VERIFY_LOCK_SECONDS);
  return { count, locked: count >= MAX_VERIFY_FAILURES };
}

async function clearVerifyFailures(req) {
  await cache.del(guardFailureKey(req));
}

async function incrementPassFailure(passId) {
  const updated = await GatePass.findByIdAndUpdate(passId, { $inc: { failedAttempts: 1 } }, { new: true });
  if (updated && updated.failedAttempts >= MAX_VERIFY_FAILURES && updated.status === 'active') {
    updated.status = 'expired';
    await updated.save();
  }
  return updated;
}

/** Step 1: verify OTP/QR → returns visitor summary for guard to CONFIRM entry (no state change beyond attempt counting). */
const verifyOtp = asyncHandler(async (req, res) => {
  const { otp, gateId } = z.object({ otp: z.string({ required_error: 'Enter the 6-digit OTP from the visitor pass' }).trim().min(4, 'Enter the 6-digit OTP from the visitor pass').max(12, 'Enter the 6-digit OTP from the visitor pass'), gateId: z.string({ required_error: 'Please select your gate' }).trim().min(1, 'Please select your gate') }).parse(req.body);
  const gate = await verifyCommon(req, { gateId, via: 'otp' });
  await assertVerifyNotLocked(req);
  const otpHash = hashWithPepper(otp.trim());
  // OTPs are per-invitation; find candidate passes in this company with matching hash
  const passes = await GatePass.find({ companyId: req.companyId, otpHash }).lean();
  if (!passes.length) {
    const { locked } = await recordVerifyFailure(req);
    if (locked) throw new ApiError(429, 'Too many wrong OTP attempts. Wait 5 minutes before trying again.', 'OTP_LOCKED');
    throw new ApiError(400, 'Invalid OTP', 'INVALID_OTP');
  }
  const pass = passes[0];
  if ((pass.failedAttempts || 0) >= MAX_VERIFY_FAILURES) {
    throw new ApiError(400, 'This pass is locked after too many failed attempts. Ask the visitor to request a new pass from their host.', 'PASS_LOCKED');
  }
  const ctx = await loadPassContext(req, gate, pass);
  if (pass.status === 'cancelled') throw new ApiError(400, 'This invitation has been cancelled', 'CANCELLED');
  if (pass.status === 'used') throw new ApiError(400, 'This pass has already been used', 'ALREADY_USED');
  try {
    if (new Date(pass.validUntil) < new Date() || new Date(pass.otpExpiresAt) < new Date()) {
      throw new ApiError(400, 'OTP has expired. Ask the visitor to request a new pass from their host.', 'EXPIRED_OTP');
    }
    await validatePassCommon(req, gate, ctx);
  } catch (err) {
    await incrementPassFailure(pass._id);
    throw err;
  }
  await clearVerifyFailures(req);
  res.json({
    success: true, data: {
      verified: true, via: 'otp', invitationId: ctx.inv._id, referenceId: ctx.inv.referenceId,
      visitor: ctx.visitor, host: ctx.host, location: ctx.location, gate: ctx.passGate,
      visitDate: ctx.inv.visitDate, visitEndDate: ctx.inv.visitEndDate, isMultiDay: ctx.inv.isMultiDay,
      expectedArrival: ctx.inv.expectedArrival,
      accompanyingCount: ctx.inv.accompanyingCount || 0,
      accompanyingNames: ctx.inv.accompanyingNames || [],
      idProofType: ctx.inv.idProofType || '', idProofLast4: ctx.inv.idProofLast4 || '',
      assetsCarried: ctx.inv.assetsCarried || '',
    },
  });
});

const verifyQr = asyncHandler(async (req, res) => {
  const { qrToken, gateId } = z.object({ qrToken: z.string({ required_error: 'Scan the QR code on the visitor pass' }).trim().min(10, 'Scan the QR code on the visitor pass'), gateId: z.string({ required_error: 'Please select your gate' }).trim().min(1, 'Please select your gate') }).parse(req.body);
  const gate = await verifyCommon(req, { gateId, via: 'qr' });
  // qrToken may be the raw token, or a JSON/stringified payload containing it, or a full URL
  let raw = qrToken.trim();
  try { const parsed = JSON.parse(raw); if (parsed?.qrToken) raw = parsed.qrToken; } catch {}
  if (raw.includes('/')) raw = raw.split('/').pop();
  const hash = hashWithPepper(raw);
  const pass = await GatePass.findOne({ companyId: req.companyId, qrTokenHash: hash }).lean();
  if (!pass) throw new ApiError(400, 'Invalid QR code', 'INVALID_QR');
  const ctx = await loadPassContext(req, gate, pass);
  if (pass.status === 'cancelled') throw new ApiError(400, 'This invitation has been cancelled', 'CANCELLED');
  if (pass.status === 'used') throw new ApiError(400, 'This pass has already been used', 'ALREADY_USED');
  if (new Date(pass.validUntil) < new Date()) throw new ApiError(400, 'This pass has expired', 'EXPIRED');
  await validatePassCommon(req, gate, ctx);
  res.json({
    success: true, data: {
      verified: true, via: 'qr', invitationId: ctx.inv._id, referenceId: ctx.inv.referenceId,
      visitor: ctx.visitor, host: ctx.host, location: ctx.location, gate: ctx.passGate,
      visitDate: ctx.inv.visitDate, visitEndDate: ctx.inv.visitEndDate, isMultiDay: ctx.inv.isMultiDay,
      expectedArrival: ctx.inv.expectedArrival,
      accompanyingCount: ctx.inv.accompanyingCount || 0,
      accompanyingNames: ctx.inv.accompanyingNames || [],
      idProofType: ctx.inv.idProofType || '', idProofLast4: ctx.inv.idProofLast4 || '',
      assetsCarried: ctx.inv.assetsCarried || '',
    },
  });
});

/** Step 2: guard confirms → atomic check-in. Requires re-validation (pass may have been used between verify and confirm). */
const checkIn = asyncHandler(async (req, res) => {
  const { invitationId, gateId, via } = z.object({
    invitationId: z.string(), gateId: z.string(), via: z.enum(['otp', 'qr', 'walk_in']).optional(),
  }).parse(req.body);
  assertGuardGate(req, gateId);
  const gate = await Gate.findOne({ _id: gateId, companyId: req.companyId });
  if (!gate) throw new ApiError(404, 'Gate not found');
  const inv = await VisitorInvitation.findOne({ _id: invitationId, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  if (inv.approvalStatus === 'checked_in') throw new ApiError(400, 'Visitor is already checked in', 'ALREADY_USED');
  if (inv.approvalStatus !== 'approved') throw new ApiError(400, 'Visitor is not approved for entry', 'NOT_APPROVED');

  const location = await Location.findById(inv.locationId);
  if (!location || location.activationStatus !== 'active') throw new ApiError(400, 'Location is inactive', 'LOCATION_INACTIVE');
  const ctxForGate = await loadPassContext(req, gate, { visitorInvitationId: inv._id });
  // validate full pass window/gate rules
  await validatePassCommon(req, gate, ctxForGate);
  if (!(await gateAllowedForPass(req, gate, ctxForGate))) throw new ApiError(400, 'Wrong gate — visitor is approved for a different gate', 'WRONG_GATE');

  const now = new Date();
  const isWalkIn = inv.invitationSource === 'walk_in';
  const multiDay = isMultiDayInvitation(inv);
  if (!isWalkIn) {
    // Atomic pass claim: single-day active->used; multi-day remains active for remaining days.
    const claimed = await GatePass.findOneAndUpdate(
      { visitorInvitationId: inv._id, companyId: req.companyId, status: 'active', validUntil: { $gte: now } },
      multiDay
        ? { $set: { usedAt: now, usedVia: via || 'otp' } }
        : { $set: { status: 'used', usedAt: now, usedVia: via || 'otp' } },
      { new: true }
    );
    if (!claimed) throw new ApiError(400, 'This pass is invalid, expired, or has already been used', 'ALREADY_USED');
  }

  // Atomic invitation transition approved -> checked_in
  const updated = await VisitorInvitation.findOneAndUpdate(
    { _id: inv._id, approvalStatus: 'approved' },
    { approvalStatus: 'checked_in' }, { new: true }
  ).select(GUARD_INVITATION_FIELDS).lean();
  if (!updated) throw new ApiError(400, 'Visitor is already checked in', 'ALREADY_USED');

  const checkInMethod = isWalkIn ? 'walk_in' : (via || 'otp');
  const log = await VisitorLog.create({
    companyId: req.companyId, visitorInvitationId: inv._id, visitorId: inv.visitorId,
    locationId: inv.locationId, branchId: inv.locationId, entryGateId: gate._id, checkedInBy: req.user._id,
    checkInTime: now, status: 'inside',
  });
  await audit(req, 'gate.check_in', 'VisitorLog', log._id, { referenceId: inv.referenceId, gateId: gate._id, branchId: inv.locationId, via: checkInMethod, multiDay }, { branchId: inv.locationId });

  const visitor = await Visitor.findById(inv.visitorId).select(GUARD_VISITOR_FIELDS).lean();
  const host = await User.findById(inv.hostUserId).select('fullName email').lean();
  if (host?.email) {
    await sendEmail({
      companyId: req.companyId, recipient: host.email, type: 'visitor_arrived',
      subject: `Visitor arrived — ${visitor?.fullName || ''}`,
      body: `Hello ${host.fullName},\n\n${visitor?.fullName || 'Your visitor'} (${inv.referenceId}) checked in at ${gate.gateName}, ${location.locationName} at ${now.toLocaleString()}.\n\n— EntryMate`, referenceId: inv.referenceId,
    });
  }
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [gate._id, inv.gateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'gate:checked_in'],
    gateEvents: ['gate:checked_in', 'gate:expected_updated'],
    payload: {
      action: 'checked_in',
      title: 'Visitor arrived',
      message: `${visitor?.fullName || 'Visitor'} checked in at ${gate.gateName}`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      gateId: gate._id,
      gateName: gate.gateName,
      status: 'checked_in',
    },
  });
  res.json({ success: true, message: 'Visitor checked in', data: { invitation: updated, log, visitor } });
});

function multiDayNextStatus(inv, now = new Date()) {
  const multiDay = isMultiDayInvitation(inv);
  if (multiDay && endOfDay(inv.visitEndDate || inv.visitDate) > endOfDay(now)) {
    return { invitationStatus: 'approved', passStatus: 'active', multiDay: true, finalDay: false };
  }
  return { invitationStatus: 'checked_out', passStatus: 'used', multiDay, finalDay: true };
}

async function applyCheckoutState({ inv, gateId, actorUserId, note = '', auditAction = 'gate.check_out', auditMeta = {}, req = null }) {
  const now = new Date();
  const log = await VisitorLog.findOneAndUpdate(
    { visitorInvitationId: inv._id, status: 'inside' },
    {
      checkOutTime: now,
      checkedOutBy: actorUserId,
      exitGateId: gateId || inv.gateId,
      status: 'checked_out',
      ...(note ? { manualCorrection: note } : {}),
    },
    { new: true, sort: { checkInTime: -1 } }
  );
  if (!log) return null;

  const next = multiDayNextStatus(inv, now);
  const updated = await VisitorInvitation.findOneAndUpdate(
    { _id: inv._id, approvalStatus: 'checked_in' },
    { approvalStatus: next.invitationStatus },
    { new: true }
  );
  if (!updated) {
    // Roll back log best-effort to avoid dangling state in race
    await VisitorLog.findByIdAndUpdate(log._id, { checkOutTime: null, checkedOutBy: null, exitGateId: null, status: 'inside' });
    return null;
  }

  await GatePass.findOneAndUpdate(
    { visitorInvitationId: inv._id, companyId: inv.companyId, status: 'active' },
    { $set: { status: next.passStatus } }
  );

  if (req) {
    await audit(req, auditAction, 'VisitorLog', log._id, { referenceId: inv.referenceId, gateId, branchId: inv.locationId, multiDay: next.multiDay, finalDay: next.finalDay, ...auditMeta }, { branchId: inv.locationId });
  }
  return { updated, log, next, now };
}

const checkOut = asyncHandler(async (req, res) => {
  const { invitationId, gateId } = z.object({ invitationId: z.string(), gateId: z.string().optional() }).parse(req.body);
  const inv = await VisitorInvitation.findOne({ _id: invitationId, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  if (inv.approvalStatus !== 'checked_in') throw new ApiError(400, 'Visitor is not currently checked in', 'NOT_INSIDE');
  if (gateId) {
    assertGuardGate(req, gateId);
    const gate = await Gate.findOne({ _id: gateId, companyId: req.companyId });
    if (!gate) throw new ApiError(404, 'Exit gate not found');
  }
  const result = await applyCheckoutState({ inv, gateId, actorUserId: req.user._id, req });
  if (!result) throw new ApiError(400, 'Visitor is not currently checked in', 'NOT_INSIDE');
  const { updated, log, next, now } = result;
  const visitor = await Visitor.findById(inv.visitorId);
  const host = await User.findById(inv.hostUserId);
  if (host?.email) {
    await sendEmail({
      companyId: req.companyId, recipient: host.email, type: 'visitor_checked_out',
      subject: `Visitor checked out — ${visitor?.fullName || ''}`,
      body: `Hello ${host.fullName},\n\n${visitor?.fullName || 'Your visitor'} (${inv.referenceId}) checked out at ${now.toLocaleString()}.\n\n— EntryMate`, referenceId: inv.referenceId,
    });
  }
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [gateId, inv.gateId, log?.entryGateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'gate:checked_out'],
    gateEvents: ['gate:checked_out', 'gate:expected_updated'],
    payload: {
      action: 'checked_out',
      title: 'Visitor checked out',
      message: `${visitor?.fullName || 'Visitor'} checked out`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      gateId: gateId || inv.gateId,
      status: next.invitationStatus,
    },
  });
  res.json({ success: true, message: 'Visitor checked out', data: { invitation: updated, log } });
});

// Manual correction (admin only) — visitor left without checkout
const manualCheckOut = asyncHandler(async (req, res) => {
  const { note = '' } = z.object({ note: z.string().optional().default('') }).parse(req.body || {});
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  if (inv.approvalStatus !== 'checked_in') throw new ApiError(400, 'Visitor is not currently checked in');
  const result = await applyCheckoutState({
    inv, gateId: inv.gateId, actorUserId: req.user._id,
    note: note || `Manual correction by ${req.user.fullName} (${req.user.role})`,
    auditAction: 'gate.manual_checkout', auditMeta: { note }, req,
  });
  if (!result) throw new ApiError(400, 'Visitor is not currently checked in');
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [inv.gateId, result.log?.entryGateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'gate:checked_out'],
    gateEvents: ['gate:checked_out', 'gate:expected_updated'],
    payload: {
      action: 'manual_checkout',
      title: 'Manual check-out',
      message: `${inv.referenceId} marked checked out`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      gateId: inv.gateId,
      status: result.next.invitationStatus,
    },
  });
  res.json({ success: true, data: { invitation: result.updated, log: result.log } });
});

// Staff/host or admin exit from company main screen / visitors page
const staffCheckOut = asyncHandler(async (req, res) => {
  const { note = '' } = z.object({ note: z.string().trim().max(300).optional().default('') }).parse(req.body || {});
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  const isAdminWide = ['company_admin', 'super_admin'].includes(req.user.role);
  const isHost = inv.hostUserId && String(inv.hostUserId) === String(req.user._id);
  if (!isAdminWide && !isHost) {
    throw new ApiError(403, 'Only a Company Admin or the meeting host can exit this visitor', 'FORBIDDEN');
  }
  if (inv.approvalStatus !== 'checked_in') throw new ApiError(400, 'Visitor is not currently checked in', 'NOT_INSIDE');

  const result = await applyCheckoutState({
    inv,
    gateId: inv.gateId,
    actorUserId: req.user._id,
    note: note || `Checked out from dashboard by ${req.user.fullName} (${req.user.role.replace(/_/g, ' ')})`,
    auditAction: 'gate.staff_checkout',
    auditMeta: { role: req.user.role, note },
    req,
  });
  if (!result) throw new ApiError(400, 'Visitor is not currently checked in', 'NOT_INSIDE');

  const [visitor, host] = await Promise.all([
    Visitor.findById(inv.visitorId).select('fullName').lean(),
    User.findById(inv.hostUserId).select('fullName email').lean(),
  ]);
  if (host?.email && String(host._id) !== String(req.user._id)) {
    await sendEmail({
      companyId: req.companyId,
      recipient: host.email,
      type: 'visitor_checked_out',
      subject: `Visitor checked out — ${visitor?.fullName || ''}`,
      body: `Hello ${host.fullName},\n\n${visitor?.fullName || 'Your visitor'} (${inv.referenceId}) was marked checked out by ${req.user.fullName} at ${result.now.toLocaleString()}.\n\n— EntryMate`,
      referenceId: inv.referenceId,
    });
  }

  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [inv.gateId, result.log?.entryGateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'gate:checked_out'],
    gateEvents: ['gate:checked_out', 'gate:expected_updated'],
    payload: {
      action: 'staff_checkout',
      title: 'Visitor checked out',
      message: `${visitor?.fullName || inv.referenceId} checked out by ${req.user.fullName}`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      gateId: inv.gateId,
      status: result.next.invitationStatus,
    },
  });
  res.json({ success: true, message: 'Visitor checked out', data: { invitation: result.updated, log: result.log } });
});

const currentVisitors = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId, status: 'inside' };
  let gateFilter = req.query.gateId;
  if (req.user.role === 'security_guard') {
    const assigned = (req.user.assignedGates || []).map(String);
    if (gateFilter && !assigned.includes(gateFilter)) throw new ApiError(403, 'You are not assigned to this gate');
    q.$or = [{ entryGateId: { $in: req.user.assignedGates || [] } }];
    if (gateFilter) q.entryGateId = gateFilter;
  } else if (gateFilter) q.entryGateId = gateFilter;
  if (req.query.locationId) q.locationId = req.query.locationId;
  const logs = await VisitorLog.find(q).sort({ checkInTime: -1 })
    .populate('visitorId', GUARD_VISITOR_SELECT).populate('entryGateId', 'gateName gateId').populate('exitGateId', 'gateName')
    .populate('checkedInBy', 'fullName').populate('locationId', 'locationName').lean();
  const invIds = logs.map((l) => l.visitorInvitationId).filter(Boolean);
  const invDocs = invIds.length
    ? await VisitorInvitation.find({ _id: { $in: invIds } })
        .select(GUARD_INVITATION_FIELDS)
        .populate('hostUserId', GUARD_HOST_FIELDS)
        .lean()
    : [];
  const invById = new Map(invDocs.map((i) => [String(i._id), i]));
  const now = new Date();
  const invitations = logs.map((log) => {
    const inv = invById.get(String(log.visitorInvitationId)) || null;
    return {
      ...log,
      visitorId: { ...sanitizeGuardVisitor(log.visitorId), organization: log.visitorId?.organization || '' },
      invitation: inv,
      isOverstay: isOverstayLog(log, inv, now),
    };
  });
  res.json({ success: true, data: invitations });
});

// Clear all previous-day visits still marked inside (admin / supervisor only)
const clearStale = asyncHandler(async (req, res) => {
  const staleLogs = await VisitorLog.find({
    companyId: req.companyId,
    status: 'inside',
    checkInTime: { $lt: startOfDay() },
  });
  let cleared = 0;
  for (const stale of staleLogs) {
    const inv = await VisitorInvitation.findOne({ _id: stale.visitorInvitationId, companyId: req.companyId, approvalStatus: 'checked_in' });
    if (!inv) continue;
    const result = await applyCheckoutState({
      inv,
      gateId: inv.gateId,
      actorUserId: req.user._id,
      note: `Previous-day visit cleared by ${req.user.fullName} (${req.user.role.replace(/_/g, ' ')})`,
      auditAction: 'gate.clear_stale_item',
      req,
    });
    if (!result) continue;
    cleared += 1;
    emitScopedVisitorEvents({
      companyId: req.companyId,
      hostUserId: inv.hostUserId,
      createdBy: inv.createdBy,
      gateIds: [inv.gateId, result.log.entryGateId],
      includeGates: true,
      staffEvents: ['visitor:updated', 'gate:checked_out'],
      gateEvents: ['gate:checked_out', 'gate:expected_updated'],
      payload: {
        action: 'clear_stale',
        title: 'Previous-day visit cleared',
        message: `${inv.referenceId} checked out`,
        referenceId: inv.referenceId,
        invitationId: inv._id,
        gateId: inv.gateId,
        status: result.next.invitationStatus,
      },
    });
  }
  await audit(req, 'gate.clear_stale', 'VisitorLog', null, { cleared });
  res.json({
    success: true,
    message: `Cleared ${cleared} previous-day visit(s)`,
    data: { cleared },
  });
});

const gateDashboard = asyncHandler(async (req, res) => {
  await expirePastVisits(req.companyId);
  const assignedGates = req.user.assignedGates || [];
  let gateIds = req.query.gateId ? [req.query.gateId] : (assignedGates.map(String));
  if (req.user.role === 'security_guard') {
    if (req.query.gateId && !gateIds.includes(req.query.gateId)) throw new ApiError(403, 'Not assigned to this gate');
  }
  const gates = await Gate.find({ companyId: req.companyId, _id: { $in: gateIds.length ? gateIds : assignedGates } })
    .populate('locationId', 'locationName locationId activationStatus city').lean();
  const todayStart = startOfDay();
  const todayEnd = endOfDay();
  const expectedQ = {
    companyId: req.companyId,
    visitDate: { $lte: todayEnd },
    $and: [
      { $or: [{ visitEndDate: { $gte: todayStart } }, { visitEndDate: null, visitDate: { $gte: todayStart } }, { visitEndDate: { $exists: false }, visitDate: { $gte: todayStart } }] },
      {
        $or: [
          { approvalStatus: { $in: ['approved', 'checked_in'] } },
          { invitationSource: 'walk_in', approvalStatus: { $in: ['pending_approval', 'approved', 'rejected', 'checked_in'] } },
        ],
      },
    ],
  };
  if (gateIds.length) expectedQ.gateId = { $in: gateIds };
  if (req.user.role === 'security_guard' && !gateIds.length) expectedQ.gateId = { $in: [] };
  const [expected, insideCount, recentLogs] = await Promise.all([
    VisitorInvitation.find(expectedQ).sort({ expectedArrival: 1 }).limit(50)
      .select(GUARD_INVITATION_FIELDS)
      .populate('visitorId', GUARD_VISITOR_FIELDS).populate('hostUserId', GUARD_HOST_FIELDS).populate('gateId', 'gateName').populate('locationId', 'locationName').lean(),
    VisitorLog.countDocuments({ companyId: req.companyId, status: 'inside', ...(gateIds.length ? { entryGateId: { $in: gateIds } } : {}) }),
    VisitorLog.find({ companyId: req.companyId, ...(gateIds.length ? { entryGateId: { $in: gateIds } } : {}) }).sort({ checkInTime: -1 }).limit(10)
      .populate('visitorId', 'fullName').populate('entryGateId', 'gateName').populate('checkedInBy', 'fullName').lean(),
  ]);
  res.json({ success: true, data: { gates, expectedToday: expected, currentlyInside: insideCount, recentActivity: recentLogs } });
});

const expectedVisitors = asyncHandler(async (req, res) => {
  await expirePastVisits(req.companyId);
  const assigned = (req.user.assignedGates || []).map(String);
  const todayStart = startOfDay();
  const todayEnd = endOfDay();
  const q = {
    companyId: req.companyId,
    visitDate: { $lte: todayEnd },
    $and: [
      { $or: [{ visitEndDate: { $gte: todayStart } }, { visitEndDate: null, visitDate: { $gte: todayStart } }, { visitEndDate: { $exists: false }, visitDate: { $gte: todayStart } }] },
      {
        $or: [
          { approvalStatus: { $in: ['approved', 'pending_approval', 'checked_in'] } },
          { invitationSource: 'walk_in', approvalStatus: 'rejected' },
        ],
      },
    ],
  };
  if (req.user.role === 'security_guard') q.gateId = { $in: req.user.assignedGates || [] };
  if (req.query.gateId) {
    if (req.user.role === 'security_guard' && !assigned.includes(req.query.gateId)) throw new ApiError(403, 'Not assigned to this gate');
    q.gateId = req.query.gateId;
  }
  const items = await VisitorInvitation.find(q).sort({ expectedArrival: 1 })
    .select(GUARD_INVITATION_FIELDS)
    .populate('visitorId', GUARD_VISITOR_SELECT).populate('hostUserId', GUARD_HOST_FIELDS).populate('gateId', 'gateName').populate('locationId', 'locationName').lean();
  res.json({ success: true, data: items.map((inv) => ({ ...inv, visitorId: sanitizeGuardVisitor(inv.visitorId) })) });
});

const gateHistory = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId };
  if (req.user.role === 'security_guard') q.entryGateId = { $in: req.user.assignedGates || [] };
  if (req.query.gateId) q.entryGateId = req.query.gateId;
  if (req.query.from || req.query.to) {
    q.checkInTime = {};
    if (req.query.from) q.checkInTime.$gte = new Date(req.query.from);
    if (req.query.to) q.checkInTime.$lte = endOfDay(new Date(req.query.to));
  }
  const attachInvitations = async (logs) => {
    const invIds = logs.map((l) => l.visitorInvitationId).filter(Boolean);
    const invDocs = invIds.length
      ? await VisitorInvitation.find({ _id: { $in: invIds } })
          .select('referenceId hostUserId visitDate visitEndDate isMultiDay')
          .populate('hostUserId', GUARD_HOST_FIELDS)
          .lean()
      : [];
    const invById = new Map(invDocs.map((i) => [String(i._id), i]));
    return logs.map((log) => ({ ...log, invitation: invById.get(String(log.visitorInvitationId)) || null }));
  };
  if (req.query.cursor !== undefined) {
    const result = await cursorPaginateQuery(VisitorLog, q, {
      cursor: req.query.cursor,
      limit: req.query.limit || 50,
      sortField: 'checkInTime',
      sortOrder: -1,
      populate: [
        ['visitorId', 'fullName'],
        ['entryGateId', 'gateName'],
        ['exitGateId', 'gateName'],
        ['checkedInBy', 'fullName'],
        ['checkedOutBy', 'fullName'],
        ['locationId', 'locationName'],
      ],
    });
    const data = await attachInvitations(result.items);
    return sendList(res, data, result.meta);
  }
  const logs = await VisitorLog.find(q).sort({ checkInTime: -1 }).limit(Math.min(200, Math.max(1, parseInt(req.query.limit || '200', 10))))
    .populate('visitorId', 'fullName').populate('entryGateId', 'gateName').populate('exitGateId', 'gateName')
    .populate('checkedInBy', 'fullName').populate('checkedOutBy', 'fullName').populate('locationId', 'locationName').lean();
  const data = await attachInvitations(logs);
  res.json({ success: true, data });
});

// ---------- Walk-in ----------
async function findInvitationForScan(companyId, rawCode) {
  const code = String(rawCode || '').trim();
  if (!code) return null;
  // referenceId (case-insensitive)
  const byRef = await VisitorInvitation.findOne({ companyId, referenceId: { $regex: `^${code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } });
  if (byRef) return byRef;
  // QR token can be raw token, JSON, or URL
  let token = code;
  try { const parsed = JSON.parse(code); if (parsed?.qrToken) token = String(parsed.qrToken); } catch {}
  if (token.includes('/')) token = token.split('/').pop();
  const pass = await GatePass.findOne({ companyId, qrTokenHash: hashWithPepper(token) }).select('visitorInvitationId').lean();
  if (!pass?.visitorInvitationId) return null;
  return VisitorInvitation.findOne({ _id: pass.visitorInvitationId, companyId });
}

// Scan-to-exit: accepts QR token/URL/JSON or referenceId and checks out a checked-in visitor.
const scanCheckout = asyncHandler(async (req, res) => {
  const { code, gateId } = z.object({ code: z.string().trim().min(3), gateId: z.string() }).parse(req.body);
  assertGuardGate(req, gateId);
  const gate = await Gate.findOne({ _id: gateId, companyId: req.companyId, status: 'active' });
  if (!gate) throw new ApiError(404, 'Active gate not found at your company', 'NOT_FOUND');

  const inv = await findInvitationForScan(req.companyId, code);
  if (!inv || String(inv.companyId) !== String(req.companyId)) {
    throw new ApiError(404, 'No matching visitor found for this code', 'NOT_FOUND');
  }
  if (inv.approvalStatus !== 'checked_in') {
    throw new ApiError(400, 'Visitor is not currently checked in', 'NOT_INSIDE');
  }

  const result = await applyCheckoutState({
    inv,
    gateId: gate._id,
    actorUserId: req.user._id,
    auditAction: 'gate.check_out',
    auditMeta: { via: 'scan_checkout' },
    req,
  });
  if (!result) throw new ApiError(400, 'Visitor is not currently checked in', 'NOT_INSIDE');

  const [visitor, host] = await Promise.all([
    Visitor.findById(inv.visitorId).select(GUARD_VISITOR_SELECT).lean(),
    User.findById(inv.hostUserId).select('fullName email').lean(),
  ]);
  if (host?.email) {
    await sendEmail({
      companyId: req.companyId, recipient: host.email, type: 'visitor_checked_out',
      subject: `Visitor checked out — ${visitor?.fullName || ''}`,
      body: `Hello ${host.fullName},\n\n${visitor?.fullName || 'Your visitor'} (${inv.referenceId}) checked out at ${result.now.toLocaleString()}.\n\n— EntryMate`,
      referenceId: inv.referenceId,
    });
  }
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [gate._id, inv.gateId, result.log?.entryGateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'gate:checked_out'],
    gateEvents: ['gate:checked_out', 'gate:expected_updated'],
    payload: {
      action: 'scan_checkout',
      title: 'Visitor checked out',
      message: `${visitor?.fullName || 'Visitor'} checked out by scan`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      gateId: gate._id,
      status: result.next.invitationStatus,
    },
  });
  res.json({ success: true, message: 'Visitor checked out', data: { invitation: result.updated, log: result.log, visitor: sanitizeGuardVisitor(visitor) } });
});

const createWalkIn = asyncHandler(async (req, res) => {
  const data = z.object({
    visitorName: z.string({ required_error: 'Visitor name is required' }).trim().min(2, 'Visitor name must be at least 2 characters'),
    visitorPhone: requiredPhoneSchema(),
    visitorEmail: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
    visitorOrganization: z.string().trim().optional().default(''),
    vehicleNumber: z.string().trim().optional().default(''),
    accompanyingCount: z.coerce.number().int().min(0, 'Accompanying guests cannot be less than 0').max(20, 'Accompanying guests cannot be more than 20').optional().default(0),
    accompanyingNames: z.array(z.string().trim().max(100)).max(20, 'Accompanying guests cannot be more than 20').optional().default([]),
    idProofType: z.enum(ID_PROOF_TYPES).optional().default(''),
    idProofLast4: z.string().trim().max(4).regex(/^[A-Za-z0-9]{0,4}$/, 'Enter only the last 4 alphanumeric characters').optional().default(''),
    hostUserId: z.string({ required_error: 'Please select a person to meet (host)' }).trim().min(1, 'Please select a person to meet (host)'),
    purpose: z.string().trim().optional().default(''),
    locationId: z.string().optional(), gateId: z.string({ required_error: 'Please select your gate' }).trim().min(1, 'Please select your gate'),
  }).parse(req.body);
  const guestNames = (data.accompanyingNames || []).slice(0, data.accompanyingCount).map((n) => n.trim()).filter(Boolean);
  if (data.accompanyingCount > 0 && guestNames.length < data.accompanyingCount) {
    throw new ApiError(400, 'Please enter the full name of each accompanying guest.', 'MISSING_GUEST_NAMES');
  }
  assertGuardGate(req, data.gateId);
  const gate = await Gate.findOne({ _id: data.gateId, companyId: req.companyId });
  if (!gate) throw new ApiError(404, 'Gate not found');
  const loc = await Location.findOne({ _id: data.locationId || gate.locationId, companyId: req.companyId });
  if (!loc || loc.activationStatus !== 'active') throw new ApiError(400, 'Selected location is inactive. Please choose an active location.', 'LOCATION_INACTIVE');
  if (String(gate.locationId) !== String(loc._id)) throw new ApiError(400, 'Selected gate does not belong to the selected location', 'GATE_LOCATION_MISMATCH');
  const host = await User.findOne({ _id: data.hostUserId, companyId: req.companyId, status: { $ne: 'suspended' } });
  if (!host) throw new ApiError(400, 'Selected employee does not belong to your company', 'TENANT_MISMATCH');
  const company = await Company.findById(req.companyId);
  const { _findOrCreateVisitor } = require('./visitorController');
  const visitor = await _findOrCreateVisitor(req.companyId, {
    fullName: data.visitorName, email: data.visitorEmail || '', phone: data.visitorPhone,
    organization: data.visitorOrganization, vehicleNumber: data.vehicleNumber, branchId: loc._id,
  });
  if (visitor.isBlacklisted) throw new ApiError(403, 'This visitor is blacklisted and cannot enter.', 'BLACKLISTED');
  const year = new Date().getFullYear();
  const count = await VisitorInvitation.countDocuments({ referenceId: { $regex: `^EM-${year}-` } });
  const autoApprove = company?.settings?.walkInAutoApprove === true;
  const inv = await VisitorInvitation.create({
    companyId: req.companyId, visitorId: visitor._id,
    referenceId: `EM-${year}-${String(count + 1).padStart(6, '0')}`,
    hostUserId: host._id, locationId: loc._id, branchId: loc._id, gateId: gate._id,
    department: host.department || '', purpose: data.purpose,
    accompanyingCount: data.accompanyingCount, accompanyingNames: guestNames,
    idProofType: data.idProofType, idProofLast4: (data.idProofLast4 || '').toUpperCase(),
    visitDate: new Date(), expectedArrival: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    approvalStatus: autoApprove ? 'approved' : 'pending_approval',
    invitationSource: 'walk_in', createdBy: req.user._id, walkInRequestedBy: req.user._id,
    approvedBy: autoApprove ? req.user._id : null, approvedAt: autoApprove ? new Date() : null,
  });
  await audit(req, 'visitor.walk_in_created', 'VisitorInvitation', inv._id, { autoApprove, branchId: loc._id }, { branchId: loc._id });
  if (autoApprove) {
    // Walk-ins do not require an OTP or QR pass; check in directly
    const now = new Date();
    await VisitorInvitation.findByIdAndUpdate(inv._id, { approvalStatus: 'checked_in' });
    const log = await VisitorLog.create({
      companyId: req.companyId, visitorInvitationId: inv._id, visitorId: visitor._id,
      locationId: loc._id, branchId: loc._id, entryGateId: gate._id, checkedInBy: req.user._id, checkInTime: now, status: 'inside',
    });
    if (host?.email) {
      await sendEmail({
        companyId: req.companyId, recipient: host.email, type: 'visitor_arrived',
        subject: `Walk-in visitor arrived — ${visitor.fullName}`,
        body: `Hello ${host.fullName},\n\nWalk-in visitor ${visitor.fullName} (${inv.referenceId}) was auto-approved and checked in at ${gate.gateName}, ${loc.locationName} at ${now.toLocaleString()}.\n\n— EntryMate`,
        referenceId: inv.referenceId,
      });
    }
    emitScopedVisitorEvents({
      companyId: req.companyId,
      hostUserId: host._id,
      createdBy: inv.createdBy,
      gateIds: [gate._id],
      includeGates: true,
      staffEvents: ['visitor:updated', 'gate:checked_in'],
      gateEvents: ['gate:checked_in', 'gate:expected_updated'],
      payload: {
        action: 'walk_in_checked_in',
        title: 'Walk-in checked in',
        message: `${visitor.fullName} checked in at ${gate.gateName}`,
        referenceId: inv.referenceId,
        invitationId: inv._id,
        visitorName: visitor.fullName,
        gateId: gate._id,
        gateName: gate.gateName,
        status: 'checked_in',
      },
    });
    return res.status(201).json({
      success: true,
      message: 'Walk-in auto-approved and checked in',
      data: {
        invitation: { _id: inv._id, referenceId: inv.referenceId, approvalStatus: 'checked_in' },
        log,
        visitor: { _id: visitor._id, fullName: visitor.fullName },
      },
    });
  }
  await sendEmail({
    companyId: req.companyId, recipient: host.email, type: 'walk_in_approval_request',
    subject: `Walk-in visitor approval — ${visitor.fullName} at ${gate.gateName}`,
    body: `Hello ${host.fullName},\n\n${visitor.fullName} has arrived at ${gate.gateName} (${loc.locationName}) without a prior invitation and is waiting for your approval.\n\nReference: ${inv.referenceId}\nPurpose: ${data.purpose || '-'}\n\nOpen EntryMate → Approvals to approve (the guard can then check them in) or reject.\n\n— EntryMate`, referenceId: inv.referenceId,
  });
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: host._id,
    createdBy: inv.createdBy,
    gateIds: [gate._id],
    includeGates: true,
    staffEvents: ['visitor:updated', 'approval:new'],
    gateEvents: ['gate:expected_updated'],
    payload: {
      action: 'walk_in_requested',
      title: 'Walk-in waiting at gate',
      message: `${visitor.fullName} arrived at ${gate.gateName} for ${host.fullName}`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor.fullName,
      gateId: gate._id,
      gateName: gate.gateName,
      status: 'pending_approval',
    },
  });
  res.status(201).json({
    success: true,
    message: 'Walk-in approval requested from host',
    data: {
      invitation: { _id: inv._id, referenceId: inv.referenceId, approvalStatus: inv.approvalStatus },
      visitor: { _id: visitor._id, fullName: visitor.fullName },
    },
  });
});

module.exports = { verifyOtp, verifyQr, checkIn, checkOut, manualCheckOut, staffCheckOut, clearStale, scanCheckout, currentVisitors, gateDashboard, expectedVisitors, gateHistory, createWalkIn };
