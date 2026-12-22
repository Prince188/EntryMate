const { z } = require('zod');
const RenewalRequest = require('../models/RenewalRequest');
const { getSubscription } = require('../services/subscriptionService');
const { ApiError, asyncHandler, audit } = require('../utils/helpers');
const { emitCompanyAdmins, emitSuperAdmin } = require('../services/realtimeService');

const requestRenewal = asyncHandler(async (req, res) => {
  const { billingCycle, message = '' } = z.object({
    billingCycle: z.enum(['monthly', 'annual']),
    message: z.string().trim().max(500).optional(),
  }).parse(req.body);
  const sub = await getSubscription(req.companyId);
  try {
    const request = await RenewalRequest.create({
      companyId: req.companyId,
      subscriptionId: sub._id,
      requestedBy: req.user._id,
      billingCycle,
      planName: sub.planId.planName,
      message,
    });
    await audit(req, 'subscription.renewal_requested', 'RenewalRequest', request._id);
    emitSuperAdmin('admin:renewal_requested', {
      title: 'Renewal requested',
      message: `Renewal request for ${request.planName} (${request.billingCycle})`,
      companyId: req.companyId,
      requestId: request._id,
    });
    res.status(201).json({ success: true, data: request });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'A renewal request is already pending.');
    throw err;
  }
});

const myRequests = asyncHandler(async (req, res) => {
  const requests = await RenewalRequest.find({ companyId: req.companyId }).sort({ createdAt: -1 }).limit(20).lean();
  res.json({ success: true, data: requests });
});

const listPending = asyncHandler(async (req, res) => {
  const requests = await RenewalRequest.find({ status: 'pending' })
    .populate('companyId', 'companyName companyCode')
    .sort({ createdAt: 1 }).limit(100).lean();
  res.json({ success: true, data: requests });
});

const reviewRequest = asyncHandler(async (req, res) => {
  const { status, reviewNote = '' } = z.object({
    status: z.enum(['reviewed', 'declined']),
    reviewNote: z.string().trim().max(500).optional(),
  }).parse(req.body);
  const request = await RenewalRequest.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    { status, reviewNote, reviewedBy: req.user._id },
    { new: true, runValidators: true }
  );
  if (!request) throw new ApiError(404, 'Pending renewal request not found.');
  await audit(req, 'subscription.renewal_reviewed', 'RenewalRequest', request._id, { status }, { companyId: request.companyId });
  emitCompanyAdmins(request.companyId, 'company:subscription_updated', {
    title: 'Renewal request updated',
    message: `Your renewal request was ${status}`,
    status,
    requestId: request._id,
  });
  emitSuperAdmin('admin:renewal_reviewed', { requestId: request._id, status });
  res.json({ success: true, data: request });
});

module.exports = { requestRenewal, myRequests, listPending, reviewRequest };
