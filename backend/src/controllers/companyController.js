const { z } = require('zod');
const Company = require('../models/Company');
const User = require('../models/User');
const { isHrOrManager, ROLES } = require('../models/User');
const { Location, Gate, GATE_TYPES } = require('../models/LocationGate');
const { VisitorInvitation, VisitorLog } = require('../models/Visitor');
const { SubscriptionPlan, Invoice } = require('../models/Subscription');
const { AuditLog } = require('../models/AuditNotification');
const { ApiError, asyncHandler, audit, paginate, cursorPaginateQuery, sendList, escapeRegex, startOfDay, endOfDay, randomToken, sha256, optionalPhoneSchema, updatePhoneSchema, optionalPostalCodeSchema, updatePostalCodeSchema, updateGstinSchema } = require('../utils/helpers');
const cache = require('../services/cacheService');
const { usageSummary, assertCanActivateLocation, assertCanActivateGate, assertCanAddUser, applyPlan } = require('../services/subscriptionService');
const { sendEmail } = require('../services/notificationService');
const { emitToRooms, emitCompanyAdmins } = require('../services/realtimeService');
const { isCashfreeConfigured, cashfreeEnv } = require('../services/cashfreeService');
const { quotePlanChange, nextInvoiceNumber } = require('../services/billingService');
const { expirePastVisits, isOverstayLog } = require('../services/visitLifecycleService');
const { publicUser } = require('./authController');

/**
 * Ensures the company's single office Location document exists and returns it.
 * Used across gates, invitations, and registration links so clients never need
 * to manually create or switch offices.
 */
async function getCompanyOffice(companyId) {
  let office = await Location.findOne({ companyId, activationStatus: 'active' }).sort({ createdAt: 1 });
  if (!office) office = await Location.findOne({ companyId }).sort({ createdAt: 1 });
  if (!office) {
    const company = await Company.findById(companyId);
    if (!company) throw new ApiError(404, 'Company not found');
    office = await Location.create({
      companyId: company._id,
      locationId: `LOC-${company.companyCode}-001`,
      locationName: company.companyName,
      address: company.address || '',
      city: company.city || '',
      state: company.state || '',
      postalCode: company.postalCode || '',
      country: company.country || 'India',
      contactEmail: company.email || '',
      contactPhone: company.phone || '',
      activationStatus: 'active',
      verificationStatus: 'verified',
    });
  }
  return office;
}

const getMyCompany = asyncHandler(async (req, res) => {
  const data = await cache.wrap(`company:me:${req.companyId}`, 30, async () => {
    const company = await Company.findById(req.companyId).lean();
    if (!company) throw new ApiError(404, 'Company not found');
    const [usage, office] = await Promise.all([usageSummary(req.companyId), getCompanyOffice(req.companyId)]);
    return { company, office, ...usage };
  });
  res.json({ success: true, data });
});

const updateMyCompany = asyncHandler(async (req, res) => {
  const data = z.object({
    companyName: z.string().trim().min(2, 'Company name must be at least 2 characters').optional(),
    phone: updatePhoneSchema(), email: z.string().trim().email('Enter a valid email address').optional(),
    address: z.string().optional(), city: z.string().optional(), state: z.string().optional(),
    postalCode: updatePostalCodeSchema(),
    gstin: updateGstinSchema(), logo: z.string().optional(), timezone: z.string().optional(),
    settings: z.object({
      passValidityHours: z.number({ invalid_type: 'Pass validity must be a number of hours' }).min(1, 'Pass validity must be at least 1 hour').max(720, 'Pass validity cannot be more than 720 hours').optional(),
      otpExpiryMinutes: z.number({ invalid_type: 'OTP validity must be a number of minutes' }).min(1, 'OTP validity must be at least 1 minute').max(1440, 'OTP validity cannot be more than 1440 minutes').optional(),
      strictGateOnly: z.boolean().optional(), allowAlternateGates: z.boolean().optional(),
      supervisorCanAuthorizeAlternate: z.boolean().optional(), walkInAutoApprove: z.boolean().optional(),
      employeesCanInvite: z.boolean().optional(), dataRetentionDays: z.number({ invalid_type: 'Data retention must be a number of days' }).min(30, 'Data retention must be at least 30 days').optional(),
    }).optional(),
  }).parse(req.body);
  const company = await Company.findByIdAndUpdate(req.companyId, data, { new: true, runValidators: true });
  // Keep the company's single office synced with company profile edits
  const officePatch = {};
  if (data.companyName !== undefined) officePatch.locationName = data.companyName;
  if (data.email !== undefined) officePatch.contactEmail = data.email;
  if (data.phone !== undefined) officePatch.contactPhone = data.phone;
  if (data.address !== undefined) officePatch.address = data.address;
  if (data.city !== undefined) officePatch.city = data.city;
  if (data.state !== undefined) officePatch.state = data.state;
  if (data.postalCode !== undefined) officePatch.postalCode = data.postalCode;
  if (Object.keys(officePatch).length) {
    await Location.findOneAndUpdate({ companyId: req.companyId }, officePatch);
  }
  await cache.delPrefix(`company:${req.companyId}`);
  await cache.del(`company:me:${req.companyId}`);
  await audit(req, 'company.updated', 'Company', company._id, Object.keys(data));
  res.json({ success: true, data: company });
});

const companyDashboard = asyncHandler(async (req, res) => {
  await expirePastVisits(req.companyId);
  const isAdminWide = ['company_admin', 'super_admin'].includes(req.user.role);
  const base = { companyId: req.companyId };
  if (!isAdminWide) {
    if (isHrOrManager(req.user.role)) base.$or = [{ hostUserId: req.user._id }, { createdBy: req.user._id }];
    else base.hostUserId = req.user._id;
  }
  const targetStart = req.query.date ? startOfDay(new Date(req.query.date)) : startOfDay();
  const targetEnd = req.query.date ? endOfDay(new Date(req.query.date)) : endOfDay();
  const overlapsTargetDay = {
    visitDate: { $lte: targetEnd },
    $or: [
      { visitEndDate: { $gte: targetStart } },
      { visitEndDate: null, visitDate: { $gte: targetStart } },
      { visitEndDate: { $exists: false }, visitDate: { $gte: targetStart } },
    ],
  };
  // Preserve role-scoping $or (HR/manager) while adding overlap conditions via $and.
  const baseOr = base.$or ? [{ $or: base.$or }] : [];
  const match = { ...base, ...(req.query.date ? { $and: [...baseOr, overlapsTargetDay] } : {}) };
  if (req.query.date) delete match.$or;
  if (req.query.locationId) match.locationId = req.query.locationId;
  if (req.query.gateId) match.gateId = req.query.gateId;
  if (req.query.status) match.approvalStatus = req.query.status;
  if (isAdminWide && req.query.department) match.department = req.query.department;

  const insideFilter = isAdminWide
    ? { companyId: req.companyId, status: 'inside' }
    : {
        companyId: req.companyId,
        status: 'inside',
        visitorInvitationId: { $in: await VisitorInvitation.find(base).distinct('_id') },
      };

  const expectedTodayMatch = { ...base, approvalStatus: 'approved', $and: [...baseOr, overlapsTargetDay] };
  delete expectedTodayMatch.$or;
  if (req.query.locationId) expectedTodayMatch.locationId = req.query.locationId;
  if (req.query.gateId) expectedTodayMatch.gateId = req.query.gateId;
  if (isAdminWide && req.query.department) expectedTodayMatch.department = req.query.department;
  const expectedMatch = req.query.date
    ? { ...match, $and: [...(match.$and || []), overlapsTargetDay] }
    : { ...base, $and: [...baseOr, { visitDate: { $gte: startOfDay() } }] };
  delete expectedMatch.$or;

  const [
    todayTotal, expected, inside, insideLogs, checkedOut, pending,
    pendingApprovalLogs, expectedTodayCount, expectedTodayList,
    activeLocations, activeGates, recent, locations, gates, previousDayInside,
  ] = await Promise.all([
    VisitorInvitation.countDocuments(match),
    VisitorInvitation.countDocuments({ ...expectedMatch, approvalStatus: 'approved' }),
    VisitorLog.countDocuments(insideFilter),
    VisitorLog.find(insideFilter)
      .sort({ checkInTime: -1 })
      .limit(20)
      .populate('visitorId', 'fullName phone email organization vehicleNumber photograph')
      .populate('entryGateId', 'gateName')
      .populate('locationId', 'locationName')
      .populate({
        path: 'visitorInvitationId',
        select: 'referenceId hostUserId purpose expectedArrival expectedDeparture visitDate visitEndDate isMultiDay accompanyingCount',
        populate: { path: 'hostUserId', select: 'fullName department' },
      })
      .lean(),
    VisitorInvitation.countDocuments({ ...match, approvalStatus: 'checked_out' }),
    VisitorInvitation.countDocuments({ ...base, approvalStatus: 'pending_approval' }),
    VisitorInvitation.find({ ...base, approvalStatus: 'pending_approval' })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('visitorId', 'fullName phone email organization vehicleNumber photograph')
      .populate('hostUserId', 'fullName department')
      .populate('locationId', 'locationName')
      .populate('gateId', 'gateName')
      .lean(),
    VisitorInvitation.countDocuments(expectedTodayMatch),
    VisitorInvitation.find(expectedTodayMatch)
      .sort({ expectedArrival: 1, createdAt: 1 })
      .limit(15)
      .populate('visitorId', 'fullName phone email organization vehicleNumber photograph')
      .populate('hostUserId', 'fullName department')
      .populate('locationId', 'locationName')
      .populate('gateId', 'gateName')
      .lean(),
    Location.countDocuments({ companyId: req.companyId, activationStatus: 'active' }),
    Gate.countDocuments({ companyId: req.companyId, status: 'active' }),
    VisitorInvitation.find(base).sort({ createdAt: -1 }).limit(8)
      .populate('visitorId').populate('hostUserId', 'fullName').populate('locationId', 'locationName').populate('gateId', 'gateName').lean(),
    Location.find({ companyId: req.companyId }).lean(),
    Gate.find({ companyId: req.companyId }).lean(),
    VisitorLog.countDocuments({ ...insideFilter, checkInTime: { $lt: startOfDay() } }),
  ]);
  const now = new Date();
  const insideVisitors = insideLogs.map((log) => {
    const inv = log.visitorInvitationId;
    const hostId = inv?.hostUserId?._id || inv?.hostUserId;
    return {
      ...log,
      invitation: inv || null,
      canExit: isAdminWide || (hostId ? String(hostId) === String(req.user._id) : false),
      isOverstay: isOverstayLog(log, inv, now),
    };
  });
  const pendingApprovalList = pendingApprovalLogs.map((inv) => {
    const hostId = inv.hostUserId?._id || inv.hostUserId;
    const createdId = inv.createdBy;
    const canAction = isAdminWide
      || (hostId ? String(hostId) === String(req.user._id) : false)
      || (isHrOrManager(req.user.role) && createdId ? String(createdId) === String(req.user._id) : false);
    return { ...inv, canAction };
  });
  res.json({
    success: true, data: {
      visitorsToday: todayTotal, expectedVisitors: expected, currentlyInside: inside,
      insideVisitors,
      pendingApprovals: pending,
      pendingApprovalList,
      expectedTodayCount,
      expectedTodayList,
      checkedOutToday: checkedOut,
      previousDayInside,
      activeLocations, activeGates, recentActivity: recent, locations, gates,
    },
  });
});

// ---------- Office / Location (1 office per company) ----------
const locationBody = z.object({
  locationName: z.string({ required_error: 'Office name is required' }).trim().min(2, 'Office name must be at least 2 characters'),
  address: z.string().optional().default(''),
  city: z.string().optional().default(''), state: z.string().optional().default(''), postalCode: optionalPostalCodeSchema(),
  country: z.string().optional().default('India'), contactPerson: z.string().optional().default(''),
  contactEmail: z.string().trim().email('Enter a valid email address').optional().or(z.literal('')).default(''),
  contactPhone: optionalPhoneSchema(),
  description: z.string().optional().default(''),
});

const createLocation = asyncHandler(async (req, res) => {
  const existingCount = await Location.countDocuments({ companyId: req.companyId });
  if (existingCount >= 1) {
    throw new ApiError(403, 'Each company supports 1 office only. Edit your office profile in Settings and add multiple gates under Gates.', 'SINGLE_OFFICE_ONLY');
  }
  const data = locationBody.parse(req.body);
  const company = await Company.findById(req.companyId);
  const locationId = `LOC-${company.companyCode}-001`;
  const loc = await Location.create({
    ...data, companyId: req.companyId, locationId,
    activationStatus: 'active', verificationStatus: 'verified',
  });
  await audit(req, 'location.created', 'Location', loc._id, { locationId });
  res.status(201).json({ success: true, data: loc });
});

const listLocations = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId };
  if (req.query.status) q.activationStatus = req.query.status;
  const total = await Location.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const locs = await Location.find(q).sort({ createdAt: 1 }).skip(skip).limit(limit).lean();
  const locIds = locs.map((l) => l._id);
  const [gateAgg, activeGateAgg, todayAgg] = locIds.length ? await Promise.all([
    Gate.aggregate([{ $match: { locationId: { $in: locIds } } }, { $group: { _id: '$locationId', count: { $sum: 1 } } }]),
    Gate.aggregate([{ $match: { locationId: { $in: locIds }, status: 'active' } }, { $group: { _id: '$locationId', count: { $sum: 1 } } }]),
    VisitorInvitation.aggregate([{ $match: { locationId: { $in: locIds }, visitDate: { $gte: startOfDay(), $lte: endOfDay() } } }, { $group: { _id: '$locationId', count: { $sum: 1 } } }]),
  ]) : [[], [], []];
  const gateMap = new Map(gateAgg.map((r) => [String(r._id), r.count]));
  const activeGateMap = new Map(activeGateAgg.map((r) => [String(r._id), r.count]));
  const todayMap = new Map(todayAgg.map((r) => [String(r._id), r.count]));
  const data = locs.map((l) => ({
    ...l,
    gateCount: gateMap.get(String(l._id)) || 0,
    activeGateCount: activeGateMap.get(String(l._id)) || 0,
    visitorsToday: todayMap.get(String(l._id)) || 0,
  }));
  sendList(res, data, { page, limit, total, totalPages });
});

async function findOwnLocation(req, id) {
  const loc = await Location.findOne({ _id: id, companyId: req.companyId });
  if (!loc) throw new ApiError(404, 'Office not found');
  return loc;
}

const getLocation = asyncHandler(async (req, res) => {
  const loc = await findOwnLocation(req, req.params.id);
  const gates = await Gate.find({ locationId: loc._id }).lean();
  res.json({ success: true, data: { ...loc.toObject(), gates } });
});

const updateLocation = asyncHandler(async (req, res) => {
  const loc = await findOwnLocation(req, req.params.id);
  const data = locationBody.partial().parse(req.body);
  Object.assign(loc, data);
  await loc.save();
  await audit(req, 'location.updated', 'Location', loc._id);
  res.json({ success: true, data: loc });
});

const activateLocation = asyncHandler(async (req, res) => {
  const loc = await findOwnLocation(req, req.params.id);
  if (loc.activationStatus !== 'active') await assertCanActivateLocation(req.companyId);
  loc.activationStatus = 'active';
  loc.verificationStatus = 'verified';
  await loc.save();
  await audit(req, 'location.activated', 'Location', loc._id, { locationId: loc.locationId });
  res.json({ success: true, data: loc });
});

const deactivateLocation = asyncHandler(async (req, res) => {
  const loc = await findOwnLocation(req, req.params.id);
  loc.activationStatus = 'inactive';
  await loc.save();
  await audit(req, 'location.deactivated', 'Location', loc._id);
  res.json({ success: true, data: loc });
});

// ---------- Gates (multi-gate inside the 1 office) ----------
const gateBody = z.object({
  gateName: z.string({ required_error: 'Gate name is required' }).trim().min(2, 'Gate name must be at least 2 characters'),
  gateType: z.enum(GATE_TYPES, { message: 'Please select a valid gate type' }).optional().default('Main Entrance'),
  locationId: z.string().optional(), description: z.string().optional().default(''),
  // Free-text desk note (e.g. "Security desk: +91 …") — intentionally not phone-validated.
  contactInfo: z.string().trim().max(200, 'Gate contact info must be at most 200 characters').optional().default(''),
});

const createGate = asyncHandler(async (req, res) => {
  const data = gateBody.parse(req.body);
  const loc = data.locationId ? await findOwnLocation(req, data.locationId) : await getCompanyOffice(req.companyId);
  const company = await Company.findById(req.companyId);
  const existingGates = await Gate.find({ companyId: req.companyId }, 'gateId').lean();
  const usedGateIds = new Set(existingGates.map((g) => g.gateId));
  let n = existingGates.length + 1;
  while (usedGateIds.has(`GATE-${company.companyCode}-${String(n).padStart(3, '0')}`)) n++;
  const gateId = `GATE-${company.companyCode}-${String(n).padStart(3, '0')}`;
  const gate = await Gate.create({ ...data, locationId: loc._id, companyId: req.companyId, gateId, status: 'inactive' });
  await cache.del(`company:me:${req.companyId}`);
  await audit(req, 'gate.created', 'Gate', gate._id, { gateId, locationId: loc._id });
  res.status(201).json({ success: true, data: gate });
});

async function findOwnGate(req, id, populateLoc = false) {
  let q = Gate.findOne({ _id: id, companyId: req.companyId });
  if (populateLoc) q = q.populate('locationId');
  const gate = await q;
  if (!gate) throw new ApiError(404, 'Gate not found');
  return gate;
}

const listGates = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId };
  if (req.query.locationId) q.locationId = req.query.locationId;
  if (req.query.status) q.status = req.query.status;
  const total = await Gate.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const gates = await Gate.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
    .populate('locationId', 'locationName locationId activationStatus')
    .populate('assignedGuards', 'fullName email phone role')
    .populate('assignedSupervisor', 'fullName email').lean();
  sendList(res, gates, { page, limit, total, totalPages });
});

const getGate = asyncHandler(async (req, res) => {
  const gate = await Gate.findOne({ _id: req.params.id, companyId: req.companyId })
    .populate('locationId').populate('assignedGuards', 'fullName email phone role').lean();
  if (!gate) throw new ApiError(404, 'Gate not found');
  res.json({ success: true, data: gate });
});

const updateGate = asyncHandler(async (req, res) => {
  const gate = await findOwnGate(req, req.params.id);
  const data = gateBody.partial().parse(req.body);
  if (data.locationId) await findOwnLocation(req, data.locationId);
  Object.assign(gate, data);
  await gate.save();
  await audit(req, 'gate.updated', 'Gate', gate._id);
  res.json({ success: true, data: gate });
});

const setGateStatus = asyncHandler(async (req, res) => {
  const { status, assignedSupervisor } = z.object({
    status: z.enum(['active', 'inactive']).optional(),
    assignedSupervisor: z.string().nullable().optional(),
  }).parse(req.body);
  const gate = await findOwnGate(req, req.params.id);
  if (status === 'active' && gate.status !== 'active') {
    const loc = await Location.findById(gate.locationId);
    if (!loc || loc.activationStatus !== 'active') throw new ApiError(400, 'Cannot activate a gate under an inactive office. Activate the office first.', 'LOCATION_INACTIVE');
    await assertCanActivateGate(req.companyId);
  }
  if (status) gate.status = status;
  if (assignedSupervisor !== undefined) gate.assignedSupervisor = assignedSupervisor || null;
  await gate.save();
  await audit(req, 'gate.status', 'Gate', gate._id, { status });
  emitToRooms([
    `company:${req.companyId}:admins`,
    `company:${req.companyId}:supervisors`,
    `gate:${req.companyId}:${gate._id}`,
  ], 'gate:updated', { gateId: gate._id, status: gate.status });
  res.json({ success: true, data: gate });
});

// ---------- Users / employees / security team ----------
const userCreateSchema = z.object({
  fullName: z.string({ required_error: 'Full name is required' }).trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address'),
  phone: optionalPhoneSchema(),
  password: z.string().min(8, 'Password must be at least 8 characters').optional(), role: z.enum(ROLES.filter((r) => r !== 'super_admin'), { message: 'Please select a valid role' }),
  employeeId: z.string().optional().default(''), department: z.string().optional().default(''),
  designation: z.string().optional().default(''),
  assignedLocations: z.array(z.string()).optional().default([]),
  assignedGates: z.array(z.string()).optional().default([]),
  canInviteVisitors: z.boolean().optional(),
});

const createUser = asyncHandler(async (req, res) => {
  const data = userCreateSchema.parse(req.body);
  if (data.assignedLocations?.length) {
    const n = await Location.countDocuments({ _id: { $in: data.assignedLocations }, companyId: req.companyId });
    if (n !== data.assignedLocations.length) throw new ApiError(400, 'One or more assigned locations do not belong to your company', 'TENANT_MISMATCH');
  } else {
    const office = await getCompanyOffice(req.companyId);
    data.assignedLocations = [office._id.toString()];
  }
  if (data.assignedGates?.length) {
    const n = await Gate.countDocuments({ _id: { $in: data.assignedGates }, companyId: req.companyId });
    if (n !== data.assignedGates.length) throw new ApiError(400, 'One or more assigned gates do not belong to your company', 'TENANT_MISMATCH');
  }
  const email = data.email.toLowerCase();
  const existing = await User.findOne({ email }).select('_id').lean();
  if (existing) throw new ApiError(409, 'A user with this email already exists', 'DUPLICATE');
  await assertCanAddUser(req.companyId, data.role);

  const hasPassword = Boolean(data.password);
  const rawActivationToken = hasPassword ? null : randomToken(32);
  const user = await User.create({
    ...data,
    email,
    companyId: req.companyId,
    passwordHash: hasPassword ? await User.hashPassword(data.password) : null,
    status: hasPassword ? 'active' : 'invited',
    emailVerified: hasPassword,
    activationTokenHash: rawActivationToken ? sha256(rawActivationToken) : null,
    activationTokenExpires: rawActivationToken ? new Date(Date.now() + 7 * 24 * 3600 * 1000) : null,
    canInviteVisitors: data.canInviteVisitors ?? (data.role !== 'security_guard' && data.role !== 'security_supervisor'),
  });
  if (data.assignedGates?.length && data.role === 'security_guard') {
    await Gate.updateMany({ _id: { $in: data.assignedGates }, companyId: req.companyId }, { $addToSet: { assignedGuards: user._id } });
  }
  await audit(req, 'user.created', 'User', user._id, { role: data.role });
  const activationUrl = rawActivationToken
    ? `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${rawActivationToken}&email=${encodeURIComponent(user.email)}&mode=activate`
    : null;
  await sendEmail({
    companyId: req.companyId, recipient: user.email, type: 'account_invitation',
    subject: 'Your EntryMate account',
    body: `Hello ${user.fullName},\n\nAn EntryMate account (${user.role.replace(/_/g, ' ')}) has been created for you at your company.\n${activationUrl ? `Activate your account and set your password using this link (valid 7 days):\n${activationUrl}` : `Log in at ${process.env.FRONTEND_URL || 'http://localhost:5173'}/login with your email (${user.email}).`}\n\n— EntryMate`,
  });
  res.status(201).json({ success: true, data: { user: publicUser(user), activationPending: !hasPassword } });
});

const listUsers = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId };
  const isGuardRole = ['security_guard', 'security_supervisor'].includes(req.user.role);
  if (req.query.role) q.role = req.query.role;
  if (req.query.department) q.department = req.query.department;
  if (req.query.status) q.status = req.query.status;
  if (req.query.search) {
    const escaped = escapeRegex(String(req.query.search).trim());
    q.$or = isGuardRole
      ? [{ fullName: { $regex: escaped, $options: 'i' } }]
      : [{ fullName: { $regex: escaped, $options: 'i' } }, { email: { $regex: escaped, $options: 'i' } }];
  }
  const total = await User.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const usersQuery = User.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit);
  const users = isGuardRole
    ? await usersQuery.select('_id fullName role status department').lean()
    : await usersQuery
        .select('-passwordHash -refreshTokenHash -passwordResetTokenHash -activationTokenHash')
        .populate('assignedLocations', 'locationName').populate('assignedGates', 'gateName gateId locationId').lean();
  sendList(res, users, { page, limit, total, totalPages });
});

const getUser = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, companyId: req.companyId })
    .select('-passwordHash -refreshTokenHash -passwordResetTokenHash -activationTokenHash')
    .populate('assignedLocations').populate('assignedGates').lean();
  if (!user) throw new ApiError(404, 'User not found');
  const activity = await VisitorInvitation.countDocuments({ companyId: req.companyId, $or: [{ hostUserId: user._id }, { createdBy: user._id }, { approvedBy: user._id }] });
  res.json({ success: true, data: { ...user, invitationActivityCount: activity } });
});

const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!user) throw new ApiError(404, 'User not found');
  const data = z.object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').optional(), phone: updatePhoneSchema(), employeeId: z.string().optional(),
    department: z.string().optional(), designation: z.string().optional(), role: z.enum(ROLES.filter((r) => r !== 'super_admin'), { message: 'Please select a valid role' }).optional(),
    assignedLocations: z.array(z.string()).optional(), assignedGates: z.array(z.string()).optional(),
    canInviteVisitors: z.boolean().optional(), password: z.string().min(8, 'Password must be at least 8 characters').optional(),
  }).parse(req.body);
  if (data.assignedGates?.length) {
    const n = await Gate.countDocuments({ _id: { $in: data.assignedGates }, companyId: req.companyId });
    if (n !== data.assignedGates.length) throw new ApiError(400, 'One or more gates do not belong to your company', 'TENANT_MISMATCH');
  }
  if (data.password) { user.passwordHash = await User.hashPassword(data.password); delete data.password; }
  const prevGates = (user.assignedGates || []).map(String);
  Object.assign(user, data);
  if (user.status === 'invited' && user.passwordHash) user.status = 'active';
  await user.save();
  await Gate.updateMany({ companyId: req.companyId, _id: { $in: prevGates } }, { $pull: { assignedGuards: user._id } });
  if (data.assignedGates?.length && ['security_guard', 'security_supervisor'].includes(user.role)) {
    await Gate.updateMany({ _id: { $in: data.assignedGates }, companyId: req.companyId }, { $addToSet: { assignedGuards: user._id } });
  }
  await audit(req, 'user.updated', 'User', user._id);
  res.json({ success: true, data: publicUser(user) });
});

const setUserStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'suspended', 'invited']) }).parse(req.body);
  const user = await User.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!user) throw new ApiError(404, 'User not found');
  if (user._id.toString() === req.user._id.toString() && status === 'suspended') throw new ApiError(400, 'You cannot suspend your own account');
  user.status = status;
  if (status === 'suspended') {
    user.refreshTokenHash = null;
    user.refreshTokenFamily = null;
    user.usedRefreshTokenHashes = [];
  }
  await user.save();
  await audit(req, 'user.status', 'User', user._id, { status });
  res.json({ success: true, data: publicUser(user) });
});

// ---------- Subscription (company view) ----------
const mySubscription = asyncHandler(async (req, res) => {
  const usage = await usageSummary(req.companyId);
  const plans = await SubscriptionPlan.find({ isActive: true }).sort({ monthlyPrice: 1 }).lean();
  const invoices = await Invoice.find({ companyId: req.companyId }).sort({ createdAt: -1 }).limit(20).lean();
  res.json({
    success: true,
    data: {
      ...usage,
      plans,
      invoices,
      cashfreeEnabled: isCashfreeConfigured(),
      cashfreeMode: cashfreeEnv(),
    },
  });
});

const changePlan = asyncHandler(async (req, res) => {
  const { planSlug, billingCycle = 'monthly' } = z.object({ planSlug: z.string(), billingCycle: z.enum(['monthly', 'annual']).optional() }).parse(req.body);
  const plan = await SubscriptionPlan.findOne({ slug: planSlug, isActive: true });
  if (!plan) throw new ApiError(404, 'Plan not found');
  const months = billingCycle === 'annual' ? 12 : 1;
  const quote = await quotePlanChange({ companyId: req.companyId, plan, billingCycle, action: 'change_plan' });
  if (quote.downgradeBlockers?.length) {
    throw new ApiError(409, quote.downgradeBlockers.join(' '), 'DOWNGRADE_LIMIT_EXCEEDED');
  }
  if (isCashfreeConfigured()) {
    throw new ApiError(400, 'Complete Cashfree checkout for this plan. Activation happens only after payment verification.', 'PAYMENT_REQUIRED');
  }
  const company = await Company.findById(req.companyId).lean();
  const sub = await applyPlan(req.companyId, plan, {
    billingCycle, months, paymentStatus: 'paid', subscriptionStatus: 'active', amount: quote.totalAmount,
  });
  await Invoice.create({
    companyId: req.companyId,
    subscriptionId: sub._id,
    amount: quote.totalAmount,
    status: 'paid',
    invoiceNumber: await nextInvoiceNumber(),
    planId: plan._id,
    planName: plan.planName,
    billingCycle,
    action: 'change_plan',
    currency: 'INR',
    planPrice: quote.planPrice,
    creditApplied: quote.creditApplied,
    creditNote: quote.creditNote,
    subtotal: quote.subtotal,
    gstRate: quote.gstRate,
    gstAmount: quote.gstAmount,
    totalAmount: quote.totalAmount,
    paidAt: new Date(),
    companySnapshot: company ? {
      companyName: company.companyName,
      email: company.email,
      address: company.address || '',
      city: company.city || '',
      state: company.state || '',
      postalCode: company.postalCode || '',
      gstin: company.gstin || '',
    } : undefined,
  });
  await audit(req, 'subscription.plan_changed', 'Subscription', sub._id, {
    planSlug,
    billingCycle,
    planPrice: quote.planPrice,
    creditApplied: quote.creditApplied,
    totalAmount: quote.totalAmount,
  });
  emitCompanyAdmins(req.companyId, 'company:subscription_updated', { planSlug, subscriptionId: sub._id });
  res.json({ success: true, message: `Plan changed to ${plan.planName}`, data: sub });
});

const companyAuditLogs = asyncHandler(async (req, res) => {
  const q = { companyId: req.companyId };
  if (req.query.cursor !== undefined) {
    const result = await cursorPaginateQuery(AuditLog, q, {
      cursor: req.query.cursor,
      limit: req.query.limit,
      sortField: 'timestamp',
      sortOrder: -1,
      populate: [['userId', 'fullName email role']],
    });
    return sendList(res, result.items, result.meta);
  }
  const total = await AuditLog.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const logs = await AuditLog.find(q).sort({ timestamp: -1 }).skip(skip).limit(limit).populate('userId', 'fullName email role').lean();
  sendList(res, logs, { page, limit, total, totalPages });
});

const listNotifications = asyncHandler(async (req, res) => {
  const { Notification } = require('../models/AuditNotification');
  const q = { companyId: req.companyId, channel: 'email' };
  if (req.query.deliveryStatus) {
    const status = z.enum(['sent', 'failed', 'logged', 'pending']).parse(req.query.deliveryStatus);
    q.deliveryStatus = status;
  }
  if (req.query.cursor !== undefined) {
    const result = await cursorPaginateQuery(Notification, q, {
      cursor: req.query.cursor,
      limit: req.query.limit,
      sortField: 'createdAt',
      sortOrder: -1,
      select: 'recipient notificationType subject referenceId deliveryStatus retryCount error sentAt lastRetryAt createdAt updatedAt',
    });
    return sendList(res, result.items, result.meta);
  }
  const total = await Notification.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const items = await Notification.find(q)
    .select('recipient notificationType subject referenceId deliveryStatus retryCount error sentAt lastRetryAt createdAt updatedAt')
    .sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
  sendList(res, items, { page, limit, total, totalPages });
});

const retryNotificationById = asyncHandler(async (req, res) => {
  const { Notification } = require('../models/AuditNotification');
  const { retryNotification } = require('../services/notificationService');
  const record = await Notification.findOne({ _id: req.params.id, companyId: req.companyId });
  if (!record) throw new ApiError(404, 'Notification not found');
  if (!['failed', 'logged'].includes(record.deliveryStatus)) {
    throw new ApiError(400, 'Only failed or logged notifications can be retried');
  }
  const updated = await retryNotification(record._id, req.companyId);
  await audit(req, 'notification.retried', 'Notification', record._id, { previousStatus: record.deliveryStatus, deliveryStatus: updated?.deliveryStatus });
  res.json({ success: true, data: updated });
});

module.exports = {
  getMyCompany, updateMyCompany, companyDashboard, getCompanyOffice,
  createLocation, listLocations, getLocation, updateLocation, activateLocation, deactivateLocation,
  createGate, listGates, getGate, updateGate, setGateStatus,
  createUser, listUsers, getUser, updateUser, setUserStatus,
  mySubscription, changePlan, companyAuditLogs, listNotifications, retryNotificationById,
  findOwnLocation, findOwnGate,
};
