const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Company = require('../models/Company');
const { ApiError } = require('../utils/helpers');

async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new ApiError(401, 'Authentication required', 'UNAUTHORIZED');
    let payload;
    try { payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET); }
    catch { throw new ApiError(401, 'Invalid or expired token', 'UNAUTHORIZED'); }
    const user = await User.findById(payload.sub).select('-passwordHash -refreshTokenHash -passwordResetTokenHash -activationTokenHash');
    if (!user || user.status === 'suspended') throw new ApiError(401, 'Account is inactive or suspended', 'UNAUTHORIZED');
    if (user.status === 'invited') throw new ApiError(403, 'Please activate your account using your invitation link before logging in', 'ACCOUNT_NOT_ACTIVATED');

    if (user.companyId) {
      const company = await Company.findById(user.companyId).select('status').lean();
      if (!company || company.status === 'suspended') {
        throw new ApiError(403, 'This company account is suspended.', 'COMPANY_SUSPENDED');
      }
    }

    req.user = user;
    req.companyId = user.companyId ? user.companyId.toString() : null;
    next();
  } catch (e) { next(e); }
}

// Role guard — must run after requireAuth
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new ApiError(403, 'You do not have permission to perform this action', 'FORBIDDEN'));
  }
  next();
};

// Company-scoped roles (everyone except super_admin) must belong to a company
async function requireCompany(req, res, next) {
  try {
    if (req.user.role === 'super_admin') {
      const targetCompanyId = req.headers['x-company-id'] || req.query.companyId || null;
      if (targetCompanyId) {
        const company = await Company.findById(targetCompanyId).select('_id').lean();
        if (!company) return next(new ApiError(404, 'Company not found', 'NOT_FOUND'));
        req.companyId = company._id.toString();
      }
      return next();
    }
    if (!req.companyId) return next(new ApiError(403, 'No company associated with this account', 'FORBIDDEN'));
    next();
  } catch (e) { next(e); }
}

module.exports = { requireAuth, requireRole, requireCompany };
