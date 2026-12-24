const crypto = require('crypto');
const { z } = require('zod');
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

// ---------- Shared Indian phone / PIN / GSTIN validation ----------
// Accept 10 digits, or +91 / 91 / 0 followed by exact 10 digits (spaces, hyphens
// and parentheses are stripped). Letters are always rejected. The stored form is
// +91XXXXXXXXXX (12 digits incl. country code) so maskPhone still masks 12 digits.
const PHONE_MESSAGE = 'Enter a valid 10-digit mobile number (numbers only, no alphabets)';
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const GSTIN_MESSAGE = 'Enter a valid 15-character GSTIN (e.g. 24ABCDE1234F1Z5)';
const PIN_MESSAGE = 'Postal code must be a 6-digit PIN code';

function normalizePhoneDigits(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw || /[a-zA-Z]/.test(raw)) return null;
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^\d{10}$/.test(digits) ? digits : null;
}
function normalizePhone(value) {
  const d = normalizePhoneDigits(value);
  return d ? `+91${d}` : null;
}
function isValidIndianPhone(value) { return normalizePhoneDigits(value) !== null; }

function phoneIssue(ctx, message) { ctx.addIssue({ code: z.ZodIssueCode.custom, message }); return z.NEVER; }
function requiredPhoneSchema(message = PHONE_MESSAGE) {
  return z.string({ required_error: message, invalid_type: message }).trim()
    .transform((v, ctx) => { const n = normalizePhone(v); return n || phoneIssue(ctx, message); });
}
function optionalPhoneSchema(message = PHONE_MESSAGE) {
  return z.string({ invalid_type: message }).trim().optional().default('')
    .transform((v, ctx) => { if (!v) return ''; const n = normalizePhone(v); return n || phoneIssue(ctx, message); });
}
function updatePhoneSchema(message = PHONE_MESSAGE) {
  return z.string({ invalid_type: message }).trim()
    .transform((v, ctx) => { if (!v) return ''; const n = normalizePhone(v); return n || phoneIssue(ctx, message); })
    .optional();
}
function optionalPostalCodeSchema(message = PIN_MESSAGE) {
  return z.string({ invalid_type: message }).trim().optional().default('')
    .transform((v, ctx) => {
      if (!v) return '';
      const d = v.replace(/[\s-]/g, '');
      if (!/^\d{6}$/.test(d)) { ctx.addIssue({ code: z.ZodIssueCode.custom, message }); return z.NEVER; }
      return d;
    });
}
function updatePostalCodeSchema(message = PIN_MESSAGE) {
  return z.string({ invalid_type: message }).trim()
    .transform((v, ctx) => {
      if (!v) return '';
      const d = v.replace(/[\s-]/g, '');
      if (!/^\d{6}$/.test(d)) { ctx.addIssue({ code: z.ZodIssueCode.custom, message }); return z.NEVER; }
      return d;
    }).optional();
}
function optionalGstinSchema(message = GSTIN_MESSAGE) {
  return z.string({ invalid_type: message }).trim().optional().default('')
    .transform((v, ctx) => {
      const u = String(v || '').toUpperCase();
      if (!u) return '';
      if (!GSTIN_RE.test(u)) { ctx.addIssue({ code: z.ZodIssueCode.custom, message }); return z.NEVER; }
      return u;
    });
}
function updateGstinSchema(message = GSTIN_MESSAGE) {
  return z.string({ invalid_type: message }).trim()
    .transform((v, ctx) => {
      const u = String(v || '').toUpperCase();
      if (!u) return '';
      if (!GSTIN_RE.test(u)) { ctx.addIssue({ code: z.ZodIssueCode.custom, message }); return z.NEVER; }
      return u;
    }).optional();
}

module.exports = { ApiError, asyncHandler, sha256, hashWithPepper, randomToken, generateOtp, signAccess, signRefresh, runInTransaction, audit, startOfDay, endOfDay, paginate, sendList, PHONE_MESSAGE, GSTIN_RE, GSTIN_MESSAGE, PIN_MESSAGE, normalizePhoneDigits, normalizePhone, isValidIndianPhone, requiredPhoneSchema, optionalPhoneSchema, updatePhoneSchema, optionalPostalCodeSchema, updatePostalCodeSchema, optionalGstinSchema, updateGstinSchema };
