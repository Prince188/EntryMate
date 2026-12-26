const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const mongoose = require('mongoose');
const auth = require('../controllers/authController');
const admin = require('../controllers/adminController');
const company = require('../controllers/companyController');
const visitor = require('../controllers/visitorController');
const gate = require('../controllers/gateController');
const reports = require('../controllers/reportController');
const renewals = require('../controllers/renewalController');
const billing = require('../controllers/billingController');
const { requireAuth, requireRole, requireCompany } = require('../middleware/auth');
const { verifyCookieMutationOrigin } = require('../middleware/security');
const { idempotencyMiddleware } = require('../middleware/idempotency');
const cache = require('../services/cacheService');
const { getMetricsSnapshot } = require('../services/metricsService');
const { getQueueStats } = require('../services/queueService');
const { ApiError } = require('../utils/helpers');

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 5000 : Number(process.env.API_RATE_LIMIT_MAX || 300),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Slow down and try again.' },
});
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, code: 'RATE_LIMITED', message: 'Too many attempts. Try again later.' } });
const publicLimiter = rateLimit({ windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { success: false, code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' } });
const otpLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, code: 'RATE_LIMITED', message: 'Too many verification attempts. Wait a minute and retry.' } });
const idempotent = idempotencyMiddleware();

router.use(apiLimiter);

const { HR_MANAGER_ROLES, COMPANY_STAFF_ROLES } = require('../models/User');
const adminOnly = [requireAuth, requireRole('super_admin')];
const companyAuth = [requireAuth, requireCompany];
const companyAdmin = [requireAuth, requireCompany, requireRole('company_admin', 'super_admin')];
const adminHr = [requireAuth, requireCompany, requireRole('company_admin', ...HR_MANAGER_ROLES, 'super_admin')];
const guardOrSupervisor = [requireAuth, requireCompany, requireRole('security_guard', 'security_supervisor')];
const staff = [requireAuth, requireCompany, requireRole(...COMPANY_STAFF_ROLES, 'super_admin')];
const staffPlusSupervisor = [requireAuth, requireCompany, requireRole(...COMPANY_STAFF_ROLES, 'security_supervisor', 'security_guard', 'super_admin')];

// health
router.get('/health', (req, res) => res.json({ success: true, status: 'ok', service: 'entrymate-api', time: new Date().toISOString() }));
router.get('/ready', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) throw new Error('Database unavailable');
    await mongoose.connection.db.admin().ping();
    res.json({ success: true, status: 'ready' });
  } catch {
    res.status(503).json({ success: false, status: 'unavailable' });
  }
});

// metrics (guarded by METRICS_TOKEN in production, or open in dev/test)
router.get('/metrics', async (req, res) => {
  const token = process.env.METRICS_TOKEN;
  if (process.env.NODE_ENV === 'production' && (!token || req.headers['x-metrics-token'] !== token)) {
    return res.status(403).json({ success: false, code: 'FORBIDDEN', message: 'Metrics access denied' });
  }
  const queue = await getQueueStats();
  res.json({ success: true, data: { ...getMetricsSnapshot(), cache: cache.cacheStats(), queue } });
});

// ---------- Auth ----------
router.post('/auth/register-company', authLimiter, auth.registerCompany);
router.post('/auth/login', authLimiter, auth.login);
router.post('/auth/refresh', verifyCookieMutationOrigin, auth.refresh);
router.post('/auth/logout', verifyCookieMutationOrigin, auth.logout);
router.post('/auth/forgot-password', authLimiter, auth.forgotPassword);
router.post('/auth/reset-password', authLimiter, auth.resetPassword);
router.get('/auth/activate-account', auth.verifyActivationToken);
router.post('/auth/activate-account', authLimiter, auth.activateAccount);
router.get('/auth/me', requireAuth, auth.me);

// public plans (for pricing page, cached in Redis/memory)
router.get('/public/plans', async (req, res, next) => {
  try {
    const plans = await cache.wrap('public:plans', 300, async () => {
      const { SubscriptionPlan } = require('../models/Subscription');
      return SubscriptionPlan.find({ isActive: true }).sort({ monthlyPrice: 1 }).lean();
    });
    res.json({ success: true, data: plans });
  } catch (e) { next(e); }
});

// ---------- Super Admin ----------
router.get('/admin/dashboard', ...adminOnly, admin.dashboard);
router.get('/admin/companies', ...adminOnly, admin.listCompanies);
router.post('/admin/companies', ...adminOnly, admin.createCompany);
router.get('/admin/companies/:id', ...adminOnly, admin.getCompany);
router.patch('/admin/companies/:id', ...adminOnly, admin.updateCompany);
router.patch('/admin/companies/:id/status', ...adminOnly, admin.setCompanyStatus);
router.get('/admin/subscriptions', ...adminOnly, admin.listSubscriptions);
router.get('/admin/subscription-periods', ...adminOnly, admin.listSubscriptionPeriods);
router.delete('/admin/subscription-periods/:id', ...adminOnly, admin.deleteSubscriptionPeriod);
router.get('/admin/renewal-requests', ...adminOnly, renewals.listPending);
router.patch('/admin/renewal-requests/:id', ...adminOnly, renewals.reviewRequest);
router.post('/admin/subscriptions', ...adminOnly, admin.assignSubscription);
router.patch('/admin/subscriptions/:id/extend', ...adminOnly, admin.extendSubscription);
router.patch('/admin/subscriptions/:id/expiry', ...adminOnly, admin.setSubscriptionExpiry);
router.get('/admin/plans', ...adminOnly, admin.listPlans);
router.post('/admin/plans', ...adminOnly, admin.createPlan);
router.patch('/admin/plans/:id', ...adminOnly, admin.updatePlan);
router.get('/admin/locations', ...adminOnly, admin.listLocations);
router.patch('/admin/locations/:id/activation', ...adminOnly, admin.setLocationActivation);
router.get('/admin/transactions', ...adminOnly, admin.transactions);
router.get('/admin/audit-logs', ...adminOnly, admin.auditLogs);
router.get('/admin/settings', ...adminOnly, admin.platformSettings);
router.get('/admin/metrics', ...adminOnly, admin.getMetrics);
router.get('/admin/dlq', ...adminOnly, admin.listDlqJobs);
router.post('/admin/dlq/:id/replay', ...adminOnly, admin.replayDlq);
router.patch('/admin/dlq/:id/resolve', ...adminOnly, admin.resolveDlq);

// ---------- Company ----------
router.get('/companies/me', ...companyAuth, company.getMyCompany);
router.patch('/companies/me', ...companyAdmin, company.updateMyCompany);
router.get('/companies/dashboard', ...staffPlusSupervisor, company.companyDashboard);
router.get('/companies/subscription', ...staffPlusSupervisor, company.mySubscription);
router.get('/companies/renewal-requests', ...companyAdmin, renewals.myRequests);
router.post('/companies/renewal-requests', ...companyAdmin, renewals.requestRenewal);
router.post('/companies/subscription/change-plan', ...companyAdmin, company.changePlan);
router.get('/companies/audit-logs', ...companyAdmin, company.companyAuditLogs);
router.get('/companies/notifications', ...companyAdmin, company.listNotifications);
router.post('/companies/notifications/:id/retry', ...companyAdmin, company.retryNotificationById);

// ---------- Billing / Cashfree payments ----------
router.get('/billing/quote', ...companyAdmin, billing.quoteCheckout);
router.post('/billing/checkout-order', ...companyAdmin, idempotent, billing.createCheckoutOrder);
router.post('/billing/verify-order', ...companyAdmin, billing.verifyOrder);
router.get('/billing/invoices/:id/pdf', requireAuth, requireRole('company_admin', 'super_admin'), billing.downloadInvoicePdf);
router.post('/webhooks/cashfree', billing.cashfreeWebhook);

// Office / Location (1 office per company)
router.post('/locations', ...companyAdmin, company.createLocation);
router.get('/locations', ...staffPlusSupervisor, company.listLocations);
router.get('/locations/:id', ...staffPlusSupervisor, company.getLocation);
router.patch('/locations/:id', ...companyAdmin, company.updateLocation);
router.post('/locations/:id/activate', ...companyAdmin, company.activateLocation);
router.post('/locations/:id/deactivate', ...companyAdmin, company.deactivateLocation);

// Gates (multiple gates inside the single office)
router.post('/gates', ...companyAdmin, company.createGate);
router.get('/gates', ...staffPlusSupervisor, company.listGates);
router.get('/gates/:id', ...staffPlusSupervisor, company.getGate);
router.patch('/gates/:id', ...companyAdmin, company.updateGate);
router.patch('/gates/:id/status', ...companyAdmin, company.setGateStatus);

// Users
router.post('/users', ...companyAdmin, company.createUser);
router.get('/users', ...staffPlusSupervisor, company.listUsers);
router.get('/users/:id', ...staff, company.getUser);
router.patch('/users/:id', ...companyAdmin, company.updateUser);
router.patch('/users/:id/status', ...companyAdmin, company.setUserStatus);

// ---------- Visitors / invitations / links / approvals ----------
router.post('/visitors/invitations', ...staff, idempotent, visitor.createInvitation);
router.post('/visitors/bulk-import', ...adminHr, visitor.bulkImportInvitations);
router.get('/visitors', ...staff, visitor.listVisitors);
router.get('/visitors/:id', ...staff, visitor.getVisitor);
router.patch('/visitors/:id/cancel', ...staff, visitor.cancelInvitation);
router.post('/visitors/:id/regenerate-pass', ...staff, visitor.regeneratePass);
router.patch('/visitors/:id/reschedule', ...staff, visitor.rescheduleInvitation);
router.post('/visitors/:id/check-out', ...staff, gate.staffCheckOut);
router.patch('/visitors/:id/blacklist', ...adminHr, visitor.setBlacklist);

router.post('/registration-links', ...staff, visitor.createLink);
router.get('/registration-links', ...staff, visitor.listLinks);
router.get('/registration-links/:id/submissions', ...staff, visitor.linkSubmissions);
router.patch('/registration-links/:id', ...staff, visitor.updateLink);
router.delete('/registration-links/:id', ...staff, visitor.deleteLink);

router.get('/approvals/pending', ...staff, visitor.listPending);
router.post('/approvals/:id/approve', ...staff, visitor.approve);
router.post('/approvals/:id/reject', ...staff, visitor.reject);

// Public registration (no auth, token-scoped, rate-limited)
router.get('/public/registration/:token', publicLimiter, visitor.getPublicLink);
router.post('/public/registration/:token/submit', publicLimiter, visitor.submitPublic);

// ---------- Gate operations ----------
router.get('/gate/dashboard', ...guardOrSupervisor, gate.gateDashboard);
router.post('/gate/verify-otp', ...guardOrSupervisor, otpLimiter, gate.verifyOtp);
router.post('/gate/verify-qr', ...guardOrSupervisor, otpLimiter, gate.verifyQr);
router.post('/gate/check-in', ...guardOrSupervisor, idempotent, gate.checkIn);
router.post('/gate/check-out', ...guardOrSupervisor, idempotent, gate.checkOut);
router.post('/gate/manual-check-out/:id', ...companyAdmin, gate.manualCheckOut);
router.post('/gate/clear-stale', requireAuth, requireCompany, requireRole('company_admin', 'security_supervisor'), gate.clearStale);
router.post('/gate/scan-checkout', ...guardOrSupervisor, idempotent, gate.scanCheckout);
router.get('/gate/current-visitors', ...guardOrSupervisor, gate.currentVisitors);
router.get('/gate/expected', ...guardOrSupervisor, gate.expectedVisitors);
router.get('/gate/history', ...guardOrSupervisor, gate.gateHistory);
router.post('/gate/walk-in', ...guardOrSupervisor, idempotent, gate.createWalkIn);

// ---------- Reports ----------
const reportRoles = [requireAuth, requireCompany, requireRole(...COMPANY_STAFF_ROLES, 'security_supervisor', 'super_admin')];
router.get('/reports/visitors', ...reportRoles, reports.visitorsReport);
router.get('/reports/locations', ...reportRoles, reports.locationReport);
router.get('/reports/gates', ...reportRoles, reports.gateReport);
router.get('/reports/departments', ...reportRoles, reports.departmentReport);
router.get('/reports/guards', ...reportRoles, reports.guardReport);
router.get('/reports/entry-exit', ...reportRoles, reports.entryExitReport);

module.exports = router;
