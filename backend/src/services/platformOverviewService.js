const Company = require('../models/Company');
const { Subscription, SubscriptionPlan, Invoice } = require('../models/Subscription');
const RenewalRequest = require('../models/RenewalRequest');

async function platformOverview() {
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 29);
  const horizon = new Date(now.getTime() + 30 * 86400000);
  const activePaid = { subscriptionStatus: 'active', paymentStatus: 'paid', endDate: { $gt: now } };
  const dayGroup = (field) => [
    { $match: { [field]: { $gte: start, $lte: now } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$' + field, timezone: 'UTC' } }, count: { $sum: 1 } } },
  ];
  const [companyDays, invoiceDays, paymentTotal, statusRows, planRows, paidTotals,
    pendingRequests, upcomingCount, upcoming, overdueCount, invoiceQueue, trialEnding] = await Promise.all([
    Company.aggregate(dayGroup('createdAt')),
    Invoice.aggregate([{ $match: { status: 'paid' } }, ...dayGroup('paidAt')]),
    Invoice.aggregate([
      { $match: { status: 'paid', paidAt: { $gte: start, $lte: now } } },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]),
    Subscription.aggregate([{ $group: { _id: '$subscriptionStatus', count: { $sum: 1 } } }]),
    Subscription.aggregate([
      { $match: { subscriptionStatus: { $in: ['active', 'trial'] }, endDate: { $gt: now } } },
      { $group: { _id: '$planId', count: { $sum: 1 } } },
    ]),
    Subscription.aggregate([
      { $match: { ...activePaid, billingCycle: { $in: ['monthly', 'annual'] } } },
      { $group: {
        _id: null, count: { $sum: 1 },
        mrr: { $sum: { $cond: [{ $eq: ['$billingCycle', 'annual'] }, { $divide: ['$amount', 12] }, '$amount'] } },
      } },
    ]),
    RenewalRequest.countDocuments({ status: 'pending' }),
    Subscription.countDocuments({ subscriptionStatus: { $in: ['active', 'trial'] }, endDate: { $gt: now, $lte: horizon } }),
    Subscription.find({ subscriptionStatus: { $in: ['active', 'trial'] }, endDate: { $gt: now, $lte: horizon } })
      .sort({ endDate: 1 }).limit(8).populate('companyId', 'companyName companyCode').populate('planId', 'planName').lean(),
    Subscription.countDocuments({ $or: [
      { subscriptionStatus: 'past_due' },
      { subscriptionStatus: { $in: ['active', 'trial'] }, endDate: { $lte: now } },
      { subscriptionStatus: 'expired' },
    ] }),
    Invoice.aggregate([{ $match: { status: { $in: ['pending', 'failed'] } } },
      { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Subscription.countDocuments({ subscriptionStatus: 'trial', endDate: { $gt: now, $lte: new Date(now.getTime() + 7 * 86400000) } }),
  ]);
  const plans = await SubscriptionPlan.find({ _id: { $in: planRows.map((r) => r._id) } }).select('planName').lean();
  const names = new Map(plans.map((p) => [String(p._id), p.planName]));
  const companyMap = new Map(companyDays.map((r) => [r._id, r.count]));
  const invoiceMap = new Map(invoiceDays.map((r) => [r._id, r.count]));
  const daily = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    const day = d.toISOString().slice(0, 10);
    return { day, companies: companyMap.get(day) || 0, paidInvoices: invoiceMap.get(day) || 0 };
  });
  return {
    asOf: now, daily, paidInvoiceAmount30d: paymentTotal[0]?.amount || 0,
    estimatedMrr: Math.round(paidTotals[0]?.mrr || 0),
    paidActiveSubscriptions: paidTotals[0]?.count || 0,
    subscriptionStatuses: statusRows.map((r) => ({ status: r._id, count: r.count })),
    planDistribution: planRows.map((r) => ({ name: names.get(String(r._id)) || 'Unknown plan', count: r.count }))
      .sort((a, b) => b.count - a.count),
    pendingRequests, upcomingCount, upcoming, overdueCount, trialEnding,
    invoiceQueue: {
      pending: invoiceQueue.find((r) => r._id === 'pending')?.count || 0,
      failed: invoiceQueue.find((r) => r._id === 'failed')?.count || 0,
    },
  };
}

module.exports = { platformOverview };
