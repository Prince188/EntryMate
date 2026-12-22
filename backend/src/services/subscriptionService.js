const { Subscription } = require('../models/Subscription');
const Company = require('../models/Company');
const { Location, Gate } = require('../models/LocationGate');
const User = require('../models/User');
const { COMPANY_STAFF_ROLES } = require('../models/User');
const { ApiError } = require('../utils/helpers');
const { ensureCurrentPeriod, recordPeriod } = require('./subscriptionHistoryService');

/**
 * Subscription entitlements are snapshotted onto the Subscription document
 * at assign/upgrade time, so changing a plan later does not silently alter
 * entitlements. All limit checks are enforced here on the backend only.
 */
async function getSubscription(companyId) {
  const sub = await Subscription.findOne({ companyId }).populate('planId');
  if (!sub) throw new ApiError(404, 'No subscription found for this company', 'NO_SUBSCRIPTION');
  return sub;
}

async function effectiveLimits(companyId) {
  const sub = await getSubscription(companyId);
  const expired = new Date(sub.endDate) < new Date() && ['active', 'trial'].includes(sub.subscriptionStatus);
  return {
    subscription: sub,
    locationLimit: sub.locationLimitSnapshot,
    gateLimit: sub.gateLimitSnapshot,
    userLimit: sub.userLimitSnapshot,
    guardLimit: sub.guardLimitSnapshot,
    expired,
    usable: sub.subscriptionStatus === 'active' || sub.subscriptionStatus === 'trial',
  };
}

async function assertCanActivateLocation(companyId) {
  const { locationLimit, expired, usable } = await effectiveLimits(companyId);
  if (expired || !usable) {
    throw new ApiError(403, 'Your company subscription is expired or inactive. Renew to activate branches.', 'SUBSCRIPTION_INACTIVE');
  }
  const activeCount = await Location.countDocuments({ companyId, activationStatus: 'active' });
  if (activeCount >= locationLimit) {
    throw new ApiError(403, `Location limit reached (${locationLimit} active location(s) allowed on your plan). Upgrade your subscription to activate more.`, 'LOCATION_LIMIT');
  }
  return activeCount;
}

async function assertCanActivateGate(companyId) {
  const { gateLimit, expired, usable } = await effectiveLimits(companyId);
  if (expired || !usable) {
    throw new ApiError(403, 'Your company subscription is expired or inactive. Renew to activate gates.', 'SUBSCRIPTION_INACTIVE');
  }
  // Count only gates under ACTIVE locations
  const activeLocations = await Location.find({ companyId, activationStatus: 'active' }).select('_id');
  const locIds = activeLocations.map((l) => l._id);
  const activeGates = locIds.length
    ? await Gate.countDocuments({ companyId, locationId: { $in: locIds }, status: 'active' })
    : 0;
  if (activeGates >= gateLimit) {
    throw new ApiError(403, `Gate limit reached (${gateLimit} active gate(s) allowed on your plan). Upgrade your subscription to activate more.`, 'GATE_LIMIT');
  }
  return activeGates;
}

async function assertCanAddUser(companyId, role) {
  const eff = await effectiveLimits(companyId);
  if (eff.expired || !eff.usable) {
    throw new ApiError(403, 'Your company subscription is expired or inactive. Renew to add users.', 'SUBSCRIPTION_INACTIVE');
  }
  const isGuardRole = role === 'security_guard' || role === 'security_supervisor';
  const limit = isGuardRole ? eff.guardLimit : eff.userLimit;
  const query = { companyId, status: { $ne: 'suspended' } };
  if (isGuardRole) query.role = { $in: ['security_guard', 'security_supervisor'] };
  else query.role = { $in: COMPANY_STAFF_ROLES };
  const count = await User.countDocuments(query);
  if (count >= limit) {
    throw new ApiError(403, `${isGuardRole ? 'Security staff' : 'Staff'} limit reached (${limit} on your plan).`, 'USER_LIMIT');
  }
  return count;
}

async function applyPlan(companyId, plan, { billingCycle = 'monthly', months = 1, paymentStatus = 'trial', subscriptionStatus = 'trial', amount = 0, session = null, carryForward = false } = {}) {
  const existing = await Subscription.findOne({ companyId }).session(session || null);
  if (existing) await ensureCurrentPeriod(existing, session);
  const now = new Date();
  const startDate = carryForward && existing && ['active', 'trial'].includes(existing.subscriptionStatus) && new Date(existing.endDate) > now
    ? new Date(existing.endDate) : now;
  const endDate = new Date(startDate);
  const day = endDate.getUTCDate();
  endDate.setUTCDate(1);
  endDate.setUTCMonth(endDate.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() + 1, 0)).getUTCDate();
  endDate.setUTCDate(Math.min(day, lastDay));
  const opts = { upsert: true, new: true, runValidators: true, ...(session ? { session } : {}) };
  const sub = await Subscription.findOneAndUpdate(
    { companyId },
    {
      companyId, planId: plan._id, startDate, endDate, billingCycle, paymentStatus, subscriptionStatus,
      locationLimitSnapshot: plan.locationLimit, gateLimitSnapshot: plan.gateLimit,
      userLimitSnapshot: plan.staffLimit, guardLimitSnapshot: plan.guardLimit, amount,
    },
    opts
  );
  await Company.findByIdAndUpdate(companyId, { subscriptionId: sub._id }, session ? { session } : {});
  await recordPeriod(sub, 'assignment', session);
  return sub;
}

async function usageSummary(companyId) {
  const eff = await effectiveLimits(companyId);
  const [activeLocations, totalLocations, activeGates, staff, guards] = await Promise.all([
    Location.countDocuments({ companyId, activationStatus: 'active' }),
    Location.countDocuments({ companyId }),
    Gate.countDocuments({ companyId, status: 'active' }),
    User.countDocuments({ companyId, role: { $in: COMPANY_STAFF_ROLES }, status: { $ne: 'suspended' } }),
    User.countDocuments({ companyId, role: { $in: ['security_guard', 'security_supervisor'] }, status: { $ne: 'suspended' } }),
  ]);
  return {
    plan: eff.subscription.planId,
    subscription: eff.subscription,
    limits: { locations: eff.locationLimit, gates: eff.gateLimit, staff: eff.userLimit, guards: eff.guardLimit },
    usage: { activeLocations, totalLocations, activeGates, staff, guards },
    expired: eff.expired,
  };
}

module.exports = { getSubscription, effectiveLimits, assertCanActivateLocation, assertCanActivateGate, assertCanAddUser, applyPlan, usageSummary };
