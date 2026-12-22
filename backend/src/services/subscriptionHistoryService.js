const { Subscription, SubscriptionPlan, SubscriptionPeriod } = require('../models/Subscription');

async function periodSnapshot(sub, kind, session) {
  const plan = await SubscriptionPlan.findById(sub.planId).session(session || null).lean();
  return {
    companyId: sub.companyId, subscriptionId: sub._id, planId: sub.planId,
    planName: plan?.planName || 'Unknown plan', startDate: sub.startDate, endDate: sub.endDate,
    billingCycle: sub.billingCycle, paymentStatus: sub.paymentStatus,
    subscriptionStatus: sub.subscriptionStatus, amount: sub.amount,
    locationLimitSnapshot: sub.locationLimitSnapshot, gateLimitSnapshot: sub.gateLimitSnapshot,
    userLimitSnapshot: sub.userLimitSnapshot, guardLimitSnapshot: sub.guardLimitSnapshot, kind,
  };
}

async function ensureCurrentPeriod(sub, session = null) {
  if (!sub || sub.currentPeriodId) return;
  const snapshot = await periodSnapshot(sub, 'legacy', session);
  const period = await SubscriptionPeriod.findOneAndUpdate(
    { legacyKey: String(sub._id) },
    { $setOnInsert: { ...snapshot, legacyKey: String(sub._id) } },
    { upsert: true, new: true, ...(session ? { session } : {}) }
  );
  await Subscription.updateOne(
    { _id: sub._id, currentPeriodId: null },
    { $set: { currentPeriodId: period._id } }, session ? { session } : {}
  );
  sub.currentPeriodId = period._id;
}

async function recordPeriod(sub, kind, session = null, periodDates = {}) {
  const previous = sub.currentPeriodId;
  const [period] = await SubscriptionPeriod.create(
    [{ ...await periodSnapshot(sub, kind, session), ...periodDates }], session ? { session } : {}
  );
  sub.currentPeriodId = period._id;
  await sub.save(session ? { session } : {});
  if (previous) await SubscriptionPeriod.updateOne(
    { _id: previous }, { $set: { closedAt: new Date() } }, session ? { session } : {}
  );
  return period;
}

async function syncCurrentPeriod(sub) {
  if (!sub.currentPeriodId) return;
  await SubscriptionPeriod.updateOne({ _id: sub.currentPeriodId }, {
    $set: { endDate: sub.endDate, subscriptionStatus: sub.subscriptionStatus },
  });
}

module.exports = { ensureCurrentPeriod, recordPeriod, syncCurrentPeriod };
