const mongoose = require('mongoose');

const companySchema = new mongoose.Schema(
  {
    companyName: { type: String, required: true, trim: true },
    companyCode: { type: String, unique: true, uppercase: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    gstin: { type: String, uppercase: true, trim: true, default: '' },
    country: { type: String, default: 'India' },
    logo: { type: String, default: '' },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', default: null },
    timezone: { type: String, default: 'Asia/Kolkata' },
    settings: {
      passValidityHours: { type: Number, default: 12 },
      otpExpiryMinutes: { type: Number, default: 30 },
      strictGateOnly: { type: Boolean, default: true },
      allowAlternateGates: { type: Boolean, default: false },
      supervisorCanAuthorizeAlternate: { type: Boolean, default: false },
      walkInAutoApprove: { type: Boolean, default: false },
      employeesCanInvite: { type: Boolean, default: true },
      dataRetentionDays: { type: Number, default: 365 },
    },
  },
  { timestamps: true }
);
companySchema.index({ status: 1 });
companySchema.index({ companyName: 'text', companyCode: 'text', email: 'text', city: 'text' });
module.exports = mongoose.model('Company', companySchema);
