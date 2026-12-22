const mongoose = require('mongoose');

const planSchema = new mongoose.Schema(
  {
    planName: { type: String, required: true, trim: true },
    slug: { type: String, unique: true, lowercase: true, trim: true },
    monthlyPrice: { type: Number, default: 0 },
    annualPrice: { type: Number, default: 0 },
    locationLimit: { type: Number, default: 1 },
    gateLimit: { type: Number, default: 2 },
    staffLimit: { type: Number, default: 10 },
    guardLimit: { type: Number, default: 5 },
    features: [{ type: String }],
    isActive: { type: Boolean, default: true },
    isCustom: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const subscriptionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, unique: true, index: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    startDate: { type: Date, default: Date.now },
    endDate: { type: Date, required: true },
    billingCycle: { type: String, enum: ['monthly', 'annual', 'manual'], default: 'monthly' },
    paymentStatus: { type: String, enum: ['paid', 'pending', 'failed', 'trial'], default: 'trial' },
    subscriptionStatus: { type: String, enum: ['trial', 'active', 'past_due', 'expired', 'cancelled', 'suspended'], default: 'trial' },
    locationLimitSnapshot: { type: Number, default: 1 },
    gateLimitSnapshot: { type: Number, default: 2 },
    userLimitSnapshot: { type: Number, default: 10 },
    guardLimitSnapshot: { type: Number, default: 5 },
    amount: { type: Number, default: 0 },
    cashfreeSubscriptionId: { type: String, default: '' },
    currentPeriodId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPeriod', default: null },
  },
  { timestamps: true }
);
subscriptionSchema.index({ subscriptionStatus: 1, endDate: 1 });

const invoiceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription' },
    amount: { type: Number, default: 0 },
    status: { type: String, enum: ['paid', 'pending', 'failed'], default: 'pending' },
    orderId: { type: String, default: '' },
    cfOrderId: { type: String, default: '' },
    cfPaymentId: { type: String, default: '' },
    paymentSessionId: { type: String, default: '' },
    paymentGateway: { type: String, default: 'cashfree' },
    invoiceNumber: { type: String },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan' },
    planName: { type: String, default: '' },
    billingCycle: { type: String, enum: ['monthly', 'annual', 'manual'], default: 'monthly' },
    action: { type: String, enum: ['change_plan', 'renew', 'manual'], default: 'change_plan' },
    currency: { type: String, default: 'INR' },
    planPrice: { type: Number, default: 0 },
    creditApplied: { type: Number, default: 0 },
    creditNote: { type: String, default: '' },
    subtotal: { type: Number, default: 0 },
    gstRate: { type: Number, default: 0 },
    gstAmount: { type: Number, default: 0 },
    totalAmount: { type: Number, default: 0 },
    companySnapshot: {
      companyName: String,
      email: String,
      address: String,
      city: String,
      state: String,
      postalCode: String,
      gstin: String,
    },
    failureReason: { type: String, default: '' },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);
invoiceSchema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { orderId: { $gt: '' } } });
invoiceSchema.index({ cfPaymentId: 1 }, { unique: true, partialFilterExpression: { cfPaymentId: { $gt: '' } } });
invoiceSchema.index({ invoiceNumber: 1 }, { unique: true, sparse: true });
invoiceSchema.index({ companyId: 1, createdAt: -1 });

const periodSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
  subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', required: true, index: true },
  planId: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
  planName: { type: String, required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  billingCycle: { type: String, enum: ['monthly', 'annual', 'manual'], required: true },
  paymentStatus: { type: String, required: true },
  subscriptionStatus: { type: String, required: true },
  amount: { type: Number, default: 0 },
  locationLimitSnapshot: Number, gateLimitSnapshot: Number, userLimitSnapshot: Number, guardLimitSnapshot: Number,
  kind: { type: String, enum: ['legacy', 'assignment', 'renewal'], required: true },
  legacyKey: { type: String, unique: true, sparse: true },
  closedAt: { type: Date, default: null },
  voidedAt: { type: Date, default: null },
  voidedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  voidReason: { type: String, maxlength: 500, default: '' },
}, { timestamps: true });
periodSchema.index({ companyId: 1, createdAt: -1 });

module.exports = {
  SubscriptionPlan: mongoose.model('SubscriptionPlan', planSchema),
  Subscription: mongoose.model('Subscription', subscriptionSchema),
  Invoice: mongoose.model('Invoice', invoiceSchema),
  SubscriptionPeriod: mongoose.model('SubscriptionPeriod', periodSchema),
};
