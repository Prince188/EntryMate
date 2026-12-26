const { Invoice, SubscriptionPlan, Subscription } = require('../models/Subscription');
const Company = require('../models/Company');
const User = require('../models/User');
const { ApiError, audit, runInTransaction } = require('../utils/helpers');
const { applyPlan, usageSummary } = require('./subscriptionService');
const { sendEmail } = require('./notificationService');
const { emitCompanyAdmins, emitSuperAdmin } = require('./realtimeService');

function gstRate() {
  const rate = Number(process.env.BILLING_GST_RATE ?? 18);
  return Number.isFinite(rate) ? rate : 18;
}

function calculateInvoiceAmounts(baseAmount) {
  const rate = gstRate();
  const subtotal = Number(baseAmount) || 0;
  const gstAmount = Math.round((subtotal * rate) / 100);
  const totalAmount = subtotal + gstAmount;
  return { subtotal, gstRate: rate, gstAmount, totalAmount };
}

async function nextInvoiceNumber() {
  const year = new Date().getFullYear();
  const prefix = `INV-${year}-`;
  const last = await Invoice.findOne({ invoiceNumber: { $regex: `^${prefix}` } })
    .sort({ invoiceNumber: -1 })
    .select('invoiceNumber')
    .lean();
  const lastSeq = last?.invoiceNumber ? parseInt(String(last.invoiceNumber).slice(prefix.length), 10) : 0;
  const next = (Number.isFinite(lastSeq) ? lastSeq : 0) + 1;
  return `${prefix}${String(next).padStart(6, '0')}`;
}

/**
 * Credit for the unused portion of the company's current active paid plan.
 * Trials, unpaid subscriptions, expired subscriptions and custom plans get 0.
 */
function calculateProrationCredit(subscription, oldPlan, now = new Date()) {
  const none = { creditAmount: 0, usedMonths: 0, oldBasePrice: 0, creditNote: '' };
  if (!subscription) return none;
  if (subscription.subscriptionStatus !== 'active') return none;
  if (subscription.paymentStatus !== 'paid') return none;
  if (!(new Date(subscription.endDate) > now)) return none;
  if (!oldPlan || oldPlan.isCustom) return none;

  if (subscription.billingCycle === 'annual') {
    const start = new Date(subscription.startDate);
    let usedMonths = (now.getUTCFullYear() - start.getUTCFullYear()) * 12 + (now.getUTCMonth() - start.getUTCMonth());
    if (now.getUTCDate() < start.getUTCDate()) usedMonths -= 1;
    usedMonths = Math.max(0, usedMonths);
    const oldBasePrice = Number(oldPlan.annualPrice || subscription.amount || 0);
    const monthlyRate = Number(oldPlan.monthlyPrice || Math.round(oldBasePrice / 12));
    const creditAmount = Math.max(0, Math.min(oldBasePrice, oldBasePrice - monthlyRate * usedMonths));
    const creditNote = creditAmount > 0
      ? `Credit from ${oldPlan.planName} (annual, ${usedMonths} mo used)`
      : '';
    return { creditAmount, usedMonths, oldBasePrice, creditNote };
  }

  if (subscription.billingCycle === 'monthly') {
    const oldBasePrice = Number(oldPlan.monthlyPrice || subscription.amount || 0);
    const totalMs = Math.max(1, new Date(subscription.endDate) - new Date(subscription.startDate));
    const remainingMs = Math.max(0, new Date(subscription.endDate) - now);
    const creditAmount = Math.max(0, Math.min(oldBasePrice, Math.round(oldBasePrice * (remainingMs / totalMs))));
    const creditNote = creditAmount > 0
      ? `Prorated credit from ${oldPlan.planName} (monthly)`
      : '';
    return { creditAmount, usedMonths: 0, oldBasePrice, creditNote };
  }

  return none;
}

/**
 * Server-side quote for a plan switch/renewal including any prorated unused
 * credit from the current active paid plan. GST is computed on the net subtotal.
 */
async function quotePlanChange({ companyId, plan, billingCycle, action = 'change_plan', now = new Date() }) {
  const planPrice = Number(billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice) || 0;
  let creditAmount = 0;
  let creditNote = '';
  const downgradeBlockers = [];
  if (action === 'change_plan') {
    const subscription = await Subscription.findOne({ companyId }).populate('planId');
    const proration = calculateProrationCredit(subscription, subscription?.planId, now);
    creditAmount = proration.creditAmount;
    creditNote = proration.creditNote;

    const usage = await usageSummary(companyId);
    const limits = {
      locations: Number(plan.locationLimit || 0),
      gates: Number(plan.gateLimit || 0),
      staff: Number(plan.staffLimit || 0),
      guards: Number(plan.guardLimit || 0),
    };
    const activeLocations = Number(usage.usage.activeLocations || 0);
    const activeGates = Number(usage.usage.activeGates || 0);
    const staff = Number(usage.usage.staff || 0);
    const guards = Number(usage.usage.guards || 0);
    if (activeLocations > limits.locations) {
      downgradeBlockers.push(`Deactivate ${activeLocations - limits.locations} active location(s) before switching to ${plan.planName} (limit: ${limits.locations})`);
    }
    if (activeGates > limits.gates) {
      downgradeBlockers.push(`Deactivate ${activeGates - limits.gates} active gate(s) before switching to ${plan.planName} (limit: ${limits.gates})`);
    }
    if (staff > limits.staff) {
      downgradeBlockers.push(`Remove ${staff - limits.staff} staff member(s) before switching to ${plan.planName} (limit: ${limits.staff})`);
    }
    if (guards > limits.guards) {
      downgradeBlockers.push(`Remove ${guards - limits.guards} security staff member(s) before switching to ${plan.planName} (limit: ${limits.guards})`);
    }
  }
  const creditApplied = Math.max(0, Math.min(planPrice, creditAmount));
  const netSubtotal = Math.max(0, planPrice - creditApplied);
  const { subtotal, gstRate, gstAmount, totalAmount } = calculateInvoiceAmounts(netSubtotal);
  return {
    planPrice,
    creditApplied,
    creditNote: creditApplied > 0 ? creditNote : '',
    subtotal,
    gstRate,
    gstAmount,
    totalAmount,
    downgradeBlockers,
  };
}

/**
 * Idempotently and atomically finalize a paid Cashfree order:
 * flips the pending invoice to paid (assigning a sequential GST invoice number)
 * and activates the plan at most once even if verify + webhook race.
 */
async function finalizePaidOrder({ orderId, cfPaymentId = '', source = 'verify' }) {
  if (!orderId) throw new ApiError(400, 'orderId is required', 'VALIDATION_ERROR');

  const invoiceNumber = await nextInvoiceNumber();
  const txResult = await runInTransaction(async (session) => {
    const sOpts = session ? { session } : {};
    const invoice = await Invoice.findOneAndUpdate(
      { orderId, status: { $ne: 'paid' } },
      { $set: { status: 'paid', cfPaymentId: String(cfPaymentId || ''), paidAt: new Date(), invoiceNumber } },
      { new: true, ...sOpts }
    );

    if (!invoice) {
      const existing = await Invoice.findOne({ orderId }).session(session || null);
      if (!existing) throw new ApiError(404, 'Invoice not found for this order', 'INVOICE_NOT_FOUND');
      if (existing.status === 'paid') {
        const subscription = await Subscription.findOne({ companyId: existing.companyId }).populate('planId').session(session || null);
        return { alreadyProcessed: true, invoice: existing, subscription, plan: null };
      }
      throw new ApiError(409, 'Order could not be finalized', 'ORDER_NOT_FINALIZABLE');
    }

    const plan = await SubscriptionPlan.findById(invoice.planId).session(session || null);
    if (!plan) throw new ApiError(404, 'Plan for this invoice no longer exists', 'PLAN_NOT_FOUND');

    const sub = await applyPlan(invoice.companyId, plan, {
      billingCycle: invoice.billingCycle === 'annual' ? 'annual' : 'monthly',
      months: invoice.billingCycle === 'annual' ? 12 : 1,
      paymentStatus: 'paid',
      subscriptionStatus: 'active',
      amount: invoice.totalAmount,
      carryForward: invoice.action === 'renew',
      session,
    });

    invoice.subscriptionId = sub._id;
    await invoice.save(sOpts);

    return { alreadyProcessed: false, invoice, subscription: sub, plan };
  });

  if (txResult.alreadyProcessed) {
    return { alreadyProcessed: true, invoice: txResult.invoice, subscription: txResult.subscription };
  }

  const { invoice, subscription: sub, plan } = txResult;

  await audit(null, 'billing.payment_verified', 'Invoice', invoice._id, {
    orderId,
    cfPaymentId,
    invoiceNumber: invoice.invoiceNumber,
    planSlug: plan.slug,
    billingCycle: invoice.billingCycle,
    action: invoice.action,
    totalAmount: invoice.totalAmount,
    source,
  }, { companyId: invoice.companyId });

  try {
    const [company, admin] = await Promise.all([
      Company.findById(invoice.companyId).select('companyName email').lean(),
      User.findOne({ companyId: invoice.companyId, role: 'company_admin', status: 'active' }).select('fullName email').lean(),
    ]);
    const recipient = admin?.email || company?.email;
    if (recipient) {
      await sendEmail({
        companyId: invoice.companyId,
        recipient,
        type: 'billing_payment_receipt',
        subject: `Payment received — Invoice ${invoice.invoiceNumber}`,
        body: `Hello ${admin?.fullName || company?.companyName || 'there'},\n\nWe received your payment of INR ${Number(invoice.totalAmount || 0).toLocaleString('en-IN')} for the ${plan.planName} plan (${invoice.billingCycle}).\nInvoice number: ${invoice.invoiceNumber}\nCashfree order: ${invoice.orderId}${invoice.cfPaymentId ? `\nCashfree payment: ${invoice.cfPaymentId}` : ''}\n\nYour plan is now active. You can download the GST invoice PDF from Subscription → Billing history.\n\n— EntryMate`,
        referenceId: String(invoice._id),
      });
    }
  } catch (e) {
    console.error('[EntryMate billing] payment receipt email failed:', e.message);
  }

  const payload = {
    planSlug: plan.slug,
    planName: plan.planName,
    subscriptionId: sub._id,
    invoiceNumber: invoice.invoiceNumber,
    status: 'paid',
  };
  emitCompanyAdmins(invoice.companyId, 'company:subscription_updated', payload);
  emitSuperAdmin('admin:subscription_updated', { companyId: invoice.companyId, ...payload });

  return { alreadyProcessed: false, invoice, subscription: sub };
}

module.exports = {
  calculateInvoiceAmounts,
  nextInvoiceNumber,
  calculateProrationCredit,
  quotePlanChange,
  finalizePaidOrder,
};
