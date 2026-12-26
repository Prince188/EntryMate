const { z } = require('zod');
const { randomBytes } = require('crypto');
const Company = require('../models/Company');
const { SubscriptionPlan, Subscription, Invoice } = require('../models/Subscription');
const { ApiError, asyncHandler, audit, runInTransaction } = require('../utils/helpers');
const cashfreeService = require('../services/cashfreeService');
const { quotePlanChange, nextInvoiceNumber, finalizePaidOrder } = require('../services/billingService');
const { applyPlan } = require('../services/subscriptionService');
const { emitCompanyAdmins, emitSuperAdmin } = require('../services/realtimeService');
const { streamInvoicePdf } = require('../services/invoicePdfService');

function primaryFrontendUrl() {
  return (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
}

function sanitizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const last10 = digits.slice(-10);
  return last10.length === 10 ? last10 : '9999999999';
}

const quoteCheckout = asyncHandler(async (req, res) => {
  const { planSlug, billingCycle, action } = z.object({
    planSlug: z.string().min(1),
    billingCycle: z.enum(['monthly', 'annual']),
    action: z.enum(['change_plan', 'renew']).optional().default('change_plan'),
  }).parse(req.query);

  const plan = await SubscriptionPlan.findOne({ slug: planSlug, isActive: true });
  if (!plan) throw new ApiError(404, 'Plan not found', 'PLAN_NOT_FOUND');
  if (plan.isCustom) throw new ApiError(400, 'Custom enterprise plans require contacting sales', 'CUSTOM_PLAN');

  const quote = await quotePlanChange({ companyId: req.companyId, plan, billingCycle, action });
  res.json({ success: true, data: quote });
});

const createCheckoutOrder = asyncHandler(async (req, res) => {
  const { planSlug, billingCycle, action } = z.object({
    planSlug: z.string().min(1),
    billingCycle: z.enum(['monthly', 'annual']),
    action: z.enum(['change_plan', 'renew']).optional().default('change_plan'),
  }).parse(req.body);

  const plan = await SubscriptionPlan.findOne({ slug: planSlug, isActive: true });
  if (!plan) throw new ApiError(404, 'Plan not found', 'PLAN_NOT_FOUND');
  if (plan.isCustom) throw new ApiError(400, 'Custom enterprise plans require contacting sales', 'CUSTOM_PLAN');

  const quote = await quotePlanChange({ companyId: req.companyId, plan, billingCycle, action });
  if (quote.downgradeBlockers?.length) {
    throw new ApiError(409, quote.downgradeBlockers.join(' '), 'DOWNGRADE_LIMIT_EXCEEDED');
  }
  if (!cashfreeService.isCashfreeConfigured()) {
    throw new ApiError(503, 'Cashfree payment gateway is not configured', 'CASHFREE_NOT_CONFIGURED');
  }

  const company = await Company.findById(req.companyId);
  if (!company) throw new ApiError(404, 'Company not found', 'NOT_FOUND');

  const companySnapshot = {
    companyName: company.companyName,
    email: company.email,
    address: company.address || '',
    city: company.city || '',
    state: company.state || '',
    postalCode: company.postalCode || '',
    gstin: company.gstin || '',
  };

  // Remaining plan credit covers the full target plan price — no Cashfree order needed.
  if (quote.totalAmount <= 0) {
    const invoiceNumber = await nextInvoiceNumber();
    const { sub, invoice } = await runInTransaction(async (session) => {
      const sOpts = session ? { session } : {};
      const appliedSub = await applyPlan(req.companyId, plan, {
        billingCycle,
        months: billingCycle === 'annual' ? 12 : 1,
        paymentStatus: 'paid',
        subscriptionStatus: 'active',
        amount: quote.totalAmount,
        carryForward: action === 'renew',
        session,
      });
      const [createdInvoice] = await Invoice.create([{
        companyId: req.companyId,
        subscriptionId: appliedSub._id,
        amount: 0,
        status: 'paid',
        paymentGateway: 'credit',
        invoiceNumber,
        planId: plan._id,
        planName: plan.planName,
        billingCycle,
        action,
        currency: 'INR',
        planPrice: quote.planPrice,
        creditApplied: quote.creditApplied,
        creditNote: quote.creditNote,
        subtotal: 0,
        gstRate: quote.gstRate,
        gstAmount: 0,
        totalAmount: 0,
        paidAt: new Date(),
        companySnapshot,
      }], sOpts);
      return { sub: appliedSub, invoice: createdInvoice };
    });
    await audit(req, 'billing.credit_plan_activated', 'Invoice', invoice._id, {
      invoiceNumber,
      planSlug: plan.slug,
      billingCycle,
      action,
      planPrice: quote.planPrice,
      creditApplied: quote.creditApplied,
      creditNote: quote.creditNote,
      totalAmount: 0,
    });
    const payload = {
      planSlug: plan.slug,
      planName: plan.planName,
      subscriptionId: sub._id,
      invoiceNumber: invoice.invoiceNumber,
      status: 'paid',
    };
    emitCompanyAdmins(req.companyId, 'company:subscription_updated', payload);
    emitSuperAdmin('admin:subscription_updated', { companyId: req.companyId, ...payload });
    return res.json({
      success: true,
      data: { zeroPayable: true, subscription: sub, invoice, quote },
    });
  }

  const orderId = `EM_ORD_${Date.now()}_${randomBytes(4).toString('hex')}`;

  const meta = {
    return_url: `${primaryFrontendUrl()}/app/subscription?cf_order_id={order_id}`,
  };
  if (process.env.BACKEND_URL) {
    meta.notify_url = `${process.env.BACKEND_URL.replace(/\/+$/, '')}/api/v1/webhooks/cashfree`;
  }

  const cfOrder = await cashfreeService.createOrder({
    orderId,
    orderAmount: quote.totalAmount,
    customerDetails: {
      customer_id: String(req.companyId),
      customer_name: req.user.fullName || company.companyName,
      customer_email: company.email || req.user.email,
      customer_phone: sanitizePhone(company.phone || req.user.phone || '9999999999'),
    },
    orderMeta: meta,
    orderNote: `EntryMate ${plan.planName} (${billingCycle})`,
  });

  const invoice = await Invoice.create({
    companyId: req.companyId,
    amount: quote.totalAmount,
    status: 'pending',
    orderId,
    cfOrderId: cfOrder.cfOrderId,
    paymentSessionId: cfOrder.paymentSessionId,
    paymentGateway: 'cashfree',
    planId: plan._id,
    planName: plan.planName,
    billingCycle,
    action,
    currency: 'INR',
    planPrice: quote.planPrice,
    creditApplied: quote.creditApplied,
    creditNote: quote.creditNote,
    subtotal: quote.subtotal,
    gstRate: quote.gstRate,
    gstAmount: quote.gstAmount,
    totalAmount: quote.totalAmount,
    companySnapshot,
  });

  await audit(req, 'billing.checkout_created', 'Invoice', invoice._id, {
    orderId,
    planSlug: plan.slug,
    billingCycle,
    action,
    planPrice: quote.planPrice,
    creditApplied: quote.creditApplied,
    totalAmount: quote.totalAmount,
  });

  res.json({
    success: true,
    data: {
      orderId,
      cfOrderId: cfOrder.cfOrderId,
      paymentSessionId: cfOrder.paymentSessionId,
      cashfreeMode: cashfreeService.cashfreeEnv(),
      totalAmount: quote.totalAmount,
      currency: 'INR',
      invoiceId: invoice._id,
      quote,
    },
  });
});

const verifyOrder = asyncHandler(async (req, res) => {
  const { orderId } = z.object({ orderId: z.string().min(4) }).parse(req.body);

  const invoice = await Invoice.findOne({ orderId, companyId: req.companyId });
  if (!invoice) throw new ApiError(404, 'Order not found', 'ORDER_NOT_FOUND');

  if (invoice.status === 'paid') {
    const subscription = await Subscription.findOne({ companyId: req.companyId }).populate('planId');
    return res.json({ success: true, data: { subscription, invoice, alreadyProcessed: true } });
  }

  const status = await cashfreeService.fetchOrderStatus(orderId);
  if (String(status.orderStatus || '').toUpperCase() !== 'PAID') {
    throw new ApiError(400, 'Payment has not been completed for this order', 'PAYMENT_NOT_COMPLETED');
  }
  if (Number(status.orderAmount) !== Number(invoice.totalAmount)) {
    throw new ApiError(400, 'Paid amount does not match the order amount', 'AMOUNT_MISMATCH');
  }

  const result = await finalizePaidOrder({
    orderId,
    cfPaymentId: status.cfPaymentId || '',
    source: 'verify',
  });

  const subscription = result.subscription
    || await Subscription.findOne({ companyId: req.companyId }).populate('planId');

  res.json({
    success: true,
    data: {
      subscription,
      invoice: result.invoice,
      alreadyProcessed: Boolean(result.alreadyProcessed),
    },
  });
});

const cashfreeWebhook = asyncHandler(async (req, res) => {
  const timestamp = req.headers['x-webhook-timestamp'];
  const signature = req.headers['x-webhook-signature'];
  const rawBody = req.rawBody;

  const valid = cashfreeService.verifyWebhookSignature(rawBody, timestamp, signature);
  if (!valid) {
    throw new ApiError(400, 'Invalid webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
  }

  const event = req.body || {};
  const type = event.type || '';
  const data = event.data || {};
  const orderId = data?.order?.order_id || '';

  const isSuccess = type === 'PAYMENT_SUCCESS_WEBHOOK' || data?.payment?.payment_status === 'SUCCESS';
  if (isSuccess && orderId) {
    try {
      const invoice = await Invoice.findOne({ orderId }).select('_id totalAmount status').lean();
      if (invoice) {
        const webhookAmount = data?.order?.order_amount;
        const hasAmount = webhookAmount !== undefined && webhookAmount !== null;
        if (hasAmount && Number(webhookAmount) !== Number(invoice.totalAmount)) {
          console.error(`[EntryMate webhook] amount mismatch for ${orderId}: webhook=${webhookAmount} invoice=${invoice.totalAmount}`);
        } else if (invoice.status !== 'paid') {
          await finalizePaidOrder({
            orderId,
            cfPaymentId: String(data?.payment?.cf_payment_id || ''),
            source: 'webhook',
          });
        }
      }
    } catch (e) {
      // Unknown orders / already-finalized events should not cause endless retries.
      console.error('[EntryMate webhook] finalize failed:', e.message);
    }
  } else if (type === 'PAYMENT_FAILED_WEBHOOK' || type === 'PAYMENT_USER_DROPPED_WEBHOOK') {
    if (orderId) {
      const failureReason = data?.payment?.payment_message
        || (type === 'PAYMENT_USER_DROPPED_WEBHOOK' ? 'Payment cancelled by user' : 'Payment failed');
      await Invoice.updateOne(
        { orderId, status: 'pending' },
        { $set: { status: 'failed', failureReason } }
      );
    }
  }

  res.json({ success: true, received: true });
});

const downloadInvoicePdf = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) throw new ApiError(404, 'Invoice not found', 'NOT_FOUND');

  if (req.user.role !== 'super_admin' && String(invoice.companyId) !== String(req.companyId)) {
    throw new ApiError(404, 'Invoice not found', 'NOT_FOUND');
  }
  if (invoice.status !== 'paid') {
    throw new ApiError(400, 'Invoice PDF is available only for paid invoices', 'INVOICE_NOT_PAID');
  }

  const filename = `EntryMate-${invoice.invoiceNumber || invoice._id}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  streamInvoicePdf(invoice, res);
});

module.exports = { quoteCheckout, createCheckoutOrder, verifyOrder, cashfreeWebhook, downloadInvoicePdf };
