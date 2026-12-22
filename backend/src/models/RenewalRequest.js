const mongoose = require('mongoose');

const renewalRequestSchema = new mongoose.Schema({
  companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true },
  subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', required: true },
  requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  billingCycle: { type: String, enum: ['monthly', 'annual'], required: true },
  planName: { type: String, required: true },
  status: { type: String, enum: ['pending', 'reviewed', 'declined'], default: 'pending' },
  message: { type: String, maxlength: 500, default: '' },
  reviewNote: { type: String, maxlength: 500, default: '' },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

renewalRequestSchema.index({ companyId: 1 }, { unique: true, partialFilterExpression: { status: 'pending' } });
module.exports = mongoose.model('RenewalRequest', renewalRequestSchema);
