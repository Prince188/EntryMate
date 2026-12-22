const { Invoice, SubscriptionPlan, Subscription } = require('../models/Subscription');
const Company = require('../models/Company');
const User = require('../models/User');
const { ApiError, audit } = require('../utils/helpers');
const { applyPlan } = require('./subscriptionService');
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
  const count = await Invoice.countDocuments({ invoiceNumber: { $regex: `^${prefix}` } });
  return `${prefix}${String(count + 1).padStart(6, '0')}`;
}

/**
 * Idempotently and atomically finalize a paid Cashfree order:
 * flips the pending invoice to paid (assigning a sequential GST invoice number)
 * and activates the plan at most once even if verify + webhook race.
 */
async function finalizePaidOrder({ orderId, cfPaymentId = '', source = 'verify' }) {
  if (!orderId) throw new ApiError(400, 'orderId is required', 'VALIDATION_ERROR');

  const invoiceNumber = await nextInvoiceNumber();
  const invoice = await Invoice.findOneAndUpdate(
    { orderId, status: { $ne: 'paid' } },
    { $set: { status: 'paid', cfPaymentId: String(cfPaymentId || ''), paidAt: new Date(), invoiceNumber } },
    { new: true }
  );

  if (!invoice) {
    const existing = await Invoice.findOne({ orderId });
    if (!existing) throw new ApiError(404, 'Invoice not found for this order', 'INVOICE_NOT_FOUND');
    if (existing.status === 'paid') {
      const subscription = await Subscription.findOne({ companyId: existing.companyId }).populate('planId');
      return { alreadyProcessed: true, invoice: existing, subscription };
    }
    throw new ApiError(409, 'Order could not be finalized', 'ORDER_NOT_FINALIZABLE');
  }

  const plan = await SubscriptionPlan.findById(invoice.planId);
  if (!plan) throw new ApiError(404, 'Plan for this invoice no longer exists', 'PLAN_NOT_FOUND');

  const sub = await applyPlan(invoice.companyId, plan, {
    billingCycle: invoice.billingCycle === 'annual' ? 'annual' : 'monthly',
    months: invoice.billingCycle === 'annual' ? 12 : 1,
    paymentStatus: 'paid',
    subscriptionStatus: 'active',
    amount: invoice.totalAmount,
    carryForward: invoice.action === 'renew',
  });

  invoice.subscriptionId = sub._id;
  await invoice.save();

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

module.exports = { calculateInvoiceAmounts, nextInvoiceNumber, finalizePaidOrder };
