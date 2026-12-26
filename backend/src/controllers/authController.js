const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const Company = require('../models/Company');
const User = require('../models/User');
const { ApiError, asyncHandler, signAccess, signRefresh, sha256, audit } = require('../utils/helpers');
const { sendEmail } = require('../services/notificationService');
const logger = require('../utils/logger');

function publicUser(user) {
  return {
    _id: user._id, companyId: user.companyId,
    fullName: user.fullName, email: user.email,
    phone: user.phone, role: user.role, employeeId: user.employeeId, department: user.department,
    designation: user.designation, assignedLocations: user.assignedLocations, assignedGates: user.assignedGates,
    canInviteVisitors: user.canInviteVisitors, status: user.status,
  };
}

function refreshCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    path: '/api/v1/auth',
  };
}

async function issueTokens(res, user, { previousTokenHash = null, familyId = null } = {}) {
  const fid = familyId || user.refreshTokenFamily || crypto.randomUUID();
  const refresh = signRefresh(user, fid);
  if (previousTokenHash) {
    const used = Array.isArray(user.usedRefreshTokenHashes) ? [...user.usedRefreshTokenHashes] : [];
    used.push(previousTokenHash);
    user.usedRefreshTokenHashes = used.slice(-20);
  } else {
    user.usedRefreshTokenHashes = [];
  }
  user.refreshTokenFamily = fid;
  user.refreshTokenHash = sha256(refresh);
  user.lastLoginAt = new Date();
  await user.save();
  res.cookie('refreshToken', refresh, {
    ...refreshCookieOptions(),
    maxAge: 7 * 24 * 3600 * 1000,
  });
  return signAccess(user);
}

async function revokeAllRefreshTokens(user) {
  user.refreshTokenHash = null;
  user.refreshTokenFamily = null;
  user.usedRefreshTokenHashes = [];
  await user.save();
}

// POST /auth/register-company — disabled; only Super Admin can create companies
const registerCompany = asyncHandler(async (req, res) => {
  throw new ApiError(403, 'Public company registration is disabled. Please contact EntryMate Super Admin to onboard your company.', 'PUBLIC_REGISTRATION_DISABLED');
});

const loginSchema = z.object({ email: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address'), password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required') });

const login = asyncHandler(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await User.findOne({ email: email.toLowerCase() });
  if (!user) throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  if (user.status === 'suspended') throw new ApiError(403, 'This account has been suspended. Contact your administrator.', 'SUSPENDED');
  if (user.status === 'invited') throw new ApiError(403, 'Your account is not activated yet. Please use the activation link sent to your email.', 'ACCOUNT_NOT_ACTIVATED');
  const ok = await user.comparePassword(password);
  if (!ok) throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  // Transparently upgrade legacy bcrypt hashes to Argon2id
  if (user.needsPasswordRehash()) {
    user.passwordHash = await User.hashPassword(password);
  }
  let company = null;
  if (user.companyId) {
    company = await Company.findById(user.companyId);
    if (!company || company.status === 'suspended') throw new ApiError(403, 'This company account is suspended.', 'COMPANY_SUSPENDED');
  }
  const accessToken = await issueTokens(res, user, { familyId: crypto.randomUUID() });
  await audit(req, 'auth.login', 'User', user._id, { role: user.role }, { companyId: user.companyId || null });
  res.json({ success: true, data: { accessToken, user: publicUser(user), company } });
});

const refresh = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken || req.body?.refreshToken;
  if (!token) throw new ApiError(401, 'No refresh token', 'UNAUTHORIZED');
  let payload;
  try { payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET); }
  catch { throw new ApiError(401, 'Invalid refresh token', 'UNAUTHORIZED'); }
  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') {
    throw new ApiError(401, 'Session expired. Please log in again.', 'UNAUTHORIZED');
  }

  const presentedHash = sha256(token);

  // Refresh token reuse detection: if an already-rotated token is replayed,
  // revoke the entire token family immediately to neutralize stolen tokens.
  if (Array.isArray(user.usedRefreshTokenHashes) && user.usedRefreshTokenHashes.includes(presentedHash)) {
    await revokeAllRefreshTokens(user);
    res.clearCookie('refreshToken', refreshCookieOptions());
    logger.warn('security.refresh_token_reuse_detected', { userId: String(user._id), companyId: user.companyId ? String(user.companyId) : null });
    await audit(req, 'auth.refresh_reuse_detected', 'User', user._id, { reason: 'Refresh token replay detected; session family revoked' }, { companyId: user.companyId || null });
    throw new ApiError(401, 'Refresh token reuse detected. All sessions have been revoked for security.', 'REFRESH_TOKEN_REUSED');
  }

  if (!user.refreshTokenHash || user.refreshTokenHash !== presentedHash || (payload.fid && user.refreshTokenFamily && payload.fid !== user.refreshTokenFamily)) {
    throw new ApiError(401, 'Session expired. Please log in again.', 'UNAUTHORIZED');
  }

  if (user.companyId) {
    const company = await Company.findById(user.companyId).select('status').lean();
    if (!company || company.status === 'suspended') throw new ApiError(403, 'This company account is suspended.', 'COMPANY_SUSPENDED');
  }

  const accessToken = await issueTokens(res, user, {
    previousTokenHash: presentedHash,
    familyId: user.refreshTokenFamily || payload.fid,
  });
  res.json({ success: true, data: { accessToken, user: publicUser(user) } });
});

const logout = asyncHandler(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
      await User.findByIdAndUpdate(payload.sub, {
        refreshTokenHash: null,
        refreshTokenFamily: null,
        usedRefreshTokenHashes: [],
      });
    } catch {}
  }
  res.clearCookie('refreshToken', refreshCookieOptions());
  res.json({ success: true, message: 'Logged out' });
});

const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = z.object({ email: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address') }).parse(req.body);
  const user = await User.findOne({ email: email.toLowerCase() });
  // Always respond the same way to avoid account enumeration
  if (user) {
    const raw = crypto.randomBytes(32).toString('hex');
    user.passwordResetTokenHash = sha256(raw);
    user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();
    const link = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${raw}&email=${encodeURIComponent(user.email)}`;
    await sendEmail({
      companyId: user.companyId, recipient: user.email, type: 'password_reset',
      subject: 'Reset your EntryMate password',
      body: `Hello ${user.fullName},\n\nReset your password using this link (valid 1 hour):\n${link}\nIf you did not request this, ignore this email.\n\n— EntryMate`,
    });
  }
  res.json({ success: true, message: 'If an account exists for this email, a password reset link has been sent.' });
});

const resetPassword = asyncHandler(async (req, res) => {
  const { email, token, password } = z.object({
    email: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address'),
    token: z.string({ required_error: 'Reset token is missing. Open the link from your email.' }).min(10, 'Reset token is invalid. Request a new reset link.'),
    password: z.string({ required_error: 'Password is required' }).min(8, 'Password must be at least 8 characters'),
  }).parse(req.body);
  const hash = sha256(token);
  const user = await User.findOne({
    email: email.toLowerCase(),
    $or: [{ passwordResetTokenHash: hash }, { activationTokenHash: hash }],
  });
  const isResetValid = user && user.passwordResetTokenHash === hash && user.passwordResetExpires && user.passwordResetExpires >= new Date();
  const isActValid = user && user.activationTokenHash === hash && user.activationTokenExpires && user.activationTokenExpires >= new Date();
  if (!isResetValid && !isActValid) {
    throw new ApiError(400, 'Link is invalid or expired. Request a new one.', 'INVALID_TOKEN');
  }
  if (user.status === 'suspended') throw new ApiError(403, 'This account has been suspended.', 'SUSPENDED');
  user.passwordHash = await User.hashPassword(password);
  user.passwordResetTokenHash = null;
  user.passwordResetExpires = null;
  user.activationTokenHash = null;
  user.activationTokenExpires = null;
  user.emailVerified = true;
  if (user.status === 'invited') user.status = 'active';
  user.refreshTokenHash = null;
  user.refreshTokenFamily = null;
  user.usedRefreshTokenHashes = [];
  await user.save();
  await audit(req, isActValid ? 'auth.account_activated' : 'auth.password_reset', 'User', user._id, {}, { companyId: user.companyId || null, branchId: user.branchId || null });
  res.json({ success: true, message: isActValid ? 'Account activated. Please log in.' : 'Password updated. Please log in.' });
});

const verifyActivationToken = asyncHandler(async (req, res) => {
  const { email, token } = z.object({ email: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address'), token: z.string({ required_error: 'Activation token is missing. Open the link from your email.' }).min(10, 'Activation token is invalid. Request a new activation link.') }).parse(req.query);
  const user = await User.findOne({ email: email.toLowerCase(), activationTokenHash: sha256(token) })
    .populate('companyId', 'companyName');
  if (!user || !user.activationTokenExpires || user.activationTokenExpires < new Date()) {
    throw new ApiError(400, 'Activation link is invalid or expired.', 'INVALID_TOKEN');
  }
  if (user.status === 'suspended') throw new ApiError(403, 'This account has been suspended.', 'SUSPENDED');
  res.json({
    success: true,
    data: {
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      companyName: user.companyId?.companyName || '',
    },
  });
});

const activateAccount = asyncHandler(async (req, res) => {
  const { email, token, password } = z.object({
    email: z.string({ required_error: 'Email is required' }).trim().email('Enter a valid email address'),
    token: z.string({ required_error: 'Activation token is missing. Open the link from your email.' }).min(10, 'Activation token is invalid. Request a new activation link.'),
    password: z.string({ required_error: 'Password is required' }).min(8, 'Password must be at least 8 characters'),
  }).parse(req.body);
  const user = await User.findOne({ email: email.toLowerCase(), activationTokenHash: sha256(token) });
  if (!user || !user.activationTokenExpires || user.activationTokenExpires < new Date()) {
    throw new ApiError(400, 'Activation link is invalid or expired.', 'INVALID_TOKEN');
  }
  if (user.status === 'suspended') throw new ApiError(403, 'This account has been suspended.', 'SUSPENDED');
  if (user.companyId) {
    const company = await Company.findById(user.companyId).select('status').lean();
    if (!company || company.status === 'suspended') throw new ApiError(403, 'Company account is suspended.', 'COMPANY_SUSPENDED');
  }
  user.passwordHash = await User.hashPassword(password);
  user.activationTokenHash = null;
  user.activationTokenExpires = null;
  user.status = 'active';
  user.emailVerified = true;
  user.refreshTokenHash = null;
  user.refreshTokenFamily = null;
  user.usedRefreshTokenHashes = [];
  await user.save();
  await audit(req, 'auth.account_activated', 'User', user._id, { role: user.role }, { companyId: user.companyId || null });
  res.json({ success: true, message: 'Account activated successfully. You can now log in.' });
});

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { user: publicUser(req.user) } });
});

module.exports = { registerCompany, login, refresh, logout, forgotPassword, resetPassword, verifyActivationToken, activateAccount, me, publicUser };
