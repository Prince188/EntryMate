const Company = require('../models/Company');
const User = require('../models/User');
const { Subscription } = require('../models/Subscription');
const { Location, Gate } = require('../models/LocationGate');
const { Visitor, VisitorInvitation, RegistrationLink, GatePass, VisitorLog } = require('../models/Visitor');

/**
 * Safe, idempotent migration to backfill branchId/branchCode/subscriptionId
 * on existing records without deleting or altering historical relationships.
 * Never randomly assigns visitors to branches.
 */
async function migrateBranches() {
  // 1. Backfill Company.subscriptionId
  const companies = await Company.find({ subscriptionId: null }).select('_id').lean();
  for (const c of companies) {
    const sub = await Subscription.findOne({ companyId: c._id }).select('_id').lean();
    if (sub) await Company.updateOne({ _id: c._id }, { $set: { subscriptionId: sub._id } });
  }

  // 2. Backfill Location.branchCode
  const locsWithoutCode = await Location.find({ $or: [{ branchCode: '' }, { branchCode: { $exists: false } }] }).select('_id locationId').lean();
  for (const l of locsWithoutCode) {
    if (l.locationId) await Location.updateOne({ _id: l._id }, { $set: { branchCode: l.locationId } });
  }

  // 3. Backfill Gate.branchId, VisitorInvitation.branchId, RegistrationLink.branchId, VisitorLog.branchId from locationId
  await Promise.all([
    Gate.updateMany({ branchId: null, locationId: { $ne: null } }, [{ $set: { branchId: '$locationId' } }]),
    VisitorInvitation.updateMany({ branchId: null, locationId: { $ne: null } }, [{ $set: { branchId: '$locationId' } }]),
    RegistrationLink.updateMany({ branchId: null, locationId: { $ne: null } }, [{ $set: { branchId: '$locationId' } }]),
    VisitorLog.updateMany({ branchId: null, locationId: { $ne: null } }, [{ $set: { branchId: '$locationId' } }]),
  ]);

  // 4. Backfill GatePass.branchId from its VisitorInvitation
  const passes = await GatePass.find({ branchId: null }).select('_id visitorInvitationId').lean();
  for (const p of passes) {
    const inv = await VisitorInvitation.findById(p.visitorInvitationId).select('branchId locationId').lean();
    const bId = inv?.branchId || inv?.locationId || null;
    if (bId) await GatePass.updateOne({ _id: p._id }, { $set: { branchId: bId } });
  }

  // 5. Backfill Visitor.branchId ONLY when all invitations for that visitor point to one unambiguous branch
  const visitors = await Visitor.find({ branchId: null }).select('_id').lean();
  for (const v of visitors) {
    const distinctLocs = await VisitorInvitation.distinct('locationId', { visitorId: v._id });
    if (distinctLocs.length === 1) {
      await Visitor.updateOne({ _id: v._id }, { $set: { branchId: distinctLocs[0] } });
    }
  }

  // 6. Backfill User.branchId when a branch-level user has exactly one assignedLocation
  const users = await User.find({
    branchId: null,
    role: { $in: ['branch_manager', 'employee', 'security_supervisor', 'security_guard'] },
  }).select('_id assignedLocations').lean();
  for (const u of users) {
    if (Array.isArray(u.assignedLocations) && u.assignedLocations.length === 1) {
      await User.updateOne({ _id: u._id }, { $set: { branchId: u.assignedLocations[0] } });
    }
  }
}

if (require.main === module) {
  require('dotenv').config();
  const connectDB = require('../config/db');
  (async () => {
    await connectDB();
    await migrateBranches();
    console.log('[migrateBranches] Migration complete.');
    process.exit(0);
  })().catch((e) => {
    console.error('[migrateBranches] Error:', e);
    process.exit(1);
  });
}

module.exports = { migrateBranches };
