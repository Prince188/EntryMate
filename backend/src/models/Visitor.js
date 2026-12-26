const mongoose = require('mongoose');

const visitorSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: '' },
    phone: { type: String, required: true, trim: true },
    organization: { type: String, default: '' },
    photograph: { type: String, default: '' },
    vehicleNumber: { type: String, default: '' },
    isBlacklisted: { type: Boolean, default: false },
    blacklistReason: { type: String, default: '' },
  },
  { timestamps: true }
);
visitorSchema.index({ companyId: 1, phone: 1 });
visitorSchema.index({ companyId: 1, email: 1 });
visitorSchema.index({ fullName: 'text', email: 'text', phone: 'text', organization: 'text' });

const INVITATION_STATUSES = ['draft', 'pending_approval', 'approved', 'rejected', 'cancelled', 'expired', 'checked_in', 'checked_out'];
const INVITATION_SOURCES = ['manual', 'employee_invite', 'self_registration', 'walk_in'];
const ID_PROOF_TYPES = ['', 'aadhaar', 'pan', 'driving_license', 'passport', 'company_id', 'other'];

const invitationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    visitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Visitor', required: true },
    referenceId: { type: String, required: true, trim: true }, // e.g. EM-2026-000123
    hostUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true },
    gateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', required: true },
    department: { type: String, default: '' },
    accompanyingCount: { type: Number, default: 0, min: 0, max: 20 },
    accompanyingNames: { type: [String], default: [] },
    idProofType: { type: String, enum: ID_PROOF_TYPES, default: '' },
    idProofLast4: { type: String, default: '' },
    assetsCarried: { type: String, default: '' },
    policyAccepted: { type: Boolean, default: false },
    policyAcceptedAt: { type: Date, default: null },
    purpose: { type: String, default: '' },
    notes: { type: String, default: '' },
    visitDate: { type: Date, required: true },
    visitEndDate: { type: Date, default: null },
    isMultiDay: { type: Boolean, default: false },
    expectedArrival: { type: String, default: '' },
    expectedDeparture: { type: String, default: '' },
    approvalStatus: { type: String, enum: INVITATION_STATUSES, default: 'pending_approval' },
    invitationSource: { type: String, enum: INVITATION_SOURCES, default: 'manual' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
    rejectionReason: { type: String, default: '' },
    registrationLinkId: { type: mongoose.Schema.Types.ObjectId, ref: 'RegistrationLink', default: null },
    // walk-in approval routing
    walkInRequestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
invitationSchema.index({ companyId: 1, approvalStatus: 1, visitDate: -1 });
invitationSchema.index({ companyId: 1, referenceId: 1 }, { unique: true });
invitationSchema.index({ hostUserId: 1, approvalStatus: 1 });
invitationSchema.index({ locationId: 1, visitDate: 1 });
invitationSchema.index({ companyId: 1, branchId: 1, visitDate: -1 });
invitationSchema.index({ referenceId: 'text', purpose: 'text', department: 'text' });
invitationSchema.pre('save', function (next) {
  if (this.locationId && !this.branchId) this.branchId = this.locationId;
  if (this.branchId && !this.locationId) this.locationId = this.branchId;
  next();
});

const registrationLinkSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true },
    gateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', default: null },
    linkName: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    assignedApprover: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    hostUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    department: { type: String, default: '' },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    maxSubmissions: { type: Number, default: 1 },
    submissionCount: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive', 'expired', 'exhausted'], default: 'active' },
  },
  { timestamps: true }
);
registrationLinkSchema.pre('save', function (next) {
  if (this.locationId && !this.branchId) this.branchId = this.locationId;
  if (this.branchId && !this.locationId) this.locationId = this.branchId;
  next();
});

const gatePassSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true },
    visitorInvitationId: { type: mongoose.Schema.Types.ObjectId, ref: 'VisitorInvitation', required: true, unique: true },
    otpHash: { type: String, required: true },
    qrTokenHash: { type: String, required: true, unique: true },
    validFrom: { type: Date, required: true },
    validUntil: { type: Date, required: true },
    otpExpiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    usedVia: { type: String, enum: ['otp', 'qr', null], default: null },
    status: { type: String, enum: ['active', 'used', 'expired', 'cancelled'], default: 'active' },
    failedAttempts: { type: Number, default: 0 },
  },
  { timestamps: true }
);
gatePassSchema.index({ companyId: 1, status: 1, validUntil: 1 });

const visitorLogSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    visitorInvitationId: { type: mongoose.Schema.Types.ObjectId, ref: 'VisitorInvitation', required: true },
    visitorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Visitor', required: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true },
    branchId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', default: null, index: true },
    entryGateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', required: true },
    exitGateId: { type: mongoose.Schema.Types.ObjectId, ref: 'Gate', default: null },
    checkedInBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    checkedOutBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    checkInTime: { type: Date, required: true },
    checkOutTime: { type: Date, default: null },
    manualCorrection: { type: String, default: '' },
    status: { type: String, enum: ['inside', 'checked_out'], default: 'inside' },
  },
  { timestamps: true }
);
visitorLogSchema.index({ companyId: 1, status: 1, checkInTime: -1 });
visitorLogSchema.index({ visitorInvitationId: 1, checkInTime: -1 });
visitorLogSchema.pre('save', function (next) {
  if (this.locationId && !this.branchId) this.branchId = this.locationId;
  if (this.branchId && !this.locationId) this.locationId = this.branchId;
  next();
});

module.exports = {
  Visitor: mongoose.model('Visitor', visitorSchema),
  VisitorInvitation: mongoose.model('VisitorInvitation', invitationSchema),
  RegistrationLink: mongoose.model('RegistrationLink', registrationLinkSchema),
  GatePass: mongoose.model('GatePass', gatePassSchema),
  VisitorLog: mongoose.model('VisitorLog', visitorLogSchema),
  INVITATION_STATUSES,
  INVITATION_SOURCES,
  ID_PROOF_TYPES,
};
