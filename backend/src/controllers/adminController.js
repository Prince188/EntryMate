const { z } = require('zod');
const Company = require('../models/Company');
const User = require('../models/User');
const { SubscriptionPlan, Subscription, Invoice, SubscriptionPeriod } = require('../models/Subscription');
const { Location, Gate } = require('../models/LocationGate');
const { Visitor, VisitorInvitation, VisitorLog } = require('../models/Visitor');
const { AuditLog } = require('../models/AuditNotification');
const { ApiError, asyncHandler, audit, paginate, cursorPaginateQuery, sendList, runInTransaction, randomToken, sha256, escapeRegex, startOfDay, endOfDay, optionalPhoneSchema, updatePhoneSchema, optionalPostalCodeSchema, updatePostalCodeSchema } = require('../utils/helpers');
const cache = require('../services/cacheService');
const { getMetricsSnapshot } = require('../services/metricsService');
const { getQueueStats, replayDeadLetterJob } = require('../services/queueService');
const { getRecentAlerts } = require('../services/alertService');
const DeadLetterJob = require('../models/DeadLetterJob');
const { applyPlan } = require('../services/subscriptionService');
const { nextInvoiceNumber, calculateInvoiceAmounts } = require('../services/billingService');
const { platformOverview } = require('../services/platformOverviewService');
const RenewalRequest = require('../models/RenewalRequest');
const { ensureCurrentPeriod, recordPeriod, syncCurrentPeriod } = require('../services/subscriptionHistoryService');
const { sendEmail } = require('../services/notificationService');
const { emitCompanyAdmins, emitSuperAdmin } = require('../services/realtimeService');
const { isCashfreeConfigured, cashfreeEnv } = require('../services/cashfreeService');
const { publicUser } = require('./authController');

const dashboard = asyncHandler(async (req, res) => {
  const [companies, activeCompanies, suspended, subs, expired, locations, activeLocations, gates, users, visitors, overview] = await Promise.all([
    Company.countDocuments(), Company.countDocuments({ status: 'active' }), Company.countDocuments({ status: 'suspended' }),
    Subscription.countDocuments({ subscriptionStatus: { $in: ['active', 'trial'] } }),
    Subscription.countDocuments({ subscriptionStatus: 'expired' }),
    Location.countDocuments(), Location.countDocuments({ activationStatus: 'active' }),
    Gate.countDocuments({ status: 'active' }), User.countDocuments(), VisitorInvitation.countDocuments(), platformOverview(),
  ]);
  const recent = await Company.find().sort({ createdAt: -1 }).limit(8).lean();
  const recentSubs = await Subscription.find({ companyId: { $in: recent.map((c) => c._id) } }).populate('planId').lean();
  const byCompany = new Map(recentSubs.map((s) => [String(s.companyId), s]));
  const withSubs = recent.map((c) => ({ ...c, subscription: byCompany.get(String(c._id)) || null }));
  res.json({
    success: true, data: {
      totalCompanies: companies, activeCompanies, suspendedCompanies: suspended,
      activeSubscriptions: subs, expiredSubscriptions: expired,
      totalLocations: locations, activeLocations, activeGates: gates,
      totalUsers: users, totalVisitors: visitors, monthlyRecurringRevenue: overview.estimatedMrr,
      recentCompanies: withSubs, overview,
    },
  });
});

const listCompanies = asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.status) q.status = req.query.status;
  if (req.query.search) {
    const escaped = escapeRegex(req.query.search.trim());
    q.$or = [
      { companyName: { $regex: escaped, $options: 'i' } },
      { companyCode: { $regex: escaped, $options: 'i' } },
      { email: { $regex: escaped, $options: 'i' } },
    ];
  }
  if (req.query.cursor !== undefined) {
    const { items: companies, meta } = await cursorPaginateQuery(Company, q, {
      cursor: req.query.cursor,
      limit: req.query.limit,
      sortField: 'createdAt',
      sortOrder: -1,
    });
    const companyIds = companies.map((c) => c._id);
    const [subs, locAgg] = companyIds.length ? await Promise.all([
      Subscription.find({ companyId: { $in: companyIds } }).populate('planId').lean(),
      Location.aggregate([
        { $match: { companyId: { $in: companyIds }, activationStatus: 'active' } },
        { $group: { _id: '$companyId', count: { $sum: 1 } } },
      ]),
    ]) : [[], []];
    const subByCompany = new Map(subs.map((s) => [String(s.companyId), s]));
    const locCountByCompany = new Map(locAgg.map((l) => [String(l._id), l.count]));
    const data = companies.map((c) => ({
      ...c,
      subscription: subByCompany.get(String(c._id)) || null,
      activeLocations: locCountByCompany.get(String(c._id)) || 0,
    }));
    return sendList(res, data, meta);
  }
  const total = await Company.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const companies = await Company.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
  const companyIds = companies.map((c) => c._id);
  const [subs, locAgg] = companyIds.length ? await Promise.all([
    Subscription.find({ companyId: { $in: companyIds } }).populate('planId').lean(),
    Location.aggregate([
      { $match: { companyId: { $in: companyIds }, activationStatus: 'active' } },
      { $group: { _id: '$companyId', count: { $sum: 1 } } },
    ]),
  ]) : [[], []];
  const subByCompany = new Map(subs.map((s) => [String(s.companyId), s]));
  const locCountByCompany = new Map(locAgg.map((l) => [String(l._id), l.count]));
  const data = companies.map((c) => ({
    ...c,
    subscription: subByCompany.get(String(c._id)) || null,
    activeLocations: locCountByCompany.get(String(c._id)) || 0,
  }));
  sendList(res, data, { page, limit, total, totalPages });
});

const createCompanySchema = z.object({
  companyName: z.string().trim().min(2, 'Company name must be at least 2 characters'),
  companyEmail: z.string().trim().email('Valid company email is required').optional(),
  email: z.string().trim().email().optional(),
  phone: optionalPhoneSchema(),
  address: z.string().optional().default(''),
  city: z.string().optional().default(''),
  state: z.string().optional().default(''),
  postalCode: optionalPostalCodeSchema(),
  officeName: z.string().optional(),
  planSlug: z.string().optional(),
  planId: z.string().optional(),
  subscriptionStatus: z.enum(['trial', 'active']).optional().default('trial'),
  billingCycle: z.enum(['monthly', 'annual', 'manual']).optional().default('manual'),
  months: z.number().int().min(1).max(36).optional().default(1),
  adminName: z.string().trim().min(2, 'Owner full name must be at least 2 characters'),
  adminEmail: z.string().trim().email('Valid owner work email is required'),
  adminPhone: optionalPhoneSchema(),
  password: z.string({ required_error: 'Password is required' }).min(8, 'Password must be at least 8 characters'),
});

function generateCompanyCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  const buf = require('crypto').randomBytes(6);
  for (let i = 0; i < 6; i++) suffix += chars[buf[i] % chars.length];
  return `ENT-${suffix}`;
}

const createCompany = asyncHandler(async (req, res) => {
  const data = createCompanySchema.parse(req.body);
  const companyEmail = (data.companyEmail || data.email || '').toLowerCase();
  if (!companyEmail) throw new ApiError(400, 'Company email is required', 'VALIDATION_ERROR');
  const adminEmail = data.adminEmail.toLowerCase();

  const existingCompany = await Company.findOne({ email: companyEmail }).select('_id').lean();
  if (existingCompany) throw new ApiError(409, 'A company with this company email already exists', 'DUPLICATE');

  const existingUser = await User.findOne({ email: adminEmail }).select('_id role').lean();
  if (existingUser) {
    throw new ApiError(409, existingUser.role === 'super_admin'
      ? 'This email is reserved for a platform account'
      : 'An account with this owner email already exists', 'DUPLICATE');
  }

  let plan = null;
  if (data.planId) plan = await SubscriptionPlan.findById(data.planId);
  if (!plan && data.planSlug) plan = await SubscriptionPlan.findOne({ slug: data.planSlug, isActive: true });
  if (!plan) plan = await SubscriptionPlan.findOne({ slug: 'starter', isActive: true }) || await SubscriptionPlan.findOne({ isActive: true }).sort({ monthlyPrice: 1 });
  if (!plan) throw new ApiError(500, 'No subscription plan is configured', 'NO_PLAN');

  let companyCode = generateCompanyCode();
  while (await Company.findOne({ companyCode }).select('_id').lean()) {
    companyCode = generateCompanyCode();
  }

  const passwordHash = await User.hashPassword(data.password);
  const rawActivationToken = randomToken(32);
  const activationTokenHash = sha256(rawActivationToken);
  const activationTokenExpires = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const isPaidActive = data.subscriptionStatus === 'active';
  const amount = isPaidActive ? (data.billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice) : 0;

  const { company, office, subscription, owner } = await runInTransaction(async (session) => {
    const sOpts = session ? { session } : {};
    const [createdCompany] = await Company.create([{
      companyName: data.companyName,
      companyCode,
      email: companyEmail,
      phone: data.phone,
      address: data.address,
      city: data.city,
      state: data.state,
      postalCode: data.postalCode,
      country: 'India',
      status: 'active',
    }], sOpts);

    const createdSub = await applyPlan(createdCompany._id, plan, {
      billingCycle: data.billingCycle,
      months: data.months,
      paymentStatus: isPaidActive ? 'paid' : 'trial',
      subscriptionStatus: data.subscriptionStatus,
      amount,
      session,
    });
    createdCompany.subscriptionId = createdSub._id;

    if (isPaidActive && amount > 0) {
      await Invoice.create([{
        companyId: createdCompany._id,
        subscriptionId: createdSub._id,
        amount,
        status: 'paid',
        paidAt: new Date(),
      }], sOpts);
    }

    const [createdOffice] = await Location.create([{
      companyId: createdCompany._id,
      locationId: `LOC-${companyCode}-001`,
      locationName: (data.officeName || data.companyName).trim(),
      address: data.address,
      city: data.city,
      state: data.state,
      postalCode: data.postalCode,
      country: 'India',
      contactPerson: data.adminName,
      contactEmail: companyEmail,
      contactPhone: data.phone || data.adminPhone || '',
      activationStatus: 'active',
      verificationStatus: 'verified',
    }], sOpts);

    const [createdOwner] = await User.create([{
      companyId: createdCompany._id,
      assignedLocations: [createdOffice._id],
      fullName: data.adminName,
      email: adminEmail,
      phone: data.adminPhone,
      passwordHash,
      role: 'company_admin',
      status: 'active',
      emailVerified: true,
      canInviteVisitors: true,
      activationTokenHash,
      activationTokenExpires,
    }], sOpts);

    return { company: createdCompany, office: createdOffice, subscription: createdSub, owner: createdOwner };
  });

  await audit(
    req,
    'COMPANY_CREATED',
    'Company',
    company._id,
    { companyCode: company.companyCode, plan: plan.slug, ownerEmail: adminEmail, officeId: office._id },
    { companyId: company._id, description: `Super Admin created company & office ${company.companyName} (${company.companyCode})` }
  );

  const activationUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${rawActivationToken}&email=${encodeURIComponent(adminEmail)}&mode=activate`;
  await sendEmail({
    companyId: company._id,
    recipient: adminEmail,
    type: 'company_owner_invitation',
    subject: `Welcome to EntryMate — Your ${company.companyName} workspace is ready`,
    body: `Hello ${owner.fullName},\n\nYour EntryMate workspace and office for ${company.companyName} (${company.companyCode}) are ready on the ${plan.planName} (${data.subscriptionStatus}) plan.\n\nLog in with your email (${adminEmail}) at ${process.env.FRONTEND_URL || 'http://localhost:5173'}/login to add your gates, employees, and guards — or use this link to activate / set your own password (valid 7 days):\n${activationUrl}\n\n— EntryMate`,
  });

  res.status(201).json({
    success: true,
    data: {
      company,
      office,
      subscription: await subscription.populate('planId'),
      owner: publicUser(owner),
    },
  });
});

const getCompany = asyncHandler(async (req, res) => {
  const company = await Company.findById(req.params.id).lean();
  if (!company) throw new ApiError(404, 'Company not found');
  const [sub, locations, gates, users, recentVisitors] = await Promise.all([
    Subscription.findOne({ companyId: company._id }).populate('planId').lean(),
    Location.find({ companyId: company._id }).lean(),
    Gate.find({ companyId: company._id }).lean(),
    User.find({ companyId: company._id }).select('-passwordHash -refreshTokenHash -passwordResetTokenHash -activationTokenHash').lean(),
    VisitorInvitation.find({ companyId: company._id }).sort({ createdAt: -1 }).limit(10)
      .populate('visitorId').populate('hostUserId', 'fullName').populate('gateId', 'gateName').lean(),
  ]);
  res.json({ success: true, data: { company, subscription: sub, locations, gates, users, recentVisitors } });
});

const updateCompany = asyncHandler(async (req, res) => {
  const data = z.object({
    companyName: z.string().trim().min(2, 'Company name must be at least 2 characters').optional(),
    email: z.string().trim().email('Enter a valid email address').optional(),
    phone: updatePhoneSchema(),
    address: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    postalCode: updatePostalCodeSchema(),
    status: z.enum(['active', 'suspended'], { message: 'Please select a valid company status' }).optional(),
  }).parse(req.body);
  if (data.email) {
    data.email = data.email.toLowerCase();
    const clash = await Company.findOne({ email: data.email, _id: { $ne: req.params.id } }).select('_id').lean();
    if (clash) throw new ApiError(409, 'Another company already uses this email', 'DUPLICATE');
  }
  const company = await Company.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!company) throw new ApiError(404, 'Company not found');
  // Sync single office profile
  const officePatch = {};
  if (data.companyName !== undefined) officePatch.locationName = data.companyName;
  if (data.email !== undefined) officePatch.contactEmail = data.email;
  if (data.phone !== undefined) officePatch.contactPhone = data.phone;
  if (data.address !== undefined) officePatch.address = data.address;
  if (data.city !== undefined) officePatch.city = data.city;
  if (data.state !== undefined) officePatch.state = data.state;
  if (data.postalCode !== undefined) officePatch.postalCode = data.postalCode;
  if (Object.keys(officePatch).length) {
    await Location.findOneAndUpdate({ companyId: company._id }, officePatch);
  }
  if (data.status === 'suspended') await User.updateMany({ companyId: company._id }, { refreshTokenHash: null });
  await audit(req, 'admin.company_updated', 'Company', company._id, data, { companyId: company._id, description: `Super Admin updated company ${company.companyName}` });
  res.json({ success: true, data: company });
});

const setCompanyStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['active', 'suspended']) }).parse(req.body);
  const company = await Company.findByIdAndUpdate(req.params.id, { status }, { new: true });
  if (!company) throw new ApiError(404, 'Company not found');
  if (status === 'suspended') await User.updateMany({ companyId: company._id }, { refreshTokenHash: null });
  await audit(req, 'admin.company_status', 'Company', company._id, { status });
  res.json({ success: true, data: company });
});

const listPlans = asyncHandler(async (req, res) => {
  const plans = await SubscriptionPlan.find().sort({ monthlyPrice: 1 }).lean();
  res.json({ success: true, data: plans });
});

const planSchema = z.object({
  planName: z.string({ required_error: 'Plan name is required' }).trim().min(2, 'Plan name must be at least 2 characters'),
  monthlyPrice: z.number({ invalid_type: 'Monthly price must be a number' }).min(0, 'Monthly price cannot be negative'),
  annualPrice: z.number().min(0, 'Annual price cannot be negative').optional(),
  locationLimit: z.number({ invalid_type: 'Location limit must be a number' }).int().min(0, 'Location limit cannot be negative'),
  gateLimit: z.number({ invalid_type: 'Gate limit must be a number' }).int().min(0, 'Gate limit cannot be negative'),
  staffLimit: z.number().int().min(0, 'Staff limit cannot be negative').optional(), guardLimit: z.number().int().min(0, 'Guard limit cannot be negative').optional(),
  features: z.array(z.string()).optional(), isActive: z.boolean().optional(), isCustom: z.boolean().optional(),
});
const createPlan = asyncHandler(async (req, res) => {
  const data = planSchema.parse(req.body);
  const slug = data.planName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const plan = await SubscriptionPlan.create({ ...data, slug, staffLimit: data.staffLimit ?? 10, guardLimit: data.guardLimit ?? 5, annualPrice: data.annualPrice ?? data.monthlyPrice * 10 });
  await cache.del('public:plans');
  await audit(req, 'admin.plan_created', 'SubscriptionPlan', plan._id);
  res.status(201).json({ success: true, data: plan });
});
const updatePlan = asyncHandler(async (req, res) => {
  const data = planSchema.partial().parse(req.body);
  const plan = await SubscriptionPlan.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
  if (!plan) throw new ApiError(404, 'Plan not found');
  await cache.del('public:plans');
  await audit(req, 'admin.plan_updated', 'SubscriptionPlan', plan._id, data);
  res.json({ success: true, data: plan });
});

const listSubscriptions = asyncHandler(async (req, res) => {
  const total = await Subscription.countDocuments();
  const { page, limit, skip, totalPages } = paginate(req, total);
  const subs = await Subscription.find().sort({ createdAt: -1 }).skip(skip).limit(limit)
    .populate('planId').populate('companyId', 'companyName companyCode status').lean();
  sendList(res, subs, { page, limit, total, totalPages });
});

const listSubscriptionPeriods = asyncHandler(async (req, res) => {
  // Existing installations retain the latest known period when history is first opened.
  for await (const sub of Subscription.find({ currentPeriodId: null }).cursor()) {
    await ensureCurrentPeriod(sub);
  }
  const includeVoided = req.query.includeVoided === 'true';
  const periodQuery = includeVoided ? {} : { voidedAt: null };
  const total = await SubscriptionPeriod.countDocuments(periodQuery);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const periods = await SubscriptionPeriod.find(periodQuery).sort({ startDate: -1, createdAt: -1 })
    .skip(skip).limit(limit).populate('companyId', 'companyName companyCode').lean();
  const companyIds = periods.filter((p) => p.companyId).map((p) => p.companyId._id);
  const counts = await SubscriptionPeriod.aggregate([
    { $match: { companyId: { $in: companyIds }, voidedAt: null } },
    { $group: { _id: '$companyId', count: { $sum: 1 } } },
  ]);
  const byCompany = new Map(counts.map((c) => [String(c._id), c.count]));
  const now = new Date();
  const rows = periods.map((p) => ({
    ...p,
    companyPeriodCount: byCompany.get(String(p.companyId?._id)) || 0,
    isCurrent: !p.closedAt && !p.voidedAt,
    deletionBlocked: !p.closedAt && !p.voidedAt && p.subscriptionStatus === 'active' && p.endDate > now,
    displayStatus: p.voidedAt ? 'deleted' : p.endDate <= now ? 'expired' : p.closedAt ? 'previous'
      : p.startDate > now ? 'scheduled' : p.subscriptionStatus,
  }));
  sendList(res, rows, { page, limit, total, totalPages });
});

const deleteSubscriptionPeriod = asyncHandler(async (req, res) => {
  const { reason, restorePrevious = false } = z.object({
    reason: z.string().trim().min(3).max(500),
    restorePrevious: z.boolean().optional(),
  }).parse(req.body);
  const result = await runInTransaction(async (session) => {
    const options = session ? { session } : {};
    const period = await SubscriptionPeriod.findOne({ _id: req.params.id, voidedAt: null }).session(session || null);
    if (!period) throw new ApiError(404, 'Subscription period not found or already deleted');
    const sub = await Subscription.findById(period.subscriptionId).session(session || null);
    if (!sub) throw new ApiError(404, 'Subscription not found');
    const now = new Date();
    if (String(sub.currentPeriodId) === String(period._id) &&
        sub.subscriptionStatus === 'active' && sub.endDate > now) {
      throw new ApiError(409, 'The current active subscription cannot be deleted.');
    }
    period.voidedAt = now;
    period.voidedBy = req.user._id;
    period.voidReason = reason;
    period.closedAt = period.closedAt || now;
    await period.save(options);
    let restored = false;
    if (String(sub.currentPeriodId) === String(period._id)) {
      await RenewalRequest.updateMany(
        { subscriptionId: sub._id, status: 'pending' },
        { $set: { status: 'declined', reviewedBy: req.user._id, reviewNote: ('Subscription period deleted: ' + reason).slice(0, 500) } },
        options
      );
      const previous = restorePrevious ? await SubscriptionPeriod.findOne({
        subscriptionId: sub._id, _id: { $ne: period._id }, voidedAt: null,
      }).sort({ createdAt: -1, _id: -1 }).session(session || null) : null;
      if (previous) {
        for (const key of ['planId', 'startDate', 'endDate', 'billingCycle', 'paymentStatus', 'subscriptionStatus',
          'amount', 'locationLimitSnapshot', 'gateLimitSnapshot', 'userLimitSnapshot', 'guardLimitSnapshot']) {
          sub[key] = previous[key];
        }
        if (sub.endDate <= now && ['active', 'trial'].includes(sub.subscriptionStatus)) sub.subscriptionStatus = 'expired';
        sub.currentPeriodId = previous._id;
        previous.closedAt = null;
        await previous.save(options);
        restored = true;
      } else {
        sub.subscriptionStatus = 'cancelled';
        sub.endDate = now;
      }
      await sub.save(options);
    }
    return { companyId: period.companyId, restored };
  });
  await audit(req, 'admin.subscription_period_deleted', 'SubscriptionPeriod', req.params.id,
    { reason, restoredPrevious: result.restored }, { companyId: result.companyId });
  res.json({ success: true, data: { restoredPrevious: result.restored } });
});

function companyInvoiceSnapshot(company) {
  return {
    companyName: company?.companyName || '',
    email: company?.email || '',
    address: company?.address || '',
    city: company?.city || '',
    state: company?.state || '',
    postalCode: company?.postalCode || '',
    gstin: company?.gstin || '',
  };
}

const assignSubscription = asyncHandler(async (req, res) => {
  const { companyId, planId, billingCycle = 'monthly', months = 1, subscriptionStatus = 'active', paymentStatus = 'paid' } =
    z.object({
      companyId: z.string(), planId: z.string(), billingCycle: z.enum(['monthly', 'annual', 'manual']).optional(),
      months: z.number().int().min(1).max(36).optional(),
      subscriptionStatus: z.enum(['trial', 'active', 'past_due', 'expired', 'cancelled', 'suspended']).optional(),
      paymentStatus: z.enum(['paid', 'pending', 'failed', 'trial']).optional(),
    }).parse(req.body);
  const company = await Company.findById(companyId);
  if (!company) throw new ApiError(404, 'Company not found');
  const plan = await SubscriptionPlan.findById(planId);
  if (!plan) throw new ApiError(404, 'Plan not found');
  const baseAmount = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
  const amounts = calculateInvoiceAmounts(baseAmount);
  const sub = await applyPlan(companyId, plan, { billingCycle, months, paymentStatus, subscriptionStatus, amount: baseAmount, carryForward: true });
  await Invoice.create({
    companyId,
    subscriptionId: sub._id,
    amount: amounts.totalAmount,
    status: paymentStatus === 'paid' ? 'paid' : 'pending',
    paidAt: paymentStatus === 'paid' ? new Date() : null,
    paymentGateway: 'manual',
    invoiceNumber: await nextInvoiceNumber(),
    planId: plan._id,
    planName: plan.planName,
    billingCycle,
    action: 'manual',
    currency: 'INR',
    planPrice: amounts.subtotal,
    creditApplied: 0,
    subtotal: amounts.subtotal,
    gstRate: amounts.gstRate,
    gstAmount: amounts.gstAmount,
    totalAmount: amounts.totalAmount,
    companySnapshot: companyInvoiceSnapshot(company),
  });
  await audit(req, 'admin.subscription_assigned', 'Subscription', sub._id, { planId, billingCycle, months });
  emitCompanyAdmins(companyId, 'company:subscription_updated', { title: 'Subscription updated', message: `${plan.planName} plan assigned`, subscriptionId: sub._id });
  emitSuperAdmin('admin:subscription_updated', { companyId, subscriptionId: sub._id });
  res.json({ success: true, data: await sub.populate('planId') });
});

const extendSubscription = asyncHandler(async (req, res) => {
  const { months, billingCycle } = z.object({
    months: z.number().int().min(1).max(36),
    billingCycle: z.enum(['monthly', 'annual']).optional(),
  }).parse(req.body);
  const sub = await Subscription.findById(req.params.id);
  if (!sub) throw new ApiError(404, 'Subscription not found');
  await ensureCurrentPeriod(sub);
  const base = new Date(sub.endDate) > new Date() ? new Date(sub.endDate) : new Date();
  const periodStart = new Date(base);
  const day = base.getUTCDate();
  base.setUTCDate(1);
  base.setUTCMonth(base.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  base.setUTCDate(Math.min(day, lastDay));
  sub.endDate = base;
  const plan = await SubscriptionPlan.findById(sub.planId);
  if (!plan) throw new ApiError(404, 'Plan not found');
  if (billingCycle && billingCycle !== sub.billingCycle) {
    sub.billingCycle = billingCycle;
    if (!plan.isCustom) sub.amount = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
  }
  if (sub.subscriptionStatus === 'expired') sub.subscriptionStatus = 'active';
  await recordPeriod(sub, 'renewal', null, { startDate: periodStart });
  const company = await Company.findById(sub.companyId);
  const billingMonths = sub.billingCycle === 'annual' ? (months / 12) : months;
  const baseAmount = plan.isCustom
    ? Number(sub.amount || 0) * billingMonths
    : (sub.billingCycle === 'annual' ? Number(plan.annualPrice || 0) : Number(plan.monthlyPrice || 0)) * billingMonths;
  const amounts = calculateInvoiceAmounts(baseAmount);
  await Invoice.create({
    companyId: sub.companyId,
    subscriptionId: sub._id,
    amount: amounts.totalAmount,
    status: 'paid',
    paidAt: new Date(),
    paymentGateway: 'manual',
    invoiceNumber: await nextInvoiceNumber(),
    planId: plan._id,
    planName: plan.planName,
    billingCycle: sub.billingCycle,
    action: 'renew',
    currency: 'INR',
    planPrice: amounts.subtotal,
    creditApplied: 0,
    subtotal: amounts.subtotal,
    gstRate: amounts.gstRate,
    gstAmount: amounts.gstAmount,
    totalAmount: amounts.totalAmount,
    companySnapshot: companyInvoiceSnapshot(company),
  });
  await audit(req, 'admin.subscription_extended', 'Subscription', sub._id, { months, billingCycle: sub.billingCycle });
  emitCompanyAdmins(sub.companyId, 'company:subscription_updated', { title: 'Subscription extended', message: `Extended by ${months} month(s)`, subscriptionId: sub._id });
  emitSuperAdmin('admin:subscription_updated', { companyId: sub.companyId, subscriptionId: sub._id });
  res.json({ success: true, data: sub });
});

const setSubscriptionExpiry = asyncHandler(async (req, res) => {
  const { expiryDate } = z.object({ expiryDate: z.string().date() }).parse(req.body);
  const sub = await Subscription.findById(req.params.id);
  if (!sub) throw new ApiError(404, 'Subscription not found');
  await ensureCurrentPeriod(sub);
  const previousEndDate = sub.endDate;
  const endDate = new Date(expiryDate + 'T23:59:59.999Z');
  sub.endDate = endDate;
  if (endDate <= new Date() && ['active', 'trial'].includes(sub.subscriptionStatus)) {
    sub.subscriptionStatus = 'expired';
  } else if (endDate > new Date() && sub.subscriptionStatus === 'expired') {
    sub.subscriptionStatus = 'active';
  }
  await sub.save();
  await syncCurrentPeriod(sub);
  await audit(req, 'admin.subscription_expiry_changed', 'Subscription', sub._id, { previousEndDate, endDate });
  res.json({ success: true, data: sub });
});

const listLocations = asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.status) q.activationStatus = req.query.status;
  if (req.query.companyId) q.companyId = req.query.companyId;
  const total = await Location.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const locs = await Location.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit)
    .populate('companyId', 'companyName companyCode').lean();
  sendList(res, locs, { page, limit, total, totalPages });
});

const setLocationActivation = asyncHandler(async (req, res) => {
  const { activationStatus } = z.object({ activationStatus: z.enum(['active', 'inactive', 'suspended', 'pending_verification']) }).parse(req.body);
  const loc = await Location.findById(res.locals?.locId || req.params.id);
  if (!loc) throw new ApiError(404, 'Location not found');
  loc.activationStatus = activationStatus;
  if (activationStatus === 'active') loc.verificationStatus = 'verified';
  await loc.save();
  await audit(req, 'admin.location_activation', 'Location', loc._id, { activationStatus });
  res.json({ success: true, data: loc });
});

const transactions = asyncHandler(async (req, res) => {
  const total = await Invoice.countDocuments();
  const { page, limit, skip, totalPages } = paginate(req, Math.max(total, 1));
  const [invoices, collectedAgg] = await Promise.all([
    Invoice.find().sort({ createdAt: -1 }).skip(skip).limit(req.query.limit ? limit : 100)
      .populate('companyId', 'companyName companyCode').populate('subscriptionId').lean(),
    Invoice.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]),
  ]);
  const collected = collectedAgg[0]?.total || 0;
  res.json({ success: true, data: { invoices, collected }, meta: { page, limit: req.query.limit ? limit : 100, total, totalPages } });
});

const auditLogs = asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.companyId) q.companyId = req.query.companyId;
  if (req.query.cursor !== undefined) {
    const result = await cursorPaginateQuery(AuditLog, q, {
      cursor: req.query.cursor,
      limit: req.query.limit,
      sortField: 'timestamp',
      sortOrder: -1,
      populate: [
        ['userId', 'fullName email role'],
        ['companyId', 'companyName companyCode'],
      ],
    });
    return sendList(res, result.items, result.meta);
  }
  const total = await AuditLog.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const logs = await AuditLog.find(q).sort({ timestamp: -1 }).skip(skip).limit(limit)
    .populate('userId', 'fullName email role')
    .populate('companyId', 'companyName companyCode').lean();
  sendList(res, logs, { page, limit, total, totalPages });
});

const getMetrics = asyncHandler(async (_req, res) => {
  const [queue, metrics] = await Promise.all([getQueueStats(), Promise.resolve(getMetricsSnapshot())]);
  res.json({
    success: true,
    data: {
      ...metrics,
      cache: cache.cacheStats(),
      queue,
      recentAlerts: getRecentAlerts(),
    },
  });
});

const listDlqJobs = asyncHandler(async (req, res) => {
  const q = {};
  if (req.query.status) q.status = req.query.status;
  const total = await DeadLetterJob.countDocuments(q);
  const { page, limit, skip, totalPages } = paginate(req, total);
  const jobs = await DeadLetterJob.find(q).sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
  sendList(res, jobs, { page, limit, total, totalPages });
});

const replayDlq = asyncHandler(async (req, res) => {
  const doc = await replayDeadLetterJob(req.params.id);
  if (!doc) throw new ApiError(404, 'Dead-letter job not found', 'NOT_FOUND');
  await audit(req, 'admin.dlq_replayed', 'DeadLetterJob', doc._id, { jobName: doc.jobName });
  res.json({ success: true, data: doc });
});

const resolveDlq = asyncHandler(async (req, res) => {
  const doc = await DeadLetterJob.findByIdAndUpdate(req.params.id, { status: 'resolved' }, { new: true });
  if (!doc) throw new ApiError(404, 'Dead-letter job not found', 'NOT_FOUND');
  await audit(req, 'admin.dlq_resolved', 'DeadLetterJob', doc._id, { jobName: doc.jobName });
  res.json({ success: true, data: doc });
});

const platformSettings = asyncHandler(async (req, res) => {
  res.json({
    success: true, data: {
      cashfreeConfigured: isCashfreeConfigured(),
      cashfreeEnv: cashfreeEnv(),
      emailProvider: process.env.RESEND_API_KEY ? 'Resend' : 'Console (RESEND_API_KEY not set)',
      otpExpiryMinutes: parseInt(process.env.OTP_EXPIRY_MINUTES || '30', 10),
      passValidityHours: parseInt(process.env.PASS_VALIDITY_HOURS || '12', 10),
    },
  });
});

module.exports = { dashboard, listCompanies, createCompany, getCompany, updateCompany, setCompanyStatus, listPlans, createPlan, updatePlan, listSubscriptions, listSubscriptionPeriods, deleteSubscriptionPeriod, assignSubscription, extendSubscription, setSubscriptionExpiry, listLocations, setLocationActivation, transactions, auditLogs, platformSettings, getMetrics, listDlqJobs, replayDlq, resolveDlq };
