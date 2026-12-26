const { z } = require('zod');
const Company = require('../models/Company');
const User = require('../models/User');
const { isHrOrManager } = require('../models/User');
const { Location, Gate } = require('../models/LocationGate');
const { Visitor, VisitorInvitation, RegistrationLink, GatePass, ID_PROOF_TYPES } = require('../models/Visitor');
const { Notification } = require('../models/AuditNotification');
const { ApiError, asyncHandler, audit, paginate, cursorPaginateQuery, sendList, randomToken, hashWithPepper, sha256, escapeRegex, startOfDay, endOfDay, normalizePhone, requiredPhoneSchema } = require('../utils/helpers');
const { issueGatePass, invalidateGatePass } = require('../services/gatePassService');
const { sendEmail } = require('../services/notificationService');
const { emitScopedVisitorEvents, emitToRooms } = require('../services/realtimeService');
const { getCompanyOffice } = require('./companyController');
const { expirePastVisits, parseTimeMinutes } = require('../services/visitLifecycleService');

async function nextReferenceId(companyCode) {
  const year = new Date().getFullYear();
  const count = await VisitorInvitation.countDocuments({ referenceId: { $regex: `^EM-${year}-` } });
  return `EM-${year}-${String(count + 1).padStart(6, '0')}`;
}

async function findOrCreateVisitor(companyId, { fullName, email = '', phone, organization = '', vehicleNumber = '', photograph = '' }) {
  phone = normalizePhone(phone) || phone;
  let visitor = null;
  if (email) visitor = await Visitor.findOne({ companyId, email: email.toLowerCase() });
  if (!visitor) visitor = await Visitor.findOne({ companyId, phone });
  if (!visitor) visitor = await Visitor.create({ companyId, fullName, email: email.toLowerCase(), phone, organization, vehicleNumber, photograph });
  else {
    if (organization && !visitor.organization) visitor.organization = organization;
    if (vehicleNumber) visitor.vehicleNumber = vehicleNumber;
    if (photograph) visitor.photograph = photograph;
    await visitor.save();
  }
  return visitor;
}

async function assertLocationGate(companyId, locationId, gateId) {
  const loc = await Location.findOne({ _id: locationId, companyId });
  if (!loc) throw new ApiError(400, 'Location does not belong to your company', 'TENANT_MISMATCH');
  if (loc.activationStatus !== 'active') throw new ApiError(400, 'Selected location is not active', 'LOCATION_INACTIVE');
  const gate = await Gate.findOne({ _id: gateId, companyId, locationId });
  if (!gate) throw new ApiError(400, 'Gate does not belong to the selected location', 'GATE_LOCATION_MISMATCH');
  if (gate.status !== 'active') throw new ApiError(400, 'Selected gate is not active', 'GATE_INACTIVE');
  return { loc, gate };
}

function canInvite(req) {
  if (req.user.role === 'company_admin' || isHrOrManager(req.user.role)) return true;
  if (req.user.role === 'employee') {
    return req.user.canInviteVisitors !== false;
  }
  return false;
}

const PHOTO_DATA_RE = /^$|^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const invitationBody = z.object({
  visitorName: z.string({ required_error: 'Visitor name is required' }).trim().min(2, 'Visitor name must be at least 2 characters'),
  visitorEmail: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')),
  visitorPhone: requiredPhoneSchema(), visitorOrganization: z.string().optional().default(''),
  vehicleNumber: z.string().optional().default(''),
  photograph: z.string().max(450000).regex(PHOTO_DATA_RE, 'Invalid image format').optional().default(''),
  hostUserId: z.string().optional().default(''), locationId: z.string().optional(), gateId: z.string({ required_error: 'Please select a gate' }).trim().min(1, 'Please select a gate'),
  department: z.string().optional().default(''), purpose: z.string().optional().default(''),
  accompanyingCount: z.number().int().min(0, 'Accompanying guests cannot be less than 0').max(20, 'Accompanying guests cannot be more than 20').optional().default(0),
  accompanyingNames: z.array(z.string().trim().min(1).max(100)).max(20, 'Accompanying guests cannot be more than 20').optional().default([]),
  idProofType: z.enum(ID_PROOF_TYPES).optional().default(''),
  idProofLast4: z.string().trim().max(4).optional().default(''),
  assetsCarried: z.string().trim().max(200).optional().default(''),
  policyAccepted: z.boolean().optional().default(false),
  notes: z.string().optional().default(''),
  visitDate: z.string({ required_error: 'Please select a visit date' }).trim().min(1, 'Please select a visit date'),
  visitEndDate: z.string().optional().default(''),
  expectedArrival: z.string().optional().default(''), expectedDeparture: z.string().optional().default(''),
  approveImmediately: z.boolean().optional().default(false),
});

function normalizeVisitRange(data, { allowMultiDay = false } = {}) {
  const visitDate = new Date(data.visitDate);
  if (!data.visitDate || Number.isNaN(visitDate.getTime())) {
    throw new ApiError(400, 'Please select a valid visit date', 'INVALID_DATE');
  }
  let visitEndDate = null;
  let isMultiDay = false;
  if (data.visitEndDate) {
    visitEndDate = new Date(data.visitEndDate);
    if (Number.isNaN(visitEndDate.getTime())) {
      throw new ApiError(400, 'Please select a valid end date', 'INVALID_DATE');
    }
    if (endOfDay(visitEndDate) < startOfDay(visitDate)) {
      throw new ApiError(400, 'Visit end date must be on or after the start date', 'INVALID_DATE_RANGE');
    }
    const spanDays = Math.floor((startOfDay(visitEndDate) - startOfDay(visitDate)) / (24 * 3600 * 1000)) + 1;
    if (spanDays > 30) {
      throw new ApiError(400, 'Multi-day passes can span at most 30 days', 'INVALID_DATE_RANGE');
    }
    isMultiDay = endOfDay(visitEndDate) > endOfDay(visitDate);
  }
  if (isMultiDay && !allowMultiDay) {
    throw new ApiError(403, 'Only Company Admin or HR/Manager can create multi-day passes', 'FORBIDDEN');
  }
  if (startOfDay(visitDate) < startOfDay(new Date())) {
    throw new ApiError(400, 'Visit date cannot be in the past', 'INVALID_DATE');
  }
  const arrival = parseTimeMinutes(String(data.expectedArrival || '').trim().replace(/(:\d{2}):\d{2}(\s*(?:[AaPp][Mm]))?$/, '$1$2'));
  const departure = parseTimeMinutes(String(data.expectedDeparture || '').trim().replace(/(:\d{2}):\d{2}(\s*(?:[AaPp][Mm]))?$/, '$1$2'));
  if ((data.expectedArrival || '').trim() && arrival === null) {
    throw new ApiError(400, 'Please select a valid expected arrival time', 'INVALID_TIME');
  }
  if ((data.expectedDeparture || '').trim() && departure === null) {
    throw new ApiError(400, 'Please select a valid expected departure time', 'INVALID_TIME');
  }
  if (!isMultiDay && arrival !== null && departure !== null && departure <= arrival) {
    throw new ApiError(400, 'Expected departure time must be after expected arrival time', 'INVALID_TIME_RANGE');
  }
  return { visitDate, visitEndDate, isMultiDay };
}

async function buildInvitation(req, data, { source = 'manual', createdBy = null, registrationLinkId = null, forceStatus = null }) {
  const targetLocId = data.locationId || (await getCompanyOffice(req.companyId))._id.toString();
  const { loc, gate } = await assertLocationGate(req.companyId, targetLocId, data.gateId);
  const host = await User.findOne({ _id: data.hostUserId, companyId: req.companyId, status: { $ne: 'suspended' } });
  if (!host) throw new ApiError(400, 'Meeting host does not belong to your company', 'TENANT_MISMATCH');
  const allowMultiDay = ['company_admin', 'super_admin'].includes(req.user.role) || isHrOrManager(req.user.role);
  const { visitDate, visitEndDate, isMultiDay } = normalizeVisitRange(data, { allowMultiDay });
  const visitor = await findOrCreateVisitor(req.companyId, {
    fullName: data.visitorName, email: data.visitorEmail || '', phone: data.visitorPhone,
    organization: data.visitorOrganization || '', vehicleNumber: data.vehicleNumber || '', photograph: data.photograph || '',
  });
  if (visitor.isBlacklisted) throw new ApiError(403, 'This visitor is blacklisted by your company and cannot be invited.', 'BLACKLISTED');
  const company = await Company.findById(req.companyId);
  let status = forceStatus || 'pending_approval';
  if (forceStatus !== 'pending_approval' && (['company_admin', 'super_admin'].includes(req.user.role) || isHrOrManager(req.user.role) || req.user.role === 'employee')) {
    status = 'approved';
  }

  const invitation = await VisitorInvitation.create({
    companyId: req.companyId, visitorId: visitor._id, referenceId: await nextReferenceId(company.companyCode),
    hostUserId: host._id, locationId: loc._id, gateId: gate._id,
    department: data.department || host.department || '', purpose: data.purpose,
    accompanyingCount: data.accompanyingCount || 0,
    accompanyingNames: (data.accompanyingNames || []).slice(0, data.accompanyingCount || 0),
    idProofType: data.idProofType || '',
    idProofLast4: (data.idProofLast4 || '').toUpperCase(),
    assetsCarried: data.assetsCarried || '',
    policyAccepted: Boolean(data.policyAccepted),
    policyAcceptedAt: data.policyAccepted ? new Date() : null,
    notes: data.notes, visitDate, visitEndDate, isMultiDay,
    expectedArrival: data.expectedArrival, expectedDeparture: data.expectedDeparture,
    approvalStatus: status, invitationSource: source,
    createdBy: createdBy || req.user._id, registrationLinkId,
    approvedBy: status === 'approved' ? req.user._id : null,
    approvedAt: status === 'approved' ? new Date() : null,
  });
  return { invitation, visitor, host, loc, gate, company };
}

async function notifyNewRequest(invitation, visitor, host) {
  await sendEmail({
    companyId: invitation.companyId, recipient: host.email, type: 'visitor_approval_request',
    subject: `Visitor approval needed — ${visitor.fullName} (${invitation.referenceId})`,
    body: `Hello ${host.fullName},\n\nA visitor registration needs your approval:\nVisitor: ${visitor.fullName} (${visitor.phone})\nReference: ${invitation.referenceId}\nDate: ${new Date(invitation.visitDate).toDateString()} ${invitation.expectedArrival || ''}\nPurpose: ${invitation.purpose || '-'}\n\nOpen EntryMate → Approvals to approve or reject.\n\n— EntryMate`,
    referenceId: invitation.referenceId,
  });
}

async function afterApproval(invitation) {
  const visitor = await Visitor.findById(invitation.visitorId);
  const host = await User.findById(invitation.hostUserId);
  const loc = await Location.findById(invitation.locationId);
  const gate = await Gate.findById(invitation.gateId);
  const company = await Company.findById(invitation.companyId);

  if (invitation.invitationSource === 'walk_in') {
    if (host?.email) {
      await sendEmail({
        companyId: invitation.companyId, recipient: host.email, type: 'visitor_approved',
        subject: `Walk-in approved — ${visitor.fullName}`,
        body: `Hello ${host.fullName},\n\n${visitor.fullName} (${invitation.referenceId}) is approved for walk-in entry at ${gate?.gateName || 'the gate'}. The security guard has been notified to allow entry.\n\n— EntryMate`,
        referenceId: invitation.referenceId,
      });
    }
    return null;
  }

  const issued = await issueGatePass({ companyId: invitation.companyId, invitation, visitor, company, location: loc, gate, host });
  // host arrival-ready notification
  await sendEmail({
    companyId: invitation.companyId, recipient: host.email, type: 'visitor_approved',
    subject: `Visitor approved — ${visitor.fullName}`,
    body: `Hello ${host.fullName},\n\n${visitor.fullName} is approved for ${new Date(invitation.visitDate).toDateString()}. Reference ${invitation.referenceId}. Gate pass issued (OTP valid at the gate when the visitor arrives).\n\n— EntryMate`,
    referenceId: invitation.referenceId,
  });
  return issued;
}

// POST /visitors/invitations
const createInvitation = asyncHandler(async (req, res) => {
  if (!canInvite(req)) throw new ApiError(403, 'Your role is not permitted to invite visitors. Ask a Company Admin to enable employee invitations.', 'FORBIDDEN');
  if (req.user.role === 'employee') {
    const company = await Company.findById(req.companyId);
    if (company?.settings && company.settings.employeesCanInvite === false) throw new ApiError(403, 'Employee invitations are disabled by your Company Admin.', 'FORBIDDEN');
  }
  const data = invitationBody.parse(req.body);
  if (req.user.role === 'employee') {
    data.hostUserId = req.user._id.toString();
    data.department = req.user.department || '';
  } else if (!data.hostUserId) {
    throw new ApiError(400, 'Please select a meeting host', 'HOST_REQUIRED');
  }
  const source = req.user.role === 'employee' ? 'employee_invite' : 'manual';
  const built = await buildInvitation(req, data, { source });
  await audit(req, 'visitor.invitation_created', 'VisitorInvitation', built.invitation._id, { source, status: built.invitation.approvalStatus });
  let issued = null;
  if (built.invitation.approvalStatus === 'approved') issued = await afterApproval(built.invitation);
  else await notifyNewRequest(built.invitation, built.visitor, built.host);
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: built.invitation.hostUserId,
    createdBy: built.invitation.createdBy,
    gateIds: [built.gate._id],
    includeGates: built.invitation.approvalStatus === 'approved',
    staffEvents: built.invitation.approvalStatus === 'approved' ? ['visitor:updated'] : ['visitor:updated', 'approval:new'],
    gateEvents: built.invitation.approvalStatus === 'approved' ? ['gate:expected_updated'] : [],
    payload: {
      action: built.invitation.approvalStatus === 'approved' ? 'invitation_approved' : 'approval_requested',
      title: built.invitation.approvalStatus === 'approved' ? 'Invitation created' : 'Approval requested',
      message: `${built.visitor.fullName} (${built.invitation.referenceId})`,
      referenceId: built.invitation.referenceId,
      invitationId: built.invitation._id,
      visitorName: built.visitor.fullName,
      gateId: built.gate._id,
      gateName: built.gate.gateName,
      status: built.invitation.approvalStatus,
    },
  });
  res.status(201).json({
    success: true,
    data: {
      invitation: built.invitation, visitor: built.visitor,
      ...(issued ? { gatePass: { otp: issued.otp, qrToken: issued.qrToken, validUntil: issued.pass.validUntil, otpExpiresAt: issued.pass.otpExpiresAt } } : {}),
    },
  });
});

function isCompanyWideViewer(user) {
  return ['company_admin', 'super_admin'].includes(user?.role);
}

function ownVisitorScope(user) {
  if (isHrOrManager(user.role)) {
    return { $or: [{ hostUserId: user._id }, { createdBy: user._id }] };
  }
  return { hostUserId: user._id };
}

function canAccessInvitation(user, inv) {
  if (isCompanyWideViewer(user)) return true;
  const uid = user._id.toString();
  const hostId = (inv.hostUserId?._id || inv.hostUserId)?.toString();
  const createdById = (inv.createdBy?._id || inv.createdBy)?.toString();
  if (isHrOrManager(user.role)) return hostId === uid || createdById === uid;
  return hostId === uid;
}

// GET /visitors  (also invitations list) — only Company Admin sees all; staff see only their own
const listVisitors = asyncHandler(async (req, res) => {
  await expirePastVisits(req.companyId);
  const q = { companyId: req.companyId };
  const adminWide = isCompanyWideViewer(req.user);
  if (!adminWide) Object.assign(q, ownVisitorScope(req.user));
  if (req.query.status) q.approvalStatus = req.query.status;
  if (req.query.locationId) q.locationId = req.query.locationId;
  if (req.query.gateId) q.gateId = req.query.gateId;
  if (adminWide && req.query.department) q.department = req.query.department;
  if (adminWide && req.query.hostUserId) q.hostUserId = req.query.hostUserId;
  if (req.query.date) {
    const d = new Date(req.query.date);
    const ds = startOfDay(d); const de = endOfDay(d);
    q.visitDate = { $lte: de };
    q.$and = [...(q.$and || []), { $or: [{ visitEndDate: { $gte: ds } }, { visitEndDate: null, visitDate: { $gte: ds } }, { visitEndDate: { $exists: false }, visitDate: { $gte: ds } }] }];
  }
  if (req.query.from || req.query.to) {
    const from = req.query.from ? startOfDay(new Date(req.query.from)) : null;
    const to = req.query.to ? endOfDay(new Date(req.query.to)) : null;
    if (to) q.visitDate = { ...(q.visitDate || {}), $lte: to };
    if (from) q.$and = [...(q.$and || []), { $or: [{ visitEndDate: { $gte: from } }, { visitEndDate: null, visitDate: { $gte: from } }, { visitEndDate: { $exists: false }, visitDate: { $gte: from } }] }];
  }
  if (req.query.search) {
    const escaped = escapeRegex(String(req.query.search).trim());
    const visitors = await Visitor.find({
      companyId: req.companyId,
      $or: [
        { fullName: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped } },
        { email: { $regex: escaped, $options: 'i' } },
      ],
    }).select('_id').lean();
    const searchOr = [{ visitorId: { $in: visitors.map((v) => v._id) } }, { referenceId: { $regex: escaped, $options: 'i' } }];
    if (q.$or) {
      q.$and = [{ $or: q.$or }, { $or: searchOr }];
      delete q.$or;
    } else {
      q.$or = searchOr;
    }
  }
  const { VisitorLog } = require('../models/Visitor');
  const attachVisitorMeta = async (items) => {
    const invIds = items.map((inv) => inv._id);
    if (!invIds.length) return [];
    const [passes, logs] = await Promise.all([
      GatePass.find({ visitorInvitationId: { $in: invIds } }).select('visitorInvitationId status validUntil otpExpiresAt usedAt').lean(),
      VisitorLog.find({ visitorInvitationId: { $in: invIds } }).sort({ checkInTime: -1 }).lean(),
    ]);
    const passByInv = new Map(passes.map((p) => [String(p.visitorInvitationId), p]));
    const logByInv = new Map();
    const countByInv = new Map();
    for (const l of logs) {
      const k = String(l.visitorInvitationId);
      if (!logByInv.has(k)) logByInv.set(k, l);
      countByInv.set(k, (countByInv.get(k) || 0) + 1);
    }
    return items.map((inv) => {
      const k = String(inv._id);
      return {
        ...inv,
        gatePass: passByInv.get(k) || null,
        log: logByInv.get(k) || null,
        logCount: countByInv.get(k) || 0,
      };
    });
  };
  if (req.query.cursor !== undefined) {
    const result = await cursorPaginateQuery(VisitorInvitation, q, {
      cursor: req.query.cursor,
      limit: req.query.limit,
      sortField: 'visitDate',
      sortOrder: -1,
      populate: [
        'visitorId',
        ['hostUserId', 'fullName email phone department'],
        ['locationId', 'locationName locationId'],
        ['gateId', 'gateName gateId gateType'],
        ['approvedBy', 'fullName'],
      ],
    });
    const data = await attachVisitorMeta(result.items);
    return sendList(res, data, result.meta);
  }
  const total = await VisitorInvitation.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const items = await VisitorInvitation.find(q).sort({ visitDate: -1, createdAt: -1 }).skip(skip).limit(limit)
    .populate('visitorId').populate('hostUserId', 'fullName email phone department')
    .populate('locationId', 'locationName locationId').populate('gateId', 'gateName gateId gateType')
    .populate('approvedBy', 'fullName').lean();
  const data = await attachVisitorMeta(items);
  sendList(res, data, { page, limit, total, totalPages });
});

const getVisitor = asyncHandler(async (req, res) => {
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId })
    .populate('visitorId').populate('hostUserId', 'fullName email phone department designation')
    .populate('locationId').populate('gateId').populate('approvedBy', 'fullName').lean();
  if (!inv) throw new ApiError(404, 'Visitor invitation not found');
  if (!canAccessInvitation(req.user, inv)) throw new ApiError(403, 'You can only view your own visitor records');
  const pass = await GatePass.findOne({ visitorInvitationId: inv._id }).lean();
  const { VisitorLog } = require('../models/Visitor');
  const visitLogs = await VisitorLog.find({ visitorInvitationId: inv._id }).sort({ checkInTime: -1 }).populate('checkedInBy', 'fullName').populate('checkedOutBy', 'fullName').populate('entryGateId', 'gateName').populate('exitGateId', 'gateName').lean();
  const log = visitLogs[0] || null;
  res.json({ success: true, data: { ...inv, gatePass: pass ? { status: pass.status, validUntil: pass.validUntil, otpExpiresAt: pass.otpExpiresAt, usedAt: pass.usedAt } : null, log, visitLogs, logCount: visitLogs.length } });
});

// Re-send / reveal pass to host (admin/hr/host only) — generates fresh OTP+QR
const regeneratePass = asyncHandler(async (req, res) => {
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  if (inv.invitationSource === 'walk_in') {
    throw new ApiError(400, 'Walk-in visitors do not use an OTP or QR gate pass. The guard can admit them directly once approved.', 'WALK_IN_NO_PASS');
  }
  if (inv.approvalStatus !== 'approved') throw new ApiError(400, 'Only approved invitations can issue a gate pass');
  if (!canAccessInvitation(req.user, inv)) throw new ApiError(403, 'You can only reissue passes for your own invitations');
  const issued = await afterApproval(inv);
  await audit(req, 'gatepass.regenerated', 'GatePass', issued.pass._id, { referenceId: inv.referenceId });
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    staffEvents: ['visitor:updated'],
    payload: { action: 'pass_reissued', referenceId: inv.referenceId, invitationId: inv._id },
  });
  res.json({ success: true, data: { otp: issued.otp, qrToken: issued.qrToken, validUntil: issued.pass.validUntil, otpExpiresAt: issued.pass.otpExpiresAt, referenceId: inv.referenceId } });
});

// Reschedule / change gate for a pending or approved visit
const rescheduleInvitation = asyncHandler(async (req, res) => {
  const data = z.object({
    visitDate: z.string({ required_error: 'Please select a visit date' }).trim().min(1, 'Please select a visit date'),
    visitEndDate: z.string().optional().default(''),
    expectedArrival: z.string().trim().optional().default(''),
    expectedDeparture: z.string().trim().optional().default(''),
    gateId: z.string().optional(),
  }).parse(req.body || {});
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  if (!canAccessInvitation(req.user, inv)) {
    throw new ApiError(403, 'You can only reschedule your own invitations');
  }
  if (!['pending_approval', 'approved'].includes(inv.approvalStatus)) {
    throw new ApiError(400, `This visit is ${inv.approvalStatus.replace(/_/g, ' ')} and cannot be rescheduled`);
  }
  const allowMultiDay = ['company_admin', 'super_admin'].includes(req.user.role) || isHrOrManager(req.user.role);
  const { visitDate, visitEndDate, isMultiDay } = normalizeVisitRange(data, { allowMultiDay });
  const targetGateId = data.gateId || inv.gateId;
  const { gate } = await assertLocationGate(req.companyId, inv.locationId, targetGateId);
  const previousGateId = inv.gateId;
  inv.visitDate = visitDate;
  inv.visitEndDate = visitEndDate;
  inv.isMultiDay = isMultiDay;
  inv.expectedArrival = data.expectedArrival;
  inv.expectedDeparture = data.expectedDeparture;
  inv.gateId = gate._id;
  await inv.save();

  let issued = null;
  if (inv.approvalStatus === 'approved' && inv.invitationSource !== 'walk_in') {
    issued = await afterApproval(inv);
  }
  const visitor = await Visitor.findById(inv.visitorId).select('fullName').lean();
  await audit(req, 'visitor.rescheduled', 'VisitorInvitation', inv._id, {
    referenceId: inv.referenceId,
    visitDate: inv.visitDate,
    visitEndDate: inv.visitEndDate,
    isMultiDay: inv.isMultiDay,
    gateId: inv.gateId,
    previousGateId,
  });
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [previousGateId, inv.gateId],
    includeGates: true,
    staffEvents: ['visitor:updated'],
    gateEvents: ['gate:expected_updated'],
    payload: {
      action: 'rescheduled',
      title: 'Visit rescheduled',
      message: `${visitor?.fullName || inv.referenceId} rescheduled to ${visitDate.toDateString()}`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      gateId: inv.gateId,
      visitDate: inv.visitDate,
      visitEndDate: inv.visitEndDate,
      isMultiDay: inv.isMultiDay,
      status: inv.approvalStatus,
    },
  });
  res.json({
    success: true,
    message: 'Visit rescheduled',
    data: {
      invitation: inv,
      ...(issued ? { gatePass: { otp: issued.otp, qrToken: issued.qrToken, validUntil: issued.pass.validUntil, otpExpiresAt: issued.pass.otpExpiresAt } } : {}),
    },
  });
});

const cancelInvitation = asyncHandler(async (req, res) => {
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Invitation not found');
  if (['checked_in', 'checked_out'].includes(inv.approvalStatus)) throw new ApiError(400, 'This visitor is already inside / completed. Use check-out instead.');
  if (!canAccessInvitation(req.user, inv)) {
    throw new ApiError(403, 'Only the host or Company Admin can cancel this invitation');
  }
  inv.approvalStatus = 'cancelled';
  await inv.save();
  await invalidateGatePass(inv._id);
  await audit(req, 'visitor.invitation_cancelled', 'VisitorInvitation', inv._id);
  const visitor = await Visitor.findById(inv.visitorId);
  if (visitor?.email) {
    await sendEmail({ companyId: req.companyId, recipient: visitor.email, type: 'invitation_cancelled', subject: `Visit cancelled — ${inv.referenceId}`, body: `Hello ${visitor.fullName},\n\nYour visit (${inv.referenceId}) scheduled for ${new Date(inv.visitDate).toDateString()} has been cancelled. Your gate pass is no longer valid.\nPlease contact your host to reschedule.\n\n— EntryMate`, referenceId: inv.referenceId });
  }
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [inv.gateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'approval:decided'],
    gateEvents: ['gate:expected_updated'],
    payload: {
      action: 'invitation_cancelled',
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      gateId: inv.gateId,
      status: 'cancelled',
    },
  });
  res.json({ success: true, data: inv });
});

// ---------- Registration links ----------
const createLink = asyncHandler(async (req, res) => {
  if (!canInvite(req)) throw new ApiError(403, 'Your role cannot generate registration links');
  const data = z.object({
    linkName: z.string().optional().default(''),
    locationId: z.string().optional(),
    gateId: z.string().optional().default(''),
    assignedApprover: z.string().optional().default(''),
    hostUserId: z.string().optional().default(''),
    department: z.string().optional().default(''), expiresInDays: z.number().min(1, 'Link expiry must be at least 1 day').max(90, 'Link expiry cannot be more than 90 days').optional().default(7),
    maxSubmissions: z.number().int().min(1, 'Max submissions must be at least 1').max(1000, 'Max submissions cannot be more than 1000').optional().default(1),
  }).parse(req.body);
  const loc = data.locationId
    ? await Location.findOne({ _id: data.locationId, companyId: req.companyId })
    : await getCompanyOffice(req.companyId);
  if (!loc) throw new ApiError(400, 'Office does not belong to your company', 'TENANT_MISMATCH');
  if (loc.activationStatus !== 'active') throw new ApiError(400, 'Registration links can only be created for an active office', 'LOCATION_INACTIVE');
  let gate = null;
  if (data.gateId) {
    gate = await Gate.findOne({ _id: data.gateId, companyId: req.companyId, locationId: loc._id });
    if (!gate) throw new ApiError(400, 'Gate does not belong to the selected office', 'GATE_LOCATION_MISMATCH');
    if (gate.status !== 'active') throw new ApiError(400, 'Selected gate is not active', 'GATE_INACTIVE');
  }
  const isEmployee = req.user.role === 'employee';
  const approverId = isEmployee ? req.user._id.toString() : data.assignedApprover;
  if (!approverId) throw new ApiError(400, 'Assigned approver is required', 'APPROVER_REQUIRED');
  const approver = await User.findOne({ _id: approverId, companyId: req.companyId, status: { $ne: 'suspended' } });
  if (!approver) throw new ApiError(400, 'Assigned approver does not belong to your company', 'TENANT_MISMATCH');
  const hostId = isEmployee ? req.user._id.toString() : (data.hostUserId || approver._id.toString());
  const host = hostId === approver._id.toString()
    ? approver
    : await User.findOne({ _id: hostId, companyId: req.companyId, status: { $ne: 'suspended' } });
  if (!host) throw new ApiError(400, 'Meeting host does not belong to your company', 'TENANT_MISMATCH');
  const department = isEmployee ? (req.user.department || '') : (data.department || host.department || '');
  const rawToken = randomToken(32);
  const link = await RegistrationLink.create({
    companyId: req.companyId, locationId: loc._id, gateId: gate?._id || null, linkName: data.linkName,
    createdBy: req.user._id, assignedApprover: approver._id,
    hostUserId: host._id, department,
    tokenHash: sha256(rawToken), expiresAt: new Date(Date.now() + data.expiresInDays * 24 * 3600 * 1000),
    maxSubmissions: data.maxSubmissions, submissionCount: 0, status: 'active',
  });
  await audit(req, 'registration_link.created', 'RegistrationLink', link._id);
  emitToRooms([
    `company:${req.companyId}:admins`,
    `user:${req.companyId}:${link.createdBy}`,
    `user:${req.companyId}:${link.assignedApprover}`,
    `user:${req.companyId}:${link.hostUserId}`,
  ], 'registration_link:updated', { action: 'created', linkId: link._id });
  res.status(201).json({
    success: true,
    data: {
      ...link.toObject(), token: rawToken,
      url: `${process.env.FRONTEND_URL || 'http://localhost:5173'}/register-visitor.html?token=${rawToken}`,
    },
  });
});

const listLinks = asyncHandler(async (req, res) => {
  const { approver, createdDate } = z.object({
    approver: z.string().trim().max(100).optional(),
    createdDate: z.string().date().optional(),
  }).parse(req.query);
  const q = { companyId: req.companyId };
  if (!isCompanyWideViewer(req.user)) q.$or = [{ createdBy: req.user._id }, { assignedApprover: req.user._id }, { hostUserId: req.user._id }];
  if (approver) {
    const escaped = approver.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = await User.find({ companyId: req.companyId, fullName: { $regex: escaped, $options: 'i' } }).select('_id').lean();
    q.assignedApprover = { $in: matches.map((u) => u._id) };
  }
  if (createdDate) {
    const start = new Date(createdDate + 'T00:00:00.000Z');
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    q.createdAt = { $gte: start, $lt: end };
  }
  const total = await RegistrationLink.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const links = await RegistrationLink.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
    .populate('locationId', 'locationName').populate('gateId', 'gateName').populate('assignedApprover', 'fullName').populate('createdBy', 'fullName').lean()
    .then((rows) => rows.map((r) => {
      const status = r.status === 'active' && new Date(r.expiresAt) < new Date() ? 'expired' : (r.submissionCount >= r.maxSubmissions && r.status === 'active' ? 'exhausted' : r.status);
      return { ...r, effectiveStatus: status };
    }));
  sendList(res, links, { page, limit, total, totalPages });
});

const linkSubmissions = asyncHandler(async (req, res) => {
  const linkQuery = { _id: req.params.id, companyId: req.companyId };
  if (!isCompanyWideViewer(req.user)) linkQuery.$or = [{ createdBy: req.user._id }, { assignedApprover: req.user._id }, { hostUserId: req.user._id }];
  const link = await RegistrationLink.findOne(linkQuery)
    .populate('assignedApprover', 'fullName')
    .populate('locationId', 'locationName')
    .populate('gateId', 'gateName')
    .populate('createdBy', 'fullName')
    .select('linkName assignedApprover locationId gateId createdBy createdAt expiresAt maxSubmissions submissionCount status')
    .lean();
  if (!link) throw new ApiError(404, 'Registration link not found');
  const q = { companyId: req.companyId, registrationLinkId: link._id };
  const total = await VisitorInvitation.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const submissions = await VisitorInvitation.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
    .select('visitorId referenceId hostUserId locationId gateId department accompanyingCount accompanyingNames idProofType idProofLast4 assetsCarried policyAccepted policyAcceptedAt purpose notes visitDate expectedArrival expectedDeparture approvalStatus createdAt approvedAt rejectionReason')
    .populate('visitorId', 'fullName email phone organization vehicleNumber photograph')
    .populate('hostUserId', 'fullName')
    .populate('locationId', 'locationName')
    .populate('gateId', 'gateName')
    .lean();
  res.json({ success: true, data: { link, submissions }, meta: { page, limit, total, totalPages } });
});

const updateLink = asyncHandler(async (req, res) => {
  const q = { _id: req.params.id, companyId: req.companyId };
  if (!isCompanyWideViewer(req.user)) {
    q.$or = [{ createdBy: req.user._id }, { assignedApprover: req.user._id }, { hostUserId: req.user._id }];
  }
  const link = await RegistrationLink.findOne(q);
  if (!link) throw new ApiError(404, 'Registration link not found');
  const data = z.object({ status: z.enum(['active', 'inactive']).optional(), linkName: z.string().optional(), assignedApprover: z.string().optional(), expiresAt: z.string().optional() }).parse(req.body);
  if (!isCompanyWideViewer(req.user)) delete data.assignedApprover;
  Object.assign(link, data);
  if (data.expiresAt) link.expiresAt = new Date(data.expiresAt);
  await link.save();
  await audit(req, 'registration_link.updated', 'RegistrationLink', link._id, data);
  emitToRooms([
    `company:${req.companyId}:admins`,
    `user:${req.companyId}:${link.createdBy}`,
    `user:${req.companyId}:${link.assignedApprover}`,
    `user:${req.companyId}:${link.hostUserId}`,
  ], 'registration_link:updated', { action: 'updated', linkId: link._id });
  res.json({ success: true, data: link });
});
const deleteLink = asyncHandler(async (req, res) => {
  const q = { _id: req.params.id, companyId: req.companyId };
  if (!isCompanyWideViewer(req.user)) {
    q.$or = [{ createdBy: req.user._id }, { assignedApprover: req.user._id }, { hostUserId: req.user._id }];
  }
  const existing = await RegistrationLink.findOneAndUpdate(q, { status: 'inactive' }, { new: true });
  if (!existing) throw new ApiError(404, 'Registration link not found');
  await audit(req, 'registration_link.revoked', 'RegistrationLink', existing._id);
  emitToRooms([
    `company:${req.companyId}:admins`,
    `user:${req.companyId}:${existing.createdBy}`,
    `user:${req.companyId}:${existing.assignedApprover}`,
    `user:${req.companyId}:${existing.hostUserId}`,
  ], 'registration_link:updated', { action: 'revoked', linkId: existing._id });
  res.json({ success: true, message: 'Registration link revoked', data: existing });
});

// ---------- Public visitor registration ----------
// GET /public/registration/:token — validates token hash, expiry, active attestation, rate-limited at route
const getPublicLink = asyncHandler(async (req, res) => {
  const link = await RegistrationLink.findOne({ tokenHash: sha256(req.params.token) })
    .populate('locationId', 'locationName city activationStatus')
    .populate('gateId', 'gateName status')
    .populate('hostUserId', 'fullName department')
    .populate('companyId', 'companyName');
  if (!link) throw new ApiError(404, 'This registration link is invalid', 'INVALID_LINK');
  if (link.status !== 'active') throw new ApiError(410, 'This registration link is no longer active', 'LINK_INACTIVE');
  if (new Date(link.expiresAt) < new Date()) throw new ApiError(410, 'This registration link has expired', 'LINK_EXPIRED');
  if (link.submissionCount >= link.maxSubmissions) throw new ApiError(410, 'This registration link has reached its submission limit', 'LINK_EXHAUSTED');
  if (link.locationId?.activationStatus !== 'active') throw new ApiError(410, 'This location is not currently accepting visitors', 'LOCATION_INACTIVE');
  res.json({
    success: true,
    data: {
      companyName: link.companyId?.companyName, locationName: link.locationId?.locationName,
      city: link.locationId?.city, gateName: link.gateId?.status === 'active' ? link.gateId.gateName : '',
      hostName: link.hostUserId?.fullName || '',
      department: link.department || link.hostUserId?.department || '',
      expiresAt: link.expiresAt,
    },
  });
});

const submitPublic = asyncHandler(async (req, res) => {
  const link = await RegistrationLink.findOne({ tokenHash: sha256(req.params.token) });
  if (!link || link.status !== 'active') throw new ApiError(410, 'This registration link is invalid or inactive', 'LINK_INACTIVE');
  if (new Date(link.expiresAt) < new Date()) throw new ApiError(410, 'This registration link has expired', 'LINK_EXPIRED');
  if (link.submissionCount >= link.maxSubmissions) throw new ApiError(410, 'This registration link has reached its submission limit', 'LINK_EXHAUSTED');
  const data = z.object({
    visitorName: z.string({ required_error: 'Visitor name is required' }).trim().min(2, 'Visitor name must be at least 2 characters'),
    visitorEmail: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address'),
    visitorPhone: requiredPhoneSchema(),
    visitorOrganization: z.string().trim().optional().default(''),
    vehicleNumber: z.string().trim().optional().default(''),
    photograph: z.string().max(450000).regex(PHOTO_DATA_RE, 'Invalid image format').optional().default(''),
    accompanyingCount: z.coerce.number().int().min(0, 'Accompanying guests cannot be less than 0').max(20, 'Accompanying guests cannot be more than 20').optional().default(0),
    accompanyingNames: z.array(z.string().trim().max(100)).max(20, 'Accompanying guests cannot be more than 20').optional().default([]),
    idProofType: z.enum(ID_PROOF_TYPES).optional().default(''),
    idProofLast4: z.string().trim().max(4).regex(/^[A-Za-z0-9]{0,4}$/, 'Enter only the last 4 alphanumeric characters').optional().default(''),
    assetsCarried: z.string().trim().max(200).optional().default(''),
    policyAccepted: z.boolean().optional().default(false),
    purpose: z.string({ required_error: 'Please enter the purpose of your visit' }).trim().min(2, 'Please enter the purpose of your visit'),
    visitDate: z.string({ required_error: 'Please select a visit date' }).trim().min(1, 'Please select a visit date'),
    expectedArrival: z.string().trim().optional().default(''),
    expectedDeparture: z.string().trim().optional().default(''),
  }).parse(req.body);

  const guestNames = (data.accompanyingNames || []).slice(0, data.accompanyingCount).map((n) => n.trim()).filter(Boolean);
  if (data.accompanyingCount > 0 && guestNames.length < data.accompanyingCount) {
    throw new ApiError(400, 'Please enter the full name of each accompanying guest.', 'MISSING_GUEST_NAMES');
  }

  // atomic increment guard against race on shared links
  const claimed = await RegistrationLink.findOneAndUpdate(
    { _id: link._id, status: 'active', $expr: { $lt: ['$submissionCount', '$maxSubmissions'] } },
    { $inc: { submissionCount: 1 } }, { new: true }
  );
  if (!claimed) throw new ApiError(410, 'This registration link has reached its submission limit', 'LINK_EXHAUSTED');

  // Gate: use the link's configured active gate if set, else fall back to first active gate of the location
  let gate = link.gateId
    ? await Gate.findOne({ _id: link.gateId, companyId: link.companyId, locationId: link.locationId, status: 'active' })
    : null;
  if (!gate) {
    gate = await Gate.findOne({ companyId: link.companyId, locationId: link.locationId, status: 'active' }).sort({ createdAt: 1 });
  }
  if (!gate) throw new ApiError(400, 'No active gate is configured for this location yet. Please contact the company.', 'NO_GATE');

  // Simulate req.user as approver for buildInvitation's permission checks by constructing manually:
  const approver = await User.findById(link.assignedApprover);
  const fakeReq = { companyId: link.companyId.toString(), user: approver, ip: req.ip };
  const built = await buildInvitation(fakeReq, {
    visitorName: data.visitorName, visitorEmail: data.visitorEmail, visitorPhone: data.visitorPhone,
    visitorOrganization: data.visitorOrganization, vehicleNumber: data.vehicleNumber,
    photograph: data.photograph,
    accompanyingCount: data.accompanyingCount, accompanyingNames: guestNames,
    idProofType: data.idProofType, idProofLast4: data.idProofLast4,
    assetsCarried: data.assetsCarried, policyAccepted: data.policyAccepted,
    hostUserId: (link.hostUserId || link.assignedApprover).toString(),
    locationId: link.locationId.toString(), gateId: gate._id.toString(),
    department: link.department, purpose: data.purpose,
    visitDate: data.visitDate, expectedArrival: data.expectedArrival, expectedDeparture: data.expectedDeparture,
    approveImmediately: false,
  }, { source: 'self_registration', createdBy: approver._id, registrationLinkId: link._id, forceStatus: 'pending_approval' });

  await audit(fakeReq, 'visitor.self_registration_submitted', 'VisitorInvitation', built.invitation._id, { linkId: link._id });
  await notifyNewRequest(built.invitation, built.visitor, approver);
  if (data.visitorEmail) {
    await sendEmail({
      companyId: link.companyId, recipient: data.visitorEmail, type: 'registration_received',
      subject: 'Registration received — EntryMate',
      body: `Hello ${data.visitorName},\n\nYour visitor registration (${built.invitation.referenceId}) for ${new Date(data.visitDate).toDateString()} has been received and is awaiting approval.\nYou will receive your OTP and QR gate pass by email once approved.\n\n— EntryMate`, referenceId: built.invitation.referenceId,
    });
  }
  emitScopedVisitorEvents({
    companyId: link.companyId,
    hostUserId: built.invitation.hostUserId,
    createdBy: built.invitation.createdBy,
    approverId: approver._id,
    staffEvents: ['visitor:updated', 'approval:new', 'registration_link:updated'],
    payload: {
      action: 'self_registration',
      title: 'New self-registration',
      message: `${built.visitor.fullName} submitted registration (${built.invitation.referenceId})`,
      referenceId: built.invitation.referenceId,
      invitationId: built.invitation._id,
      linkId: link._id,
      visitorName: built.visitor.fullName,
      status: 'pending_approval',
    },
  });
  res.status(201).json({
    success: true, message: 'Registration submitted. You will receive your gate pass once approved.',
    data: { referenceId: built.invitation.referenceId, status: built.invitation.approvalStatus, visitDate: built.invitation.visitDate },
  });
});

// ---------- Approvals ----------
const listPending = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId, approvalStatus: 'pending_approval' };
  if (!isCompanyWideViewer(req.user)) Object.assign(q, ownVisitorScope(req.user));
  const total = await VisitorInvitation.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const items = await VisitorInvitation.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
    .populate('visitorId').populate('hostUserId', 'fullName email phone department')
    .populate('locationId', 'locationName').populate('gateId', 'gateName gateId').lean();
  sendList(res, items, { page, limit, total, totalPages });
});

function assertCanApprove(req, inv) {
  if (!canAccessInvitation(req.user, inv)) {
    throw new ApiError(403, 'Only the meeting host or Company Admin can approve this request');
  }
  if (inv.approvalStatus !== 'pending_approval') throw new ApiError(400, `This request is ${inv.approvalStatus.replace(/_/g, ' ')} and cannot be ${inv.approvalStatus === 'rejected' ? 'approved' : 'actioned'} now`);
}

const approve = asyncHandler(async (req, res) => {
  const { gateId, hostUserId } = z.object({ gateId: z.string().optional(), hostUserId: z.string().optional() }).parse(req.body || {});
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Request not found');
  assertCanApprove(req, inv);
  if (hostUserId) {
    const canReassignHost = ['company_admin', 'super_admin'].includes(req.user.role) || isHrOrManager(req.user.role);
    if (!canReassignHost) {
      throw new ApiError(403, 'Only a Company Admin, HR or Manager can reassign the meeting host', 'FORBIDDEN');
    }
    const host = await User.findOne({
      _id: hostUserId,
      companyId: req.companyId,
      status: { $in: ['active', 'invited'] },
    });
    if (!host) throw new ApiError(400, 'Selected host is not an active user of your company', 'TENANT_MISMATCH');
    inv.hostUserId = host._id;
    inv.department = host.department || '';
  }
  if (gateId) {
    const gate = await Gate.findOne({ _id: gateId, companyId: req.companyId, locationId: inv.locationId });
    if (!gate) throw new ApiError(400, 'Gate does not belong to the visit office', 'GATE_LOCATION_MISMATCH');
    if (gate.status !== 'active') throw new ApiError(400, 'Selected gate is not active', 'GATE_INACTIVE');
    inv.gateId = gate._id;
  }
  inv.approvalStatus = 'approved';
  inv.approvedBy = req.user._id;
  inv.approvedAt = new Date();
  await inv.save();
  const issued = await afterApproval(inv);
  const visitor = await Visitor.findById(inv.visitorId).select('fullName').lean();
  await audit(req, 'visitor.approved', 'VisitorInvitation', inv._id, { referenceId: inv.referenceId, gateId: inv.gateId, source: inv.invitationSource });
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [inv.gateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'approval:decided'],
    gateEvents: ['gate:expected_updated', 'approval:decided'],
    payload: {
      action: 'approved',
      title: inv.invitationSource === 'walk_in' ? 'Walk-in approved' : 'Visit approved',
      message: inv.invitationSource === 'walk_in'
        ? `${visitor?.fullName || inv.referenceId} approved — guard can allow entry`
        : `${visitor?.fullName || inv.referenceId} approved for entry`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      invitationSource: inv.invitationSource,
      gateId: inv.gateId,
      status: 'approved',
    },
  });
  res.json({
    success: true,
    data: {
      invitation: inv,
      gatePass: issued ? { otp: issued.otp, qrToken: issued.qrToken, validUntil: issued.pass.validUntil, otpExpiresAt: issued.pass.otpExpiresAt } : null,
    },
  });
});

const reject = asyncHandler(async (req, res) => {
  const { reason = '' } = z.object({ reason: z.string().optional().default('') }).parse(req.body || {});
  const inv = await VisitorInvitation.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!inv) throw new ApiError(404, 'Request not found');
  assertCanApprove(req, inv);
  inv.approvalStatus = 'rejected';
  inv.rejectionReason = reason;
  inv.approvedBy = req.user._id;
  await inv.save();
  await invalidateGatePass(inv._id);
  await audit(req, 'visitor.rejected', 'VisitorInvitation', inv._id, { reason });
  const visitor = await Visitor.findById(inv.visitorId);
  if (visitor?.email) {
    await sendEmail({
      companyId: req.companyId, recipient: visitor.email, type: 'registration_rejected',
      subject: `Visit request update — ${inv.referenceId}`,
      body: `Hello ${visitor.fullName},\n\nYour visit request for ${new Date(inv.visitDate).toDateString()} (${inv.referenceId}) was not approved.${reason ? `\nReason: ${reason}\n` : '\n'}Please contact your host to reschedule.\n\n— EntryMate`, referenceId: inv.referenceId,
    });
  }
  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: inv.hostUserId,
    createdBy: inv.createdBy,
    gateIds: [inv.gateId],
    includeGates: true,
    staffEvents: ['visitor:updated', 'approval:decided'],
    gateEvents: ['gate:expected_updated', 'approval:decided'],
    payload: {
      action: 'rejected',
      title: inv.invitationSource === 'walk_in' ? 'Walk-in rejected' : 'Visit rejected',
      message: `${visitor?.fullName || inv.referenceId} was rejected${reason ? ` (${reason})` : ''}`,
      referenceId: inv.referenceId,
      invitationId: inv._id,
      visitorName: visitor?.fullName || '',
      invitationSource: inv.invitationSource,
      rejectionReason: reason,
      gateId: inv.gateId,
      status: 'rejected',
    },
  });
  res.json({ success: true, data: inv });
});

// Blacklist toggle
const setBlacklist = asyncHandler(async (req, res) => {
  const { blacklisted, reason = '' } = z.object({ blacklisted: z.boolean(), reason: z.string().optional() }).parse(req.body);
  const visitor = await Visitor.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!visitor) throw new ApiError(404, 'Visitor not found');
  visitor.isBlacklisted = blacklisted;
  visitor.blacklistReason = blacklisted ? reason : '';
  await visitor.save();
  await audit(req, blacklisted ? 'visitor.blacklisted' : 'visitor.unblacklisted', 'Visitor', visitor._id);
  res.json({ success: true, data: visitor });
});

const bulkImportInvitations = asyncHandler(async (req, res) => {
  const bulkRowSchema = z.object({
    visitorName: z.string({ required_error: 'Visitor name is required' }).trim().min(2, 'Visitor name must be at least 2 characters'),
    visitorPhone: requiredPhoneSchema(),
    visitorEmail: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')).default(''),
    visitorOrganization: z.string().trim().optional().default(''),
    vehicleNumber: z.string().trim().optional().default(''),
    purpose: z.string().trim().optional().default(''),
    visitDate: z.string({ required_error: 'Visit date is required' }).trim().min(1, 'Visit date is required'),
    visitEndDate: z.string().trim().optional().default(''),
    expectedArrival: z.string().trim().optional().default(''),
    expectedDeparture: z.string().trim().optional().default(''),
    hostEmail: z.string().trim().email().optional().or(z.literal('')).default(''),
    hostUserId: z.string().trim().optional().default(''),
    gateName: z.string().trim().optional().default(''),
    gateId: z.string().trim().optional().default(''),
    department: z.string().trim().optional().default(''),
  });
  const body = z.object({
    rows: z.array(z.any()).min(1).max(100),
    gateId: z.string().optional().default(''),
    locationId: z.string().optional().default(''),
    approveImmediately: z.boolean().optional().default(false),
  }).parse(req.body);

  const defaultLocationId = body.locationId || (await getCompanyOffice(req.companyId))._id.toString();
  const defaultGateId = body.gateId || '';
  const created = [];
  const errors = [];

  for (let i = 0; i < body.rows.length; i++) {
    const rawRow = body.rows[i] && typeof body.rows[i] === 'object' ? body.rows[i] : {};
    const rowNum = i + 2; // header is row 1
    try {
      let row;
      try {
        row = bulkRowSchema.parse(rawRow);
      } catch (err) {
        const issue = err?.issues?.[0];
        const labels = { visitorPhone: 'Mobile number', visitorName: 'Visitor name', visitorEmail: 'Email', visitDate: 'Visit date' };
        const field = issue?.path?.[0] ? `${labels[issue.path[0]] || issue.path[0]}: ` : '';
        throw new ApiError(400, `${field}${issue?.message || 'Invalid row data'}`, 'INVALID_ROW');
      }
      // resolve host
      let host = null;
      if (row.hostUserId) {
        host = await User.findOne({ _id: row.hostUserId, companyId: req.companyId, status: { $ne: 'suspended' } });
      } else if (row.hostEmail) {
        host = await User.findOne({ email: row.hostEmail.toLowerCase(), companyId: req.companyId, status: { $ne: 'suspended' } });
      } else {
        throw new ApiError(400, 'hostEmail or hostUserId is required');
      }
      if (!host) throw new ApiError(400, 'Host not found in your company');

      // resolve gate
      let gateId = row.gateId || defaultGateId;
      if (!gateId && row.gateName) {
        const gate = await Gate.findOne({ companyId: req.companyId, locationId: defaultLocationId, gateName: { $regex: `^${row.gateName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }, status: 'active' });
        if (!gate) throw new ApiError(400, `Gate "${row.gateName}" not found`);
        gateId = gate._id.toString();
      }
      if (!gateId) throw new ApiError(400, 'gateId/gateName is required (or provide default gateId)');

      const built = await buildInvitation(req, {
        visitorName: row.visitorName,
        visitorEmail: row.visitorEmail || '',
        visitorPhone: row.visitorPhone,
        visitorOrganization: row.visitorOrganization || '',
        vehicleNumber: row.vehicleNumber || '',
        photograph: '',
        hostUserId: host._id.toString(),
        locationId: defaultLocationId,
        gateId,
        department: row.department || host.department || '',
        purpose: row.purpose || '',
        accompanyingCount: 0,
        accompanyingNames: [],
        idProofType: '',
        idProofLast4: '',
        assetsCarried: '',
        policyAccepted: false,
        notes: '',
        visitDate: row.visitDate,
        visitEndDate: row.visitEndDate || '',
        expectedArrival: row.expectedArrival || '',
        expectedDeparture: row.expectedDeparture || '',
        approveImmediately: body.approveImmediately,
      }, { source: 'manual', createdBy: req.user._id, forceStatus: body.approveImmediately ? null : 'pending_approval' });

      if (built.invitation.approvalStatus === 'approved') {
        await afterApproval(built.invitation);
      } else {
        await notifyNewRequest(built.invitation, built.visitor, built.host);
      }

      created.push({
        row: rowNum,
        referenceId: built.invitation.referenceId,
        invitationId: built.invitation._id,
        visitorName: built.visitor.fullName,
        hostName: built.host.fullName,
        status: built.invitation.approvalStatus,
      });
    } catch (e) {
      errors.push({
        row: rowNum,
        visitorName: rawRow.visitorName || '',
        visitorPhone: rawRow.visitorPhone || '',
        message: e.message || 'Failed to import row',
        code: e.code || 'IMPORT_ROW_FAILED',
      });
    }
  }

  await audit(req, 'visitor.bulk_imported', 'VisitorInvitation', null, {
    createdCount: created.length,
    failedCount: errors.length,
    totalRows: body.rows.length,
  });

  emitScopedVisitorEvents({
    companyId: req.companyId,
    hostUserId: req.user._id,
    createdBy: req.user._id,
    gateIds: [],
    includeGates: false,
    staffEvents: ['visitor:updated'],
    gateEvents: ['gate:expected_updated'],
    payload: {
      action: 'bulk_imported',
      title: 'Bulk import completed',
      message: `${created.length} invitation(s) created, ${errors.length} failed`,
    },
  });

  res.status(201).json({
    success: true,
    data: { createdCount: created.length, failedCount: errors.length, created, errors },
  });
});

module.exports = {
  createInvitation, bulkImportInvitations, listVisitors, getVisitor, cancelInvitation, regeneratePass, rescheduleInvitation,
  createLink, listLinks, linkSubmissions, updateLink, deleteLink,
  getPublicLink, submitPublic,
  listPending, approve, reject, setBlacklist,
  // exported for gate controller reuse
  _afterApproval: afterApproval, _findOrCreateVisitor: findOrCreateVisitor,
};
