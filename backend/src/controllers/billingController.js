const { z } = require('zod');
const { randomBytes } = require('crypto');
const Company = require('../models/Company');
const { SubscriptionPlan, Subscription, Invoice } = require('../models/Subscription');
const { ApiError, asyncHandler, audit } = require('../utils/helpers');
const cashfreeService = require('../services/cashfreeService');
const { calculateInvoiceAmounts, finalizePaidOrder } = require('../services/billingService');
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

const createCheckoutOrder = asyncHandler(async (req, res) => {
  const { planSlug, billingCycle, action } = z.object({
    planSlug: z.string().min(1),
    billingCycle: z.enum(['monthly', 'annual']),
    action: z.enum(['change_plan', 'renew']).optional().default('change_plan'),
  }).parse(req.body);

  const plan = await SubscriptionPlan.findOne({ slug: planSlug, isActive: true });
  if (!plan) throw new ApiError(404, 'Plan not found', 'PLAN_NOT_FOUND');
  if (plan.isCustom) throw new ApiError(400, 'Custom enterprise plans require contacting sales', 'CUSTOM_PLAN');
  if (!cashfreeService.isCashfreeConfigured()) {
    throw new ApiError(503, 'Cashfree payment gateway is not configured', 'CASHFREE_NOT_CONFIGURED');
  }

  const company = await Company.findById(req.companyId);
  if (!company) throw new ApiError(404, 'Company not found', 'NOT_FOUND');

  const baseAmount = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
  const { subtotal, gstRate, gstAmount, totalAmount } = calculateInvoiceAmounts(baseAmount);
  const orderId = `EM_ORD_${Date.now()}_${randomBytes(4).toString('hex')}`;

  const meta = {
    return_url: `${primaryFrontendUrl()}/app/subscription?cf_order_id={order_id}`,
  };
  if (process.env.BACKEND_URL) {
    meta.notify_url = `${process.env.BACKEND_URL.replace(/\/+$/, '')}/api/v1/webhooks/cashfree`;
  }

  const cfOrder = await cashfreeService.createOrder({
    orderId,
    orderAmount: totalAmount,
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
    amount: totalAmount,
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
    subtotal,
    gstRate,
    gstAmount,
    totalAmount,
    companySnapshot: {
      companyName: company.companyName,
      email: company.email,
      address: company.address || '',
      city: company.city || '',
      state: company.state || '',
      postalCode: company.postalCode || '',
      gstin: company.gstin || '',
    },
  });

  await audit(req, 'billing.checkout_created', 'Invoice', invoice._id, {
    orderId,
    planSlug: plan.slug,
    billingCycle,
    action,
    totalAmount,
  });

  res.json({
    success: true,
    data: {
      orderId,
      cfOrderId: cfOrder.cfOrderId,
      paymentSessionId: cfOrder.paymentSessionId,
      cashfreeMode: cashfreeService.cashfreeEnv(),
      totalAmount,
      currency: 'INR',
      invoiceId: invoice._id,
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
      await finalizePaidOrder({
        orderId,
        cfPaymentId: String(data?.payment?.cf_payment_id || ''),
        source: 'webhook',
      });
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

module.exports = { createCheckoutOrder, verifyOrder, cashfreeWebhook, downloadInvoicePdf };
