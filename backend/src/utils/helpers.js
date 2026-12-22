const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { AuditLog } = require('../models/AuditNotification');

class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || 'ERROR';
  }
}
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
const hashWithPepper = (v) => sha256(`${process.env.OTP_PEPPER || 'dev-pepper'}:${v}`);
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
const generateOtp = () => String(crypto.randomInt(100000, 1000000));

function signAccess(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      companyId: user.companyId ? user.companyId.toString() : null,
      email: user.email,
    },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );
}
function signRefresh(user) {
  return jwt.sign(
    { sub: user._id.toString(), type: 'refresh' },
    process.env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
}

async function runInTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || '');
    if (err?.code === 20 || msg.includes('Transaction numbers are only allowed on a replica set')) {
      return fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

async function audit(req, action, resourceType, resourceId, metadata = {}, opts = {}) {
  try {
    const metaObj = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? metadata : { details: metadata };
    const branchId = opts.branchId || metaObj.branchId || metaObj.locationId || req?.branchId || req?.user?.branchId || null;
    const companyId = opts.companyId !== undefined ? opts.companyId : (req?.companyId || req?.user?.companyId || null);
    await AuditLog.create({
      companyId,
      branchId,
      userId: req?.user?._id || null,
      performedBy: req?.user?._id || null,
      action,
      description: opts.description || metaObj.description || '',
      resourceType,
      resourceId: resourceId ? String(resourceId) : '',
      metadata: metaObj,
      ip: req?.ip || '',
    });
  } catch (e) { /* audit must never break the request */ }
}

function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function endOfDay(d = new Date()) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }
function paginate(req, total) {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
  return { page, limit, skip: (page - 1) * limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
function sendList(res, items, meta) {
  return res.json({ success: true, data: items, meta });
}

module.exports = { ApiError, asyncHandler, sha256, hashWithPepper, randomToken, generateOtp, signAccess, signRefresh, runInTransaction, audit, startOfDay, endOfDay, paginate, sendList };
