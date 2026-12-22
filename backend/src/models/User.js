const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const HR_MANAGER_ROLES = ['hr_manager', 'hr', 'manager'];
const COMPANY_STAFF_ROLES = ['company_admin', ...HR_MANAGER_ROLES, 'employee'];
const ROLES = ['super_admin', ...COMPANY_STAFF_ROLES, 'security_supervisor', 'security_guard'];
const isHrOrManager = (role) => HR_MANAGER_ROLES.includes(role);

const userSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Company', default: null, index: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    phone: { type: String, default: '' },
    passwordHash: { type: String, default: null },
    refreshTokenHash: { type: String, default: null },
    role: { type: String, enum: ROLES, required: true },
    employeeId: { type: String, default: '' },
    department: { type: String, default: '' },
    designation: { type: String, default: '' },
    assignedLocations: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Location' }],
    assignedGates: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Gate' }],
    canInviteVisitors: { type: Boolean, default: true },
    status: { type: String, enum: ['active', 'suspended', 'invited'], default: 'active' },
    emailVerified: { type: Boolean, default: false },
    activationTokenHash: { type: String, default: null },
    activationTokenExpires: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null },
    passwordResetExpires: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);
// Email unique within a company (and globally for super admins where companyId=null is handled by app logic)
userSchema.index({ companyId: 1, email: 1 }, { unique: true });
userSchema.index({ companyId: 1, role: 1 });
userSchema.index({ assignedGates: 1 });

userSchema.methods.comparePassword = function (candidate) {
  if (!this.passwordHash) return Promise.resolve(false);
  return bcrypt.compare(candidate, this.passwordHash);
};
userSchema.statics.hashPassword = function (plain) {
  return bcrypt.hash(plain, 10);
};

module.exports = mongoose.model('User', userSchema);
module.exports.ROLES = ROLES;
module.exports.HR_MANAGER_ROLES = HR_MANAGER_ROLES;
module.exports.COMPANY_STAFF_ROLES = COMPANY_STAFF_ROLES;
module.exports.isHrOrManager = isHrOrManager;
