const mongoose = require('mongoose');

const GATE_TYPES = ['Main Entrance', 'Visitor Entrance', 'Employee Entrance', 'Delivery Entrance', 'Emergency Entrance', 'Other'];

const locationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    locationId: { type: String, required: true, trim: true }, // human-readable unique code per company, e.g. LOC-ABCTECH-001
    locationName: { type: String, required: true, trim: true },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    postalCode: { type: String, default: '' },
    country: { type: String, default: 'India' },
    contactPerson: { type: String, default: '' },
    contactEmail: { type: String, default: '' },
    contactPhone: { type: String, default: '' },
    description: { type: String, default: '' },
    verificationStatus: { type: String, enum: ['unverified', 'pending', 'verified', 'rejected'], default: 'verified' },
    activationStatus: { type: String, enum: ['draft', 'pending_verification', 'active', 'suspended', 'inactive'], default: 'inactive' },
  },
  { timestamps: true }
);
locationSchema.index({ companyId: 1, locationId: 1 }, { unique: true });
locationSchema.index({ companyId: 1, activationStatus: 1 });

const gateSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    locationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Location', required: true, index: true },
    gateId: { type: String, required: true, trim: true },
    gateName: { type: String, required: true, trim: true },
    gateType: { type: String, enum: GATE_TYPES, default: 'Main Entrance' },
    description: { type: String, default: '' },
    contactInfo: { type: String, default: '' },
    assignedGuards: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    assignedSupervisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: ['active', 'inactive'], default: 'inactive' },
  },
  { timestamps: true }
);
gateSchema.index({ companyId: 1, gateId: 1 }, { unique: true });
gateSchema.index({ locationId: 1, status: 1 });

module.exports = {
  Location: mongoose.model('Location', locationSchema),
  Gate: mongoose.model('Gate', gateSchema),
  GATE_TYPES,
};
