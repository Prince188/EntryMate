/**
 * Local E2E verification harness — NOT used by the app in production.
 * The app itself requires MONGODB_URI (MongoDB Atlas). This script spins up a
 * throwaway in-memory MongoDB solely so you can verify every flow locally:
 *   node scripts/e2e-test.js
 */
process.env.JWT_ACCESS_SECRET = 'test-access-secret-long-enough';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-long-enough';
process.env.OTP_PEPPER = 'test-pepper';
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.CASHFREE_APP_ID = 'test-cashfree-app-id';
process.env.CASHFREE_SECRET_KEY = 'test-cashfree-secret-key';
process.env.CASHFREE_ENV = 'sandbox';
process.env.BACKEND_URL = 'http://localhost:5000';
process.env.BILLING_LEGAL_NAME = 'EntryMate Technologies Pvt Ltd';
process.env.BILLING_GSTIN = '24ABCDE1234F1Z5';
process.env.BILLING_ADDRESS = 'Surat, Gujarat, India';
process.env.BILLING_GST_RATE = '18';

const { MongoMemoryServer } = require('mongodb-memory-server');

let passed = 0, failed = 0;
function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name} ${extra}`); }
}

async function main() {
  console.log('Starting in-memory MongoDB for test…');
  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri('entrymate_test');
  const connectDB = require('../src/config/db');
  await connectDB();
  const { seedIfEmpty } = require('../src/seed/seed');
  await seedIfEmpty();
  const app = require('../src/app');
  const { initRealtime, closeRealtime } = require('../src/services/realtimeService');
  const cashfreeService = require('../src/services/cashfreeService');
  const { Invoice, SubscriptionPeriod, Subscription } = require('../src/models/Subscription');
  const crypto = require('crypto');

  // Stub Cashfree REST calls (no live network in E2E); keep HMAC verification real.
  const cfCalls = { createOrder: [], fetchOrderStatus: [] };
  const paidOrders = new Map();
  cashfreeService.createOrder = async (args) => {
    cfCalls.createOrder.push(args);
    const cfOrderId = `CF_ORD_${Date.now()}_${cfCalls.createOrder.length}`;
    return { cfOrderId, paymentSessionId: `session_${cfOrderId}`, orderStatus: 'ACTIVE' };
  };
  cashfreeService.fetchOrderStatus = async (orderId) => {
    cfCalls.fetchOrderStatus.push(orderId);
    const state = paidOrders.get(orderId);
    if (!state) return { orderStatus: 'ACTIVE', orderAmount: 0, cfPaymentId: '', paymentStatus: 'PENDING', paymentMessage: '' };
    return state;
  };
  const server = app.listen(0);
  initRealtime(server);
  const socketOrigin = `http://127.0.0.1:${server.address().port}`;
  const base = `${socketOrigin}/api/v1`;
  console.log(`\nAPI under test: ${base}\n`);

  async function call(method, path, { token, body, cookie } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json, cookie: res.headers.get('set-cookie') };
  }
  const login = async (email, password) => {
    const r = await call('POST', '/auth/login', { body: { email, password } });
    return { token: r.json.data?.accessToken, user: r.json.data?.user, cookie: r.cookie, res: r };
  };

  // 1. health + public plans
  let r = await call('GET', '/health');
  check('health', r.status === 200 && r.json.success === true);
  r = await call('GET', '/public/plans');
  check('public plans seeded (4)', r.status === 200 && r.json.data.length === 4 && r.json.data.some((p) => p.planName === 'Starter' && p.monthlyPrice === 999), JSON.stringify(r.json.data).slice(0, 200));

  // 2. logins
  const sup = await login('super@entrymate.in', 'Admin@123');
  check('super admin login', !!sup.token && sup.user.role === 'super_admin', JSON.stringify(sup.res.json).slice(0, 200));
  const adminL = await login('admin@abctech.in', 'Demo@123');
  check('company admin login', !!adminL.token && adminL.user.role === 'company_admin');
  const hrL = await login('hr@abctech.in', 'Demo@123');
  check('hr login', !!hrL.token);
  const empL = await login('rohan@abctech.in', 'Demo@123');
  check('employee login', !!empL.token && empL.user.role === 'employee');
  const guardL = await login('guard1@abctech.in', 'Demo@123');
  check('guard login', !!guardL.token && guardL.user.role === 'security_guard');
  const bad = await login('admin@abctech.in', 'wrong-password');
  check('wrong password rejected', bad.res.status === 401);

  const AT = adminL.token, HT = hrL.token, ET = empL.token, GT = guardL.token, ST = sup.token;

  // refresh flow
  r = await call('POST', '/auth/refresh', { cookie: adminL.cookie });
  check('refresh token issues new access token', r.status === 200 && !!r.json.data.accessToken, JSON.stringify(r.json).slice(0, 160));

  // 3. seeded structure
  const locs = (await call('GET', '/locations?limit=100', { token: AT })).json.data;
  const gates = (await call('GET', '/gates?limit=100', { token: AT })).json.data;
  const surat = locs.find((l) => l.locationName.includes('Surat'));
  const visitorGate = gates.find((g) => g.gateName === 'Visitor Gate');
  const mainGate = gates.find((g) => g.gateName === 'Main Gate');
  check('seeded Surat active + gates', surat.activationStatus === 'active' && visitorGate.status === 'active');
  const users = (await call('GET', '/users?limit=100', { token: AT })).json.data;
  const rohan = users.find((u) => u.email === 'rohan@abctech.in');
  check('seeded users', users.length >= 7 && !!rohan);

  // 4. dashboard
  r = await call('GET', '/companies/dashboard', { token: AT });
  check('company dashboard counts', r.status === 200 && typeof r.json.data.visitorsToday === 'number' && r.json.data.currentlyInside >= 1, JSON.stringify(r.json.data).slice(0, 200));
  r = await call('GET', '/admin/dashboard', { token: ST });
  check('super admin dashboard', r.status === 200 && r.json.data.totalCompanies >= 1 && r.json.data.monthlyRecurringRevenue === 1999);

  // 5. HR creates invitation (always auto-approved without needing approveImmediately) -> OTP/QR issued
  const todayStr = new Date().toISOString().slice(0, 10);
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: {
      visitorName: 'Test Visitor One', visitorPhone: '+91 90000 11111', visitorEmail: 'test1@example.com',
      visitorOrganization: 'Acme', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id,
      purpose: 'E2E gate test', visitDate: todayStr, expectedArrival: '10:00 AM',
    },
  });
  check('HR invitation auto-approved without flag', r.status === 201 && r.json.data.invitation.approvalStatus === 'approved', JSON.stringify(r.json).slice(0, 300));
  const inv1 = r.json.data.invitation; const otp1 = r.json.data.gatePass?.otp; const qr1 = r.json.data.gatePass?.qrToken;
  check('OTP + QR issued on approval', /^\d{6}$/.test(otp1 || '') && (qr1 || '').length >= 32);

  // Admin invitation is also always auto-approved even if approveImmediately is omitted/false
  r = await call('POST', '/visitors/invitations', {
    token: AT,
    body: {
      visitorName: 'Admin Auto Guest', visitorPhone: '+91 90000 11199', visitorEmail: 'adminauto@example.com',
      hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id,
      purpose: 'Admin auto-approve check', visitDate: todayStr, approveImmediately: false,
    },
  });
  check('Company Admin invitation always auto-approved', r.status === 201 && r.json.data.invitation.approvalStatus === 'approved' && /^\d{6}$/.test(r.json.data.gatePass?.otp || ''), JSON.stringify(r.json).slice(0, 260));

  // 6. WRONG gate rejected (visitorGate pass presented at Main Gate by guard1 who is assigned to both)
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otp1, gateId: mainGate._id } });
  check('wrong gate rejected', r.status === 400 && /gate/i.test(r.json.message), JSON.stringify(r.json).slice(0, 200));

  // 7. correct gate verifies & masks/omits confidential fields
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otp1, gateId: visitorGate._id } });
  check('verify OTP at correct gate', r.status === 200 && r.json.data.verified === true && r.json.data.visitor.fullName === 'Test Visitor One', JSON.stringify(r.json).slice(0, 250));
  check('guard verify masks phone/email & hides confidential fields', r.json.data.purpose === undefined && r.json.data.visitor.phone === '*********111' && r.json.data.visitor.email === '**st1@*******.com' && r.json.data.visitor.organization === undefined && r.json.data.host.email === undefined && r.json.data.host.phone === undefined && r.json.data.host.department === undefined, JSON.stringify(r.json.data).slice(0, 250));

  // 8. check-in, then duplicate entry prevented (both OTP reuse and direct re-check-in)
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id, via: 'otp' } });
  check('check-in succeeds', r.status === 200 && r.json.data.invitation.approvalStatus === 'checked_in', JSON.stringify(r.json).slice(0, 200));
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id, via: 'otp' } });
  check('duplicate check-in prevented', r.status === 400, JSON.stringify(r.json).slice(0, 160));
  r = await call('POST', '/gate/verify-qr', { token: GT, body: { qrToken: qr1, gateId: visitorGate._id } });
  check('reused QR rejected after entry', r.status === 400, JSON.stringify(r.json).slice(0, 160));

  // 9. currently inside -> check-out -> duplicate check-out prevented
  r = await call('GET', '/gate/current-visitors', { token: GT });
  const insideRec = r.json.data.find((l) => l.visitorInvitationId === inv1._id);
  check('current visitors includes checked-in', !!insideRec);
  check('current visitors masks phone/email & hides confidential fields', insideRec && insideRec.invitation?.purpose === undefined && insideRec.invitation?.notes === undefined && insideRec.visitorId?.phone === '*********111' && insideRec.visitorId?.email === '**st1@*******.com' && insideRec.invitation?.hostUserId?.phone === undefined);
  r = await call('GET', '/visitors', { token: GT });
  check('guard blocked from staff /visitors endpoint', r.status === 403);
  r = await call('POST', '/gate/check-out', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id } });
  check('check-out succeeds', r.status === 200 && r.json.data.invitation.approvalStatus === 'checked_out');
  r = await call('POST', '/gate/check-out', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id } });
  check('duplicate check-out prevented', r.status === 400);

  // 10. registration link -> public submit -> pending -> approve -> QR verify + check-in
  r = await call('POST', '/registration-links', { token: HT, body: { locationId: surat._id, gateId: visitorGate._id, assignedApprover: hrL.user._id, expiresInDays: 2, maxSubmissions: 1 } });
  check('registration link created', r.status === 201 && !!r.json.data.token, JSON.stringify(r.json).slice(0, 200));
  const linkToken = r.json.data.token;
  r = await call('GET', `/public/registration/${linkToken}`);
  check('public link readable without auth', r.status === 200 && r.json.data.companyName === 'ABC Technologies' && r.json.data.gateName === 'Visitor Gate');
  r = await call('POST', `/public/registration/${linkToken}/submit`, {
    body: {
      visitorName: 'Self Reg Visitor', visitorPhone: '+91 90000 22222', visitorEmail: 'self@example.com',
      accompanyingCount: 2, accompanyingNames: ['Amit Shah', 'Neha Mehta'],
      idProofType: 'aadhaar', idProofLast4: '4321',
      assetsCarried: '1 Dell laptop', policyAccepted: true, purpose: 'Vendor meeting', visitDate: todayStr,
    },
  });
  check('public self-registration submitted (pending)', r.status === 201 && r.json.data.status === 'pending_approval', JSON.stringify(r.json).slice(0, 220));
  const selfRef = r.json.data.referenceId;
  r = await call('POST', `/public/registration/${linkToken}/submit`, { body: { visitorName: 'Second', visitorPhone: '+91 90000 22223', visitorEmail: 'second@example.com', purpose: 'Second visit', visitDate: todayStr } });
  check('single-use link exhausted', r.status === 410, JSON.stringify(r.json).slice(0, 160));
  r = await call('GET', '/approvals/pending?limit=100', { token: HT });
  const selfInv = r.json.data.find((i) => i.referenceId === selfRef);
  check('self-registration appears in approvals with extended fields', !!selfInv && selfInv.accompanyingCount === 2 && selfInv.accompanyingNames?.length === 2 && selfInv.idProofLast4 === '4321' && selfInv.policyAccepted === true);
  r = await call('POST', `/approvals/${selfInv._id}/approve`, { token: HT, body: { gateId: mainGate._id } });
  check('approve self-registration issues pass', r.status === 200 && !!r.json.data.gatePass?.qrToken, JSON.stringify(r.json).slice(0, 200));
  const qr2 = r.json.data.gatePass.qrToken;
  r = await call('POST', '/gate/verify-qr', { token: GT, body: { qrToken: qr2, gateId: mainGate._id } });
  check('QR verify works for self-registered visitor', r.status === 200 && r.json.data.verified === true && r.json.data.purpose === undefined && r.json.data.accompanyingCount === 2 && r.json.data.accompanyingNames?.[0] === 'Amit Shah' && r.json.data.idProofLast4 === '4321' && r.json.data.assetsCarried === '1 Dell laptop', JSON.stringify(r.json).slice(0, 200));

  // 11. walk-in flow (with accompanying guests, vehicle, ID check + host-scoped approval)
  const guardGates = (await call('GET', '/gates?limit=100', { token: GT })).json.data;
  const walkGate = guardGates.find((g) => g._id === mainGate._id);
  r = await call('POST', '/gate/walk-in', {
    token: GT,
    body: {
      visitorName: 'Walk In Person', visitorPhone: '+91 90000 33333', vehicleNumber: 'GJ 05 XY 9999',
      accompanyingCount: 1, accompanyingNames: ['Walk Guest'], idProofType: 'pan', idProofLast4: '9876',
      hostUserId: rohan._id, purpose: 'Urgent docs', locationId: surat._id, gateId: walkGate._id,
    },
  });
  check('walk-in creates pending request', r.status === 201 && r.json.data.invitation.approvalStatus === 'pending_approval', JSON.stringify(r.json).slice(0, 300));
  const walkInvId = r.json.data.invitation._id;
  r = await call('POST', `/approvals/${walkInvId}/approve`, { token: HT, body: {} });
  check('HR cannot approve another employee walk-in (403)', r.status === 403);
  r = await call('POST', `/approvals/${walkInvId}/approve`, { token: ET, body: {} });
  check('host employee approves own walk-in with NO OTP/QR pass', r.status === 200 && r.json.data.gatePass === null, JSON.stringify(r.json).slice(0, 200));
  r = await call('POST', `/visitors/${walkInvId}/regenerate-pass`, { token: ET, body: {} });
  check('regenerate-pass blocked for walk-in (400 WALK_IN_NO_PASS)', r.status === 400 && r.json.code === 'WALK_IN_NO_PASS');
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: walkInvId, gateId: walkGate._id, via: 'walk_in' } });
  check('guard directly checks in approved walk-in without OTP/QR', r.status === 200 && r.json.data.invitation.approvalStatus === 'checked_in', JSON.stringify(r.json).slice(0, 220));

  // Rejected walk-in shows as rejected to the guard (cannot check in)
  const rejWalk = await call('POST', '/gate/walk-in', {
    token: GT,
    body: { visitorName: 'Rejected Walk Guest', visitorPhone: '+91 90000 33334', hostUserId: rohan._id, locationId: surat._id, gateId: walkGate._id, purpose: 'Sales pitch' },
  });
  const rejWalkId = rejWalk.json.data.invitation._id;
  await call('POST', `/approvals/${rejWalkId}/reject`, { token: ET, body: { reason: 'Busy right now' } });
  const guardExpAfterRej = await call('GET', `/gate/expected?gateId=${walkGate._id}`, { token: GT });
  const foundRejected = guardExpAfterRej.json.data?.find((x) => x._id === rejWalkId);
  check('rejected walk-in appears in guard expected list with rejected status & reason', foundRejected?.approvalStatus === 'rejected' && foundRejected?.rejectionReason === 'Busy right now', JSON.stringify(foundRejected || {}).slice(0, 200));
  const checkInRejected = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: rejWalkId, gateId: walkGate._id, via: 'walk_in' } });
  check('guard blocked from checking in rejected walk-in (400)', checkInRejected.status === 400);

  // 11b. Role-based host/approver auto-lock for employees vs delegation for HR
  r = await call('POST', '/registration-links', { token: ET, body: { linkName: 'Emp Link', locationId: surat._id, assignedApprover: hrL.user._id, hostUserId: hrL.user._id, expiresInDays: 2, maxSubmissions: 1 } });
  check('employee link forces approver & host to self', r.status === 201 && r.json.data.assignedApprover === rohan._id && r.json.data.hostUserId === rohan._id && r.json.data.department === (rohan.department || ''), JSON.stringify(r.json).slice(0, 220));
  const empLinkId = r.json.data._id;
  r = await call('DELETE', `/registration-links/${empLinkId}`, { token: HT });
  check('HR cannot revoke employee-owned link (404)', r.status === 404);
  r = await call('POST', '/visitors/invitations', {
    token: ET,
    body: {
      visitorName: 'Emp Self Guest', visitorPhone: '+91 90000 55555',
      hostUserId: hrL.user._id, department: 'Human Resources',
      locationId: surat._id, gateId: visitorGate._id, purpose: 'Code review', visitDate: todayStr,
    },
  });
  check('employee invitation forces host & dept to self and auto-approves', r.status === 201 && r.json.data.invitation.hostUserId === rohan._id && r.json.data.invitation.department === (rohan.department || '') && r.json.data.invitation.approvalStatus === 'approved' && /^\d{6}$/.test(r.json.data.gatePass?.otp || ''), JSON.stringify(r.json).slice(0, 220));
  const empSelfInvId = r.json.data.invitation._id;
  // Employee creates a second HR-only invitation test: HR creates an invitation for HR self
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: {
      visitorName: 'HR Own Guest', visitorPhone: '+91 90000 66666',
      hostUserId: hrL.user._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'HR interview', visitDate: todayStr,
    },
  });
  const hrOwnInvId = r.json.data.invitation._id;
  // Visitor list visibility: Employee sees only own (even with ?hostUserId), HR sees only own/created, Company Admin sees all
  r = await call('GET', `/visitors?limit=100&hostUserId=${hrL.user._id}`, { token: ET });
  check('employee visitor list ignores hostUserId filter & hides HR guests', r.status === 200 && r.json.data.every((v) => v.hostUserId?._id === rohan._id) && !r.json.data.some((v) => v._id === hrOwnInvId));
  r = await call('GET', '/visitors?limit=100', { token: HT });
  check('HR visitor list excludes other employee self-invitations', r.status === 200 && r.json.data.some((v) => v._id === hrOwnInvId) && !r.json.data.some((v) => v._id === empSelfInvId));
  r = await call('GET', `/visitors/${empSelfInvId}`, { token: HT });
  check('HR blocked from viewing employee private invitation detail (403)', r.status === 403);
  r = await call('GET', '/visitors?limit=100', { token: AT });
  check('Company Admin visitor list sees all company visitors', r.status === 200 && r.json.data.some((v) => v._id === empSelfInvId) && r.json.data.some((v) => v._id === hrOwnInvId));
  r = await call('POST', '/registration-links', { token: HT, body: { linkName: 'HR For Rohan', locationId: surat._id, assignedApprover: rohan._id, hostUserId: rohan._id, expiresInDays: 2, maxSubmissions: 1 } });
  check('HR can create link on behalf of employee', r.status === 201 && r.json.data.assignedApprover === rohan._id && r.json.data.hostUserId === rohan._id);
  const hrForRohanId = r.json.data._id;
  r = await call('GET', '/registration-links?limit=100', { token: ET });
  check('employee sees link HR created on their behalf', r.status === 200 && r.json.data.some((l) => l._id === hrForRohanId));

  // 11c. Separate HR & Manager roles have identical access
  const mkStaff = async (name, email, role, dept) => call('POST', '/users', { token: AT, body: { fullName: name, email, role, department: dept, password: 'Password@123' } });
  const rHr = await mkStaff('Pure HR', 'purehr@abctech.in', 'hr', 'Human Resources');
  const rMgr = await mkStaff('Dept Manager', 'mgr@abctech.in', 'manager', 'Engineering');
  check('Admin can add separate hr and manager roles', rHr.status === 201 && rMgr.status === 201 && rHr.json.data.user.role === 'hr' && rMgr.json.data.user.role === 'manager');
  const pureHrL = await login('purehr@abctech.in', 'Password@123');
  const mgrL = await login('mgr@abctech.in', 'Password@123');
  const hrLink = await call('POST', '/registration-links', { token: pureHrL.token, body: { linkName: 'Pure HR Link', locationId: surat._id, assignedApprover: rohan._id, hostUserId: rohan._id, expiresInDays: 2, maxSubmissions: 1 } });
  const mgrLink = await call('POST', '/registration-links', { token: mgrL.token, body: { linkName: 'Manager Link', locationId: surat._id, assignedApprover: rohan._id, hostUserId: rohan._id, expiresInDays: 2, maxSubmissions: 1 } });
  check('hr and manager can both delegate registration links', hrLink.status === 201 && mgrLink.status === 201);
  const hrViewEmp = await call('GET', `/visitors/${empSelfInvId}`, { token: pureHrL.token });
  const mgrViewEmp = await call('GET', `/visitors/${empSelfInvId}`, { token: mgrL.token });
  check('hr and manager both blocked from other employee private visitors (403)', hrViewEmp.status === 403 && mgrViewEmp.status === 403);

  // 12. Public self-registration disabled; Super Admin creates companies + single active office
  r = await call('POST', '/auth/register-company', { body: { companyName: 'Limit Test Co', companyEmail: 'hr@limittest.in', adminName: 'Limit Admin', adminEmail: 'admin@limittest.in', password: 'Demo@123', planSlug: 'starter' } });
  check('public self-registration is disabled (403)', r.status === 403 && r.json.code === 'PUBLIC_REGISTRATION_DISABLED', JSON.stringify(r.json).slice(0, 180));

  r = await call('POST', '/admin/companies', {
    token: ST,
    body: {
      companyName: 'Company A Corp', companyEmail: 'contact@companya.in', city: 'Surat', address: 'Ring Road', planSlug: 'growth',
      adminName: 'Owner A', adminEmail: 'ownera@companya.in', password: 'Password@123',
    },
  });
  check('Super Admin creates Company A + auto-creates 1 active office', r.status === 201 && r.json.data.owner.role === 'company_admin' && r.json.data.office?.activationStatus === 'active', JSON.stringify(r.json).slice(0, 240));
  const companyA = r.json.data.company;

  r = await call('POST', '/admin/companies', {
    token: ST,
    body: {
      companyName: 'Company B Ltd', companyEmail: 'contact@companyb.in', city: 'Mumbai', planSlug: 'starter',
      adminName: 'Owner B', adminEmail: 'ownerb@companyb.in', password: 'Password@123',
    },
  });
  check('Super Admin creates Company B (Starter) + auto-creates 1 active office', r.status === 201 && r.json.data.office?.activationStatus === 'active', JSON.stringify(r.json).slice(0, 220));
  const companyB = r.json.data.company;

  // Duplicate company email rejected
  r = await call('POST', '/admin/companies', {
    token: ST,
    body: { companyName: 'Dup Co', companyEmail: 'contact@companyb.in', adminName: 'Dup', adminEmail: 'unique@dup.in', password: 'Password@123' },
  });
  check('duplicate company email rejected (409)', r.status === 409);

  const ownerAL = await login('ownera@companya.in', 'Password@123');
  const ownerBL = await login('ownerb@companyb.in', 'Password@123');
  check('Company Owner A & Owner B log in', !!ownerAL.token && !!ownerBL.token);
  const OAT = ownerAL.token, OBT = ownerBL.token;

  // Creating a 2nd office is blocked (1 office per company)
  r = await call('POST', '/locations', { token: OAT, body: { locationName: 'Second Office', city: 'Ahmedabad' } });
  check('creating 2nd office blocked (403 SINGLE_OFFICE_ONLY)', r.status === 403 && r.json.code === 'SINGLE_OFFICE_ONLY', JSON.stringify(r.json).slice(0, 180));

  // Company profile update syncs to the single office
  await call('PATCH', '/companies/me', { token: OAT, body: { address: 'Updated Tower 1', city: 'Surat' } });
  const locsA = (await call('GET', '/locations', { token: OAT })).json.data;
  check('company settings update syncs single office', locsA.length === 1 && locsA[0].address === 'Updated Tower 1');

  // Multiple gates supported inside the 1 office + Starter gate limit (2) enforced
  const mkGateB = async (name) => (await call('POST', '/gates', { token: OBT, body: { gateName: name } })).json.data;
  const gB1 = await mkGateB('Main Gate');
  const gB2 = await mkGateB('Visitor Gate');
  const gB3 = await mkGateB('Delivery Gate');
  check('gates auto-resolve single office when locationId omitted', !!gB1?._id && !!gB2?._id && !!gB3?._id);

  const actG1 = await call('PATCH', `/gates/${gB1._id}/status`, { token: OBT, body: { status: 'active' } });
  const actG2 = await call('PATCH', `/gates/${gB2._id}/status`, { token: OBT, body: { status: 'active' } });
  const actG3 = await call('PATCH', `/gates/${gB3._id}/status`, { token: OBT, body: { status: 'active' } });
  check('Starter: 2 gates activate, 3rd gate BLOCKED by backend limit', actG1.status === 200 && actG2.status === 200 && actG3.status === 403 && actG3.json.code === 'GATE_LIMIT', JSON.stringify(actG3.json).slice(0, 180));

  // Invitations & registration links auto-resolve single office when locationId omitted
  r = await call('POST', '/visitors/invitations', {
    token: OBT,
    body: {
      visitorName: 'B Visitor', visitorPhone: '+91 90000 77777', hostUserId: ownerBL.user._id,
      gateId: gB1._id, visitDate: todayStr, approveImmediately: true,
    },
  });
  check('invitation auto-resolves single office when locationId omitted', r.status === 201 && r.json.data.invitation.approvalStatus === 'approved', JSON.stringify(r.json).slice(0, 200));

  // 13. Tenant isolation: Company A sees zero Company B or ABC visitors; OTP reuse rejected
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otp1, gateId: visitorGate._id } });
  check('OTP single-use: reuse after check-out rejected', r.status === 400);
  r = await call('GET', '/visitors?limit=100', { token: OAT });
  check('tenant isolation: Company A sees zero ABC/Company B visitors', r.status === 200 && r.json.data.length === 0, `got ${r.json.data?.length}`);

  // 14. reports + exports
  r = await call('GET', '/reports/visitors?from=' + todayStr + '&to=' + todayStr, { token: AT });
  check('visitors report', r.status === 200 && r.json.data.total >= 3, JSON.stringify(r.json.data).slice(0, 160));
  r = await call('GET', '/reports/gates', { token: AT });
  check('gate report', r.status === 200 && Array.isArray(r.json.data));
  const csvRes = await fetch(`${base}/reports/visitors?export=csv`, { headers: { Authorization: `Bearer ${AT}` } });
  const csvText = await csvRes.text();
  check('CSV export (Admin)', csvRes.status === 200 && csvText.includes('Reference') && csvText.includes('EM-'));
  const empCsvRes = await fetch(`${base}/reports/visitors?export=csv`, { headers: { Authorization: `Bearer ${ET}` } });
  const empCsvText = await empCsvRes.text();
  check('employee downloads own visitor CSV & excludes HR guests', empCsvRes.status === 200 && empCsvText.includes('Emp Self Guest') && !empCsvText.includes('HR Own Guest'));

  // 15. super admin upgrades Company B to Business -> 3rd gate activates
  const plans = (await call('GET', '/admin/plans', { token: ST })).json.data;
  const biz = plans.find((p) => p.slug === 'business');
  r = await call('POST', '/admin/subscriptions', { token: ST, body: { companyId: companyB._id, planId: biz._id, billingCycle: 'monthly', months: 12, subscriptionStatus: 'active', paymentStatus: 'paid' } });
  check('super admin upgrades Company B to Business plan', r.status === 200 && r.json.data.gateLimitSnapshot === 25, JSON.stringify(r.json).slice(0, 200));
  const companyBSubId = r.json.data._id;
  const manualInv = await Invoice.findOne({ companyId: companyB._id, paymentGateway: 'manual', action: 'manual' }).sort({ createdAt: -1 }).lean();
  const manualPdfRes = manualInv ? await fetch(`${base}/billing/invoices/${manualInv._id}/pdf`, { headers: { Authorization: `Bearer ${ST}` } }) : { status: 0, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) };
  const manualPdfBuf = Buffer.from(await manualPdfRes.arrayBuffer());
  check('super admin manual invoice has GST snapshot + downloadable PDF', manualInv?.status === 'paid' && manualInv?.paymentGateway === 'manual' && /^INV-\d{4}-\d{6}$/.test(manualInv?.invoiceNumber || '') && manualInv?.planName === 'Business' && manualInv?.billingCycle === 'monthly' && manualInv?.action === 'manual' && manualInv?.currency === 'INR' && manualInv?.subtotal > 0 && manualInv?.gstRate === 18 && manualInv?.gstAmount > 0 && manualInv?.totalAmount === manualInv.subtotal + manualInv.gstAmount && manualInv?.amount === manualInv.totalAmount && manualInv?.companySnapshot?.companyName === 'Company B Ltd' && manualPdfRes.status === 200 && (manualPdfRes.headers.get('content-type') || '').includes('application/pdf') && manualPdfBuf.slice(0, 5).toString() === '%PDF-' && manualPdfBuf.length > 1000, JSON.stringify({ inv: manualInv, status: manualPdfRes.status, len: manualPdfBuf.length }).slice(0, 420));

  r = await call('PATCH', `/admin/subscriptions/${companyBSubId}/extend`, { token: ST, body: { months: 1 } });
  const renewalInv = await Invoice.findOne({ companyId: companyB._id, paymentGateway: 'manual', action: 'renew' }).sort({ createdAt: -1 }).lean();
  check('super admin subscription extension creates manual GST invoice', r.status === 200 && renewalInv?.status === 'paid' && renewalInv?.invoiceNumber?.startsWith('INV-') && renewalInv?.planId && renewalInv?.planName === 'Business' && renewalInv?.billingCycle === 'monthly' && renewalInv?.subtotal > 0 && renewalInv?.gstRate === 18 && renewalInv?.gstAmount > 0 && renewalInv?.totalAmount === renewalInv.subtotal + renewalInv.gstAmount && renewalInv?.companySnapshot?.companyName === 'Company B Ltd', JSON.stringify({ status: r.status, inv: renewalInv }).slice(0, 380));

  r = await call('PATCH', `/gates/${gB3._id}/status`, { token: OBT, body: { status: 'active' } });
  check('after upgrade, Company B 3rd gate activates', r.status === 200, JSON.stringify(r.json).slice(0, 180));

  // 15b. Cashfree live checkout, GST invoices, webhook verification & PDF download
  r = await call('GET', '/companies/subscription', { token: OAT });
  check('subscription exposes cashfreeEnabled + cashfreeMode', r.status === 200 && r.json.data.cashfreeEnabled === true && r.json.data.cashfreeMode === 'sandbox', JSON.stringify(r.json.data && { enabled: r.json.data.cashfreeEnabled, mode: r.json.data.cashfreeMode }));
  r = await call('GET', '/admin/settings', { token: ST });
  check('admin settings exposes cashfreeConfigured + cashfreeEnv', r.status === 200 && r.json.data.cashfreeConfigured === true && r.json.data.cashfreeEnv === 'sandbox', JSON.stringify(r.json.data));

  r = await call('PATCH', '/companies/me', { token: OAT, body: { address: 'Updated Tower 1', city: 'Surat', gstin: '24abcde1234f1z5' } });
  check('company GSTIN saved uppercased', r.status === 200 && r.json.data.gstin === '24ABCDE1234F1Z5', JSON.stringify(r.json).slice(0, 160));

  r = await call('POST', '/billing/checkout-order', { token: OAT, body: { planSlug: 'enterprise', billingCycle: 'monthly' } });
  check('custom enterprise plan cannot be checked out (400)', r.status === 400, JSON.stringify(r.json).slice(0, 160));

  r = await call('POST', '/billing/checkout-order', { token: OAT, body: { planSlug: 'growth', billingCycle: 'monthly', action: 'renew', amount: 1 } });
  check('checkout-order creates Cashfree order with server-computed GST total', r.status === 200 && r.json.data.totalAmount === 2359 && r.json.data.currency === 'INR' && /^EM_ORD_\d+_[a-f0-9]+$/.test(r.json.data.orderId || '') && !!r.json.data.cfOrderId && !!r.json.data.paymentSessionId && r.json.data.cashfreeMode === 'sandbox', JSON.stringify(r.json).slice(0, 320));
  check('checkout-order sends server-computed amount + notify_url to Cashfree', cfCalls.createOrder.length === 1 && cfCalls.createOrder[0].orderAmount === 2359 && cfCalls.createOrder[0].orderMeta.notify_url === 'http://localhost:5000/api/v1/webhooks/cashfree' && String(cfCalls.createOrder[0].orderMeta.return_url).startsWith('http://localhost:5173/app/subscription?cf_order_id='), JSON.stringify(cfCalls.createOrder[0]).slice(0, 320));
  const cfOrder1 = r.json.data;
  const inv1Db = await Invoice.findById(cfOrder1.invoiceId).lean();
  check('pending invoice persisted with GST snapshot + company snapshot', inv1Db && inv1Db.status === 'pending' && inv1Db.subtotal === 1999 && inv1Db.gstRate === 18 && inv1Db.gstAmount === 360 && inv1Db.totalAmount === 2359 && inv1Db.amount === 2359 && inv1Db.planName === 'Growth' && inv1Db.billingCycle === 'monthly' && inv1Db.action === 'renew' && inv1Db.companySnapshot?.companyName === 'Company A Corp' && inv1Db.companySnapshot?.gstin === '24ABCDE1234F1Z5', JSON.stringify(inv1Db).slice(0, 320));

  r = await call('POST', '/billing/verify-order', { token: OAT, body: { orderId: cfOrder1.orderId } });
  check('verify-order rejects unpaid order (400 PAYMENT_NOT_COMPLETED)', r.status === 400 && r.json.code === 'PAYMENT_NOT_COMPLETED', JSON.stringify(r.json).slice(0, 200));

  r = await call('POST', '/billing/verify-order', { token: OBT, body: { orderId: cfOrder1.orderId } });
  check('verify-order enforces tenant isolation for another company (404/403)', [403, 404].includes(r.status), JSON.stringify(r.json).slice(0, 200));

  const pgCountBefore1 = await SubscriptionPeriod.countDocuments({ companyId: companyA._id });
  paidOrders.set(cfOrder1.orderId, { orderStatus: 'PAID', orderAmount: 2359, cfPaymentId: 'CF_PAY_1001', paymentStatus: 'SUCCESS', paymentMessage: 'Payment successful' });
  r = await call('POST', '/billing/verify-order', { token: OAT, body: { orderId: cfOrder1.orderId } });
  const paidInv1 = r.json.data?.invoice;
  const subAfterVerify = r.json.data?.subscription;
  const pgCountAfter1 = await SubscriptionPeriod.countDocuments({ companyId: companyA._id });
  check('verify-order marks invoice paid, assigns invoiceNumber, activates plan + period', r.status === 200 && paidInv1?.status === 'paid' && /^INV-\d{4}-\d{6}$/.test(paidInv1?.invoiceNumber || '') && paidInv1?.cfPaymentId === 'CF_PAY_1001' && !!paidInv1?.subscriptionId && paidInv1?.paidAt && subAfterVerify?.paymentStatus === 'paid' && subAfterVerify?.subscriptionStatus === 'active' && pgCountAfter1 === pgCountBefore1 + 1, JSON.stringify({ status: r.status, inv: paidInv1, sub: subAfterVerify?.subscriptionStatus, pgBefore: pgCountBefore1, pgAfter: pgCountAfter1 }).slice(0, 420));
  const verifyEndDate1 = subAfterVerify?.endDate;

  r = await call('POST', '/billing/verify-order', { token: OAT, body: { orderId: cfOrder1.orderId } });
  const pgCountAfterVerifyAgain = await SubscriptionPeriod.countDocuments({ companyId: companyA._id });
  const subStill = await require('../src/models/Subscription').Subscription.findOne({ companyId: companyA._id }).lean();
  check('verify-order is idempotent for already-paid order (no duplicate period / no re-apply)', r.status === 200 && r.json.data?.invoice?.status === 'paid' && r.json.data?.alreadyProcessed === true && pgCountAfterVerifyAgain === pgCountAfter1 && new Date(subStill.endDate).getTime() === new Date(verifyEndDate1).getTime(), JSON.stringify({ status: r.status, alreadyProcessed: r.json.data?.alreadyProcessed, pg: pgCountAfterVerifyAgain }).slice(0, 260));

  // Webhook: invalid signature rejected
  const webhookUrl = `${base}/webhooks/cashfree`;
  const sendWebhook = async (payload, { ts = String(Math.floor(Date.now() / 1000)), sig } = {}) => {
    const raw = JSON.stringify(payload);
    const signature = sig !== undefined ? sig : crypto.createHmac('sha256', process.env.CASHFREE_SECRET_KEY).update(ts + raw).digest('base64');
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-webhook-timestamp': ts, 'x-webhook-signature': signature },
      body: raw,
    });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json };
  };
  const badHook = await sendWebhook({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: cfOrder1.orderId }, payment: { cf_payment_id: 'CF_PAY_1001', payment_status: 'SUCCESS' } } }, { sig: 'invalid-signature' });
  check('cashfree webhook rejects invalid x-webhook-signature (400 INVALID_WEBHOOK_SIGNATURE)', badHook.status === 400 && badHook.json.code === 'INVALID_WEBHOOK_SIGNATURE', JSON.stringify(badHook.json).slice(0, 200));

  // Webhook: valid signed success finalizes a fresh order, idempotent on replay
  r = await call('POST', '/billing/checkout-order', { token: OAT, body: { planSlug: 'growth', billingCycle: 'annual', action: 'renew' } });
  check('annual checkout-order GST totals (19990 + 18% = 23588)', r.status === 200 && r.json.data.totalAmount === 23588, JSON.stringify(r.json).slice(0, 220));
  const cfOrder2 = r.json.data;
  const pgCountBefore2 = await SubscriptionPeriod.countDocuments({ companyId: companyA._id });
  const successPayload = {
    type: 'PAYMENT_SUCCESS_WEBHOOK',
    data: { order: { order_id: cfOrder2.orderId }, payment: { cf_payment_id: 777002, payment_status: 'SUCCESS', payment_message: 'Payment successful' } },
  };
  const hook1 = await sendWebhook(successPayload);
  const inv2AfterHook = await Invoice.findById(cfOrder2.invoiceId).lean();
  const pgCountAfter2 = await SubscriptionPeriod.countDocuments({ companyId: companyA._id });
  const subAfterHook = await require('../src/models/Subscription').Subscription.findOne({ companyId: companyA._id }).lean();
  check('valid signed PAYMENT_SUCCESS_WEBHOOK finalizes invoice + activates annual plan', hook1.status === 200 && hook1.json.success === true && hook1.json.received === true && inv2AfterHook.status === 'paid' && inv2AfterHook.cfPaymentId === '777002' && /^INV-\d{4}-\d{6}$/.test(inv2AfterHook.invoiceNumber || '') && subAfterHook.billingCycle === 'annual' && subAfterHook.paymentStatus === 'paid' && pgCountAfter2 === pgCountBefore2 + 1, JSON.stringify({ hook: hook1.json, inv: inv2AfterHook, sub: subAfterHook.billingCycle, pgBefore: pgCountBefore2, pgAfter: pgCountAfter2 }).slice(0, 420));

  const replay = await sendWebhook(successPayload);
  const inv2AfterReplay = await Invoice.findById(cfOrder2.invoiceId).lean();
  const pgCountAfterReplay = await SubscriptionPeriod.countDocuments({ companyId: companyA._id });
  const subAfterReplay = await require('../src/models/Subscription').Subscription.findOne({ companyId: companyA._id }).lean();
  check('replayed PAYMENT_SUCCESS_WEBHOOK is idempotent (no duplicate SubscriptionPeriod, same endDate, invoice unchanged)', replay.status === 200 && replay.json.success === true && pgCountAfterReplay === pgCountAfter2 && inv2AfterReplay.invoiceNumber === inv2AfterHook.invoiceNumber && new Date(subAfterReplay.endDate).getTime() === new Date(subAfterHook.endDate).getTime(), JSON.stringify({ replay: replay.json, pgBefore: pgCountAfter2, pgAfter: pgCountAfterReplay }).slice(0, 260));

  // Super Admin extends the annual subscription by 12 months -> invoice must charge one annual price, not 12x
  r = await call('PATCH', `/admin/subscriptions/${subAfterHook._id}/extend`, { token: ST, body: { months: 12 } });
  const annualRenewalInv = await Invoice.findOne({ companyId: companyA._id, paymentGateway: 'manual', action: 'renew' }).sort({ createdAt: -1 }).lean();
  const subAfterAnnualExtend = await require('../src/models/Subscription').Subscription.findOne({ companyId: companyA._id }).lean();
  check('extending an annual subscription by 12 months charges annualPrice once (not 12x)', r.status === 200 && r.json.data?.billingCycle === 'annual' && new Date(subAfterAnnualExtend.endDate).getTime() > new Date(subAfterHook.endDate).getTime() && annualRenewalInv?.status === 'paid' && annualRenewalInv?.paymentGateway === 'manual' && annualRenewalInv?.action === 'renew' && annualRenewalInv?.planName === 'Growth' && annualRenewalInv?.billingCycle === 'annual' && annualRenewalInv?.subtotal === 19990 && annualRenewalInv?.gstRate === 18 && annualRenewalInv?.gstAmount === 3598 && annualRenewalInv?.totalAmount === 23588 && annualRenewalInv?.amount === 23588, JSON.stringify({ status: r.status, inv: annualRenewalInv, endBefore: subAfterHook.endDate, endAfter: subAfterAnnualExtend?.endDate }).slice(0, 420));

  // Webhook: failed payment marks pending invoice failed (renew has zero credit)
  r = await call('POST', '/billing/checkout-order', { token: OAT, body: { planSlug: 'starter', billingCycle: 'monthly', action: 'renew' } });
  const cfOrder3 = r.json.data;
  const failHook = await sendWebhook({ type: 'PAYMENT_FAILED_WEBHOOK', data: { order: { order_id: cfOrder3.orderId }, payment: { cf_payment_id: 'CF_PAY_FAIL_1', payment_status: 'FAILED', payment_message: 'Insufficient funds' } } });
  const inv3 = await Invoice.findById(cfOrder3.invoiceId).lean();
  check('PAYMENT_FAILED_WEBHOOK marks pending invoice failed with reason', failHook.status === 200 && inv3.status === 'failed' && inv3.failureReason === 'Insufficient funds', JSON.stringify({ hook: failHook.json, inv: inv3 }).slice(0, 260));

  // PDF invoice download
  const pdfUrl = `${base}/billing/invoices/${paidInv1._id}/pdf`;
  const fetchPdf = async (token) => {
    const res = await fetch(pdfUrl, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, contentType: res.headers.get('content-type') || '', disposition: res.headers.get('content-disposition') || '', buf };
  };
  const ownPdf = await fetchPdf(OAT);
  check('company admin downloads own paid invoice PDF (200, application/pdf, %PDF-)', ownPdf.status === 200 && ownPdf.contentType.includes('application/pdf') && ownPdf.buf.slice(0, 5).toString() === '%PDF-' && ownPdf.buf.length > 1000 && ownPdf.disposition.includes(`EntryMate-${paidInv1.invoiceNumber}.pdf`), JSON.stringify({ status: ownPdf.status, ct: ownPdf.contentType, disp: ownPdf.disposition, len: ownPdf.buf.length }).slice(0, 260));
  const superPdf = await fetchPdf(ST);
  check('super admin downloads paid invoice PDF (200, application/pdf, %PDF-)', superPdf.status === 200 && superPdf.contentType.includes('application/pdf') && superPdf.buf.slice(0, 5).toString() === '%PDF-', JSON.stringify({ status: superPdf.status, ct: superPdf.contentType }).slice(0, 200));
  const otherPdf = await fetchPdf(OBT);
  check('another company admin cannot download invoice PDF (404/403)', [403, 404].includes(otherPdf.status), JSON.stringify({ status: otherPdf.status }).slice(0, 120));
  const unpaidRes = await fetch(`${base}/billing/invoices/${cfOrder3.invoiceId}/pdf`, { headers: { Authorization: `Bearer ${OAT}` } });
  check('PDF download requires paid invoice (400)', unpaidRes.status === 400, JSON.stringify({ status: unpaidRes.status }).slice(0, 120));

  // 15c. Prorated remaining-balance credit on plan switch
  const starterPlan = plans.find((p) => p.slug === 'starter');
  const growthPlan = plans.find((p) => p.slug === 'growth');
  const businessPlan = plans.find((p) => p.slug === 'business');
  const nowB = new Date();
  const backStart = new Date(Date.UTC(nowB.getUTCFullYear(), nowB.getUTCMonth() - 2, Math.min(nowB.getUTCDate(), 28), 0, 0, 0));
  const backEnd = new Date(Date.UTC(backStart.getUTCFullYear(), backStart.getUTCMonth() + 12, backStart.getUTCDate(), 23, 59, 59));
  await Subscription.findOneAndUpdate({ companyId: companyB._id }, {
    planId: starterPlan._id, startDate: backStart, endDate: backEnd, billingCycle: 'annual',
    paymentStatus: 'paid', subscriptionStatus: 'active', amount: 9990,
    locationLimitSnapshot: starterPlan.locationLimit, gateLimitSnapshot: starterPlan.gateLimit,
    userLimitSnapshot: starterPlan.staffLimit, guardLimitSnapshot: starterPlan.guardLimit,
    cashfreeSubscriptionId: '',
  }, { new: true });

  r = await call('GET', '/billing/quote?planSlug=growth&billingCycle=annual&action=change_plan', { token: OBT });
  check('prorated quote: Starter annual used 2 months upgrading to Growth annual', r.status === 200 && r.json.data.planPrice === 19990 && r.json.data.creditApplied === 7992 && r.json.data.subtotal === 11998 && r.json.data.gstRate === 18 && r.json.data.gstAmount === 2160 && r.json.data.totalAmount === 14158 && /Starter/.test(r.json.data.creditNote || ''), JSON.stringify(r.json).slice(0, 340));

  r = await call('GET', '/billing/quote?planSlug=growth&billingCycle=annual&action=renew', { token: OBT });
  check('renewal quote gives zero credit', r.status === 200 && r.json.data.creditApplied === 0 && r.json.data.subtotal === 19990 && r.json.data.totalAmount === 23588, JSON.stringify(r.json).slice(0, 260));

  r = await call('POST', '/billing/checkout-order', { token: OBT, body: { planSlug: 'growth', billingCycle: 'annual', action: 'change_plan' } });
  const proratedOrder = r.json.data;
  const proratedInv = await Invoice.findOne({ orderId: proratedOrder.orderId }).lean();
  check('checkout-order charges net prorated amount + saves credit fields on Invoice', r.status === 200 && proratedOrder.totalAmount === 14158 && proratedOrder.quote?.creditApplied === 7992 && cfCalls.createOrder[cfCalls.createOrder.length - 1].orderAmount === 14158 && proratedInv?.planPrice === 19990 && proratedInv?.creditApplied === 7992 && proratedInv?.subtotal === 11998 && proratedInv?.gstAmount === 2160 && proratedInv?.totalAmount === 14158 && /Starter/.test(proratedInv?.creditNote || ''), JSON.stringify({ resp: proratedOrder, inv: proratedInv }).slice(0, 440));

  paidOrders.set(proratedOrder.orderId, { orderStatus: 'PAID', orderAmount: 14158, cfPaymentId: 'CF_PAY_PRORATE_1', paymentStatus: 'SUCCESS', paymentMessage: 'Payment successful' });
  r = await call('POST', '/billing/verify-order', { token: OBT, body: { orderId: proratedOrder.orderId } });
  const proratedPaid = r.json.data?.invoice;
  check('verify-order marks prorated invoice paid with invoiceNumber', r.status === 200 && proratedPaid?.status === 'paid' && /^INV-\d{4}-\d{6}$/.test(proratedPaid?.invoiceNumber || '') && proratedPaid?.creditApplied === 7992, JSON.stringify(r.json).slice(0, 340));
  const proratedPdfRes = await fetch(`${base}/billing/invoices/${proratedPaid._id}/pdf`, { headers: { Authorization: `Bearer ${OBT}` } });
  const proratedPdfBuf = Buffer.from(await proratedPdfRes.arrayBuffer());
  check('prorated invoice PDF downloads with credit breakdown', proratedPdfRes.status === 200 && (proratedPdfRes.headers.get('content-type') || '').includes('application/pdf') && proratedPdfBuf.slice(0, 5).toString() === '%PDF-' && proratedPdfBuf.length > 1000, JSON.stringify({ status: proratedPdfRes.status, len: proratedPdfBuf.length }).slice(0, 160));

  // Trial + expired subscriptions must not earn credit
  const trialEnd = new Date(nowB.getTime() + 20 * 24 * 3600 * 1000);
  await Subscription.findOneAndUpdate({ companyId: companyB._id }, {
    planId: growthPlan._id, startDate: nowB, endDate: trialEnd, billingCycle: 'monthly',
    paymentStatus: 'trial', subscriptionStatus: 'trial', amount: 0,
  }, { new: true });
  r = await call('GET', '/billing/quote?planSlug=business&billingCycle=annual&action=change_plan', { token: OBT });
  check('active trial subscription gets zero proration credit', r.status === 200 && r.json.data.creditApplied === 0 && r.json.data.subtotal === 39990, JSON.stringify(r.json).slice(0, 240));

  await Subscription.findOneAndUpdate({ companyId: companyB._id }, {
    planId: growthPlan._id,
    startDate: new Date(nowB.getTime() - 40 * 24 * 3600 * 1000),
    endDate: new Date(nowB.getTime() - 10 * 24 * 3600 * 1000),
    billingCycle: 'monthly', paymentStatus: 'paid', subscriptionStatus: 'active', amount: 1999,
  }, { new: true });
  r = await call('GET', '/billing/quote?planSlug=business&billingCycle=annual&action=change_plan', { token: OBT });
  check('expired paid subscription gets zero proration credit', r.status === 200 && r.json.data.creditApplied === 0, JSON.stringify(r.json).slice(0, 220));

  // Zero-payable switch: Business annual unused credit fully covers Starter monthly
  const bizStart = new Date(Date.UTC(nowB.getUTCFullYear(), nowB.getUTCMonth() - 1, Math.min(nowB.getUTCDate(), 28), 0, 0, 0));
  const bizEnd = new Date(Date.UTC(bizStart.getUTCFullYear(), bizStart.getUTCMonth() + 12, bizStart.getUTCDate(), 23, 59, 59));
  await Subscription.findOneAndUpdate({ companyId: companyB._id }, {
    planId: businessPlan._id, startDate: bizStart, endDate: bizEnd, billingCycle: 'annual',
    paymentStatus: 'paid', subscriptionStatus: 'active', amount: 39990,
    locationLimitSnapshot: businessPlan.locationLimit, gateLimitSnapshot: businessPlan.gateLimit,
    userLimitSnapshot: businessPlan.staffLimit, guardLimitSnapshot: businessPlan.guardLimit,
  }, { new: true });
  r = await call('GET', '/billing/quote?planSlug=starter&billingCycle=monthly&action=change_plan', { token: OBT });
  check('downgrade quote reports active usage blockers', r.status === 200 && Array.isArray(r.json.data.downgradeBlockers) && r.json.data.downgradeBlockers.some((b) => /gate/i.test(b)) && r.json.data.downgradeBlockers.some((b) => /Starter/.test(b)), JSON.stringify(r.json.data?.downgradeBlockers || r.json).slice(0, 260));

  r = await call('POST', '/billing/checkout-order', { token: OBT, body: { planSlug: 'starter', billingCycle: 'monthly', action: 'change_plan' } });
  check('downgrade checkout-order blocked (409 DOWNGRADE_LIMIT_EXCEEDED)', r.status === 409 && r.json.code === 'DOWNGRADE_LIMIT_EXCEEDED' && /gate/i.test(r.json.message || ''), JSON.stringify(r.json).slice(0, 260));

  r = await call('POST', '/companies/subscription/change-plan', { token: OBT, body: { planSlug: 'starter', billingCycle: 'monthly' } });
  check('downgrade legacy change-plan blocked (409 DOWNGRADE_LIMIT_EXCEEDED)', r.status === 409 && r.json.code === 'DOWNGRADE_LIMIT_EXCEEDED', JSON.stringify(r.json).slice(0, 260));

  r = await call('PATCH', `/gates/${gB3._id}/status`, { token: OBT, body: { status: 'inactive' } });
  check('deactivate extra gate so downgrade is allowed', r.status === 200, JSON.stringify(r.json).slice(0, 180));

  r = await call('GET', '/billing/quote?planSlug=starter&billingCycle=monthly&action=change_plan', { token: OBT });
  check('quote fully covered by credit yields zero payable', r.status === 200 && r.json.data.planPrice === 999 && r.json.data.creditApplied === 999 && r.json.data.subtotal === 0 && r.json.data.gstAmount === 0 && r.json.data.totalAmount === 0 && (r.json.data.downgradeBlockers || []).length === 0, JSON.stringify(r.json).slice(0, 320));

  const cfCreateBeforeZero = cfCalls.createOrder.length;
  r = await call('POST', '/billing/checkout-order', { token: OBT, body: { planSlug: 'starter', billingCycle: 'monthly', action: 'change_plan' } });
  const zeroRes = r.json.data;
  const zeroInv = zeroRes?.invoice;
  const subZero = await Subscription.findOne({ companyId: companyB._id }).lean();
  check('zero-payable switch activates immediately without Cashfree and creates 0-total paid invoice', r.status === 200 && zeroRes?.zeroPayable === true && cfCalls.createOrder.length === cfCreateBeforeZero && zeroInv?.status === 'paid' && zeroInv?.paymentGateway === 'credit' && zeroInv?.totalAmount === 0 && zeroInv?.amount === 0 && zeroInv?.planPrice === 999 && zeroInv?.creditApplied === 999 && /^INV-\d{4}-\d{6}$/.test(zeroInv?.invoiceNumber || '') && String(subZero.planId) === String(starterPlan._id) && subZero.billingCycle === 'monthly' && subZero.paymentStatus === 'paid' && subZero.subscriptionStatus === 'active', JSON.stringify({ zeroRes, sub: { planId: subZero?.planId, billingCycle: subZero?.billingCycle } }).slice(0, 520));

  // 16. cancelled invitation pass invalidated
  r = await call('POST', '/visitors/invitations', { token: HT, body: { visitorName: 'Cancel Me', visitorPhone: '+91 90000 44444', visitorEmail: 'cancel@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'will cancel', visitDate: todayStr, approveImmediately: true } });
  const invC = r.json.data.invitation; const otpC = r.json.data.gatePass.otp;
  await call('PATCH', `/visitors/${invC._id}/cancel`, { token: HT, body: {} });
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otpC, gateId: visitorGate._id } });
  check('cancelled invitation pass rejected', r.status === 400 && /cancelled/i.test(r.json.message), JSON.stringify(r.json).slice(0, 180));

  // 17. Wrong OTP brute-force lockout (5 consecutive wrong attempts -> 429 OTP_LOCKED)
  let lockRes = null;
  for (let i = 0; i < 5; i++) {
    lockRes = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: '000000', gateId: visitorGate._id } });
  }
  check('5 wrong OTP attempts trigger guard lockout (429)', lockRes.status === 429 && lockRes.json.code === 'OTP_LOCKED', JSON.stringify(lockRes.json).slice(0, 180));

  // 18. Socket.IO real-time updates + auth + tenant isolation
  const { io: ioClient } = require('socket.io-client');
  const connectSock = (token) => new Promise((resolve, reject) => {
    const s = ioClient(socketOrigin, {
      ...(token ? { auth: { token } } : {}),
      transports: ['websocket'],
      reconnection: false,
      timeout: 3000,
    });
    s.once('connect', () => resolve(s));
    s.once('connect_error', (err) => { s.close(); reject(err); });
  });
  const waitEvent = (sock, event, timeoutMs = 3000) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    sock.once(event, (payload) => { clearTimeout(t); resolve(payload); });
  });

  let unauthRejected = false;
  try { await connectSock(null); } catch { unauthRejected = true; }
  check('Socket.IO rejects unauthenticated connection', unauthRejected);

  const [sockHost, sockGuard, sockTenantA] = await Promise.all([
    connectSock(ET),
    connectSock(GT),
    connectSock(OAT),
  ]);
  check('Socket.IO authenticated connections succeed (host, guard, tenantA)', sockHost.connected && sockGuard.connected && sockTenantA.connected);

  let tenantALeaked = false;
  ['approval:new', 'approval:decided', 'visitor:updated', 'gate:checked_in', 'gate:expected_updated'].forEach((ev) => {
    sockTenantA.on(ev, () => { tenantALeaked = true; });
  });

  const walkInWait = waitEvent(sockHost, 'approval:new');
  const rtWalkIn = await call('POST', '/gate/walk-in', {
    token: GT,
    body: { visitorName: 'Realtime Guest', visitorPhone: '+91 90000 55555', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'Socket test' },
  });
  const walkInEvent = await walkInWait;
  check('Socket.IO host receives real-time approval:new on walk-in', rtWalkIn.status === 201 && walkInEvent?.action === 'walk_in_requested', JSON.stringify(walkInEvent));

  const approveWait = waitEvent(sockGuard, 'gate:expected_updated');
  const rtApprove = await call('POST', `/approvals/${rtWalkIn.json.data.invitation._id}/approve`, { token: ET, body: {} });
  const approveEvent = await approveWait;
  check('Socket.IO guard receives real-time gate:expected_updated on approval', rtApprove.status === 200 && approveEvent?.action === 'approved', JSON.stringify(approveEvent));

  const checkInHostWait = waitEvent(sockHost, 'gate:checked_in');
  const checkInGuardWait = waitEvent(sockGuard, 'gate:checked_in');
  const rtCheckIn = await call('POST', '/gate/check-in', {
    token: GT,
    body: { invitationId: rtWalkIn.json.data.invitation._id, gateId: visitorGate._id, via: 'otp' },
  });
  const [hostInEv, guardInEv] = await Promise.all([checkInHostWait, checkInGuardWait]);
  check('Socket.IO host & guard receive gate:checked_in', rtCheckIn.status === 200 && hostInEv?.status === 'checked_in' && guardInEv?.status === 'checked_in');

  // 19. Dashboard insideVisitors, pendingApprovalList & expectedTodayList + host/admin exit from main screen
  const pendingCheckInv = await call('POST', '/gate/walk-in', {
    token: GT,
    body: { visitorName: 'Dash Pending Guest', visitorPhone: '+91 90000 55551', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'Dash approval test' },
  });
  const empDash = await call('GET', '/companies/dashboard', { token: ET });
  const insideItem = empDash.json.data?.insideVisitors?.find((x) => x.invitation?._id === rtWalkIn.json.data.invitation._id);
  const pendingItem = empDash.json.data?.pendingApprovalList?.find((x) => x._id === pendingCheckInv.json.data?.invitation?._id);
  const hasExpectedList = Array.isArray(empDash.json.data?.expectedTodayList) && typeof empDash.json.data?.expectedTodayCount === 'number';
  check('company dashboard lists insideVisitors (with canExit), pendingApprovalList & expectedTodayList', empDash.status === 200 && !!insideItem && insideItem.canExit === true && !!pendingItem && pendingItem.canAction === true && hasExpectedList, JSON.stringify({ inside: !!insideItem, pending: !!pendingItem, hasExpectedList }));

  // Approve pending guest and confirm it moves to expectedTodayList
  await call('POST', `/approvals/${pendingCheckInv.json.data.invitation._id}/approve`, { token: ET, body: {} });
  const empDashAfterApprove = await call('GET', '/companies/dashboard', { token: ET });
  const expectedItem = empDashAfterApprove.json.data?.expectedTodayList?.find((x) => x._id === pendingCheckInv.json.data.invitation._id);
  check('approved guest appears in dashboard expectedTodayList', !!expectedItem);

  // HR (not the meeting host and not company_admin) cannot exit someone else's meeting
  const hrExitOther = await call('POST', `/visitors/${rtWalkIn.json.data.invitation._id}/check-out`, { token: HT, body: {} });
  check('non-host HR blocked from exiting another host meeting (403)', hrExitOther.status === 403 && hrExitOther.json.code === 'FORBIDDEN');

  // Host exits their own visitor -> guard receives gate:checked_out
  const staffOutGuardWait = waitEvent(sockGuard, 'gate:checked_out');
  const hostExitRes = await call('POST', `/visitors/${rtWalkIn.json.data.invitation._id}/check-out`, { token: ET, body: {} });
  const guardOutEv = await staffOutGuardWait;
  check('host can exit visitor from dashboard & guard gets Socket.IO gate:checked_out', hostExitRes.status === 200 && hostExitRes.json.data?.invitation?.approvalStatus === 'checked_out' && guardOutEv?.status === 'checked_out');

  // Admin can exit any employee's inside visitor
  const admInv = await call('POST', '/visitors/invitations', {
    token: ET,
    body: { visitorName: 'Admin Exit Guest', visitorPhone: '+91 90000 66666', gateId: visitorGate._id, visitDate: todayStr, purpose: 'Admin exit test' },
  });
  await call('POST', '/gate/check-in', { token: GT, body: { invitationId: admInv.json.data.invitation._id, gateId: visitorGate._id, via: 'otp' } });
  const admExitRes = await call('POST', `/visitors/${admInv.json.data.invitation._id}/check-out`, { token: AT, body: {} });
  check('company admin can exit any inside visitor from dashboard', admExitRes.status === 200 && admExitRes.json.data?.invitation?.approvalStatus === 'checked_out');

  // 20. Past-date expiration, reschedule, host reassignment, overstay + clear-stale
  const supL = await login('supervisor@abctech.in', 'Demo@123');
  const SVT = supL.token;
  const { VisitorInvitation, GatePass, VisitorLog } = require('../src/models/Visitor');
  const pastDate = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString().slice(0, 10);

  // Past dates are now rejected by the API; backdate directly in DB to test expiry-on-list.
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Past Visitor List', visitorPhone: '+91 90000 77701', visitorEmail: 'past1@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: pastDate, approveImmediately: true },
  });
  check('past visit date rejected by API with clear message (not generic)', r.status === 400 && /Visit date cannot be in the past/.test(r.json.message || '') && r.json.message !== 'Validation failed', JSON.stringify(r.json).slice(0, 240));
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Past Visitor List', visitorPhone: '+91 90000 77701', visitorEmail: 'past1@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, approveImmediately: true },
  });
  const pastInv1Id = r.json.data?.invitation?._id;
  await VisitorInvitation.updateOne({ _id: pastInv1Id }, { $set: { visitDate: new Date(pastDate) } });
  check('past-dated approved invitation (backdated fixture) created with active pass', r.status === 201 && r.json.data?.invitation?.approvalStatus === 'approved' && /^\d{6}$/.test(r.json.data?.gatePass?.otp || ''), JSON.stringify(r.json).slice(0, 240));
  r = await call('GET', '/visitors?limit=100&search=Past%20Visitor%20List', { token: AT });
  const pastItem1 = r.json.data?.find((x) => x._id === pastInv1Id);
  const pastPass1 = await GatePass.findOne({ visitorInvitationId: pastInv1Id }).lean();
  check('listVisitors expires past-dated invitation and its gate pass', r.status === 200 && pastItem1?.approvalStatus === 'expired' && pastPass1?.status === 'expired', JSON.stringify({ status: r.status, inv: pastItem1?.approvalStatus, pass: pastPass1?.status }).slice(0, 220));

  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Past Visitor Dash', visitorPhone: '+91 90000 77702', visitorEmail: 'past2@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, approveImmediately: true },
  });
  const pastInv2Id = r.json.data?.invitation?._id;
  await VisitorInvitation.updateOne({ _id: pastInv2Id }, { $set: { visitDate: new Date(pastDate) } });
  const pastDashRes = await call('GET', '/companies/dashboard', { token: AT });
  const pastInv2Db = await VisitorInvitation.findById(pastInv2Id).lean();
  const pastPass2 = await GatePass.findOne({ visitorInvitationId: pastInv2Id }).lean();
  const pastInv2Again = await call('GET', '/visitors?limit=100&search=Past%20Visitor%20Dash', { token: AT });
  check('company dashboard expires past-dated visit (idempotent) and scopes expected list to today', pastDashRes.status === 200 && pastInv2Db?.approvalStatus === 'expired' && pastPass2?.status === 'expired' && pastInv2Again.status === 200 && pastInv2Again.json.data?.[0]?.approvalStatus === 'expired' && !(pastDashRes.json.data?.expectedTodayList || []).some((x) => x._id === pastInv2Id || x._id === pastInv1Id), JSON.stringify({ dash: pastDashRes.status, inv: pastInv2Db?.approvalStatus, pass: pastPass2?.status }).slice(0, 260));

  // Reschedule approved visit: new pass works, old OTP invalidated
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Reschedule Guest', visitorPhone: '+91 90000 77703', visitorEmail: 'resched@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, expectedArrival: '10:00', expectedDeparture: '11:00', approveImmediately: true },
  });
  const reschedInv = r.json.data?.invitation;
  const oldReschedOtp = r.json.data?.gatePass?.otp;
  r = await call('PATCH', `/visitors/${reschedInv._id}/reschedule`, { token: HT, body: { visitDate: todayStr, expectedArrival: '11:30', expectedDeparture: '12:30', gateId: mainGate._id } });
  const newReschedOtp = r.json.data?.gatePass?.otp;
  check('reschedule approved visit updates gate/time and reissues pass', r.status === 200 && String(r.json.data?.invitation?.gateId) === String(mainGate._id) && r.json.data?.invitation?.expectedArrival === '11:30' && r.json.data?.invitation?.expectedDeparture === '12:30' && /^\d{6}$/.test(newReschedOtp || '') && newReschedOtp !== oldReschedOtp, JSON.stringify(r.json).slice(0, 320));
  r = await call('POST', '/gate/verify-otp', { token: SVT, body: { otp: oldReschedOtp, gateId: visitorGate._id } });
  check('reschedule invalidates old OTP', r.status === 400, JSON.stringify(r.json).slice(0, 180));
  r = await call('POST', '/gate/verify-otp', { token: SVT, body: { otp: newReschedOtp, gateId: mainGate._id } });
  check('reschedule new OTP verifies at new gate', r.status === 200 && r.json.data?.verified === true, JSON.stringify(r.json).slice(0, 200));

  // Host reassignment before approval (walk-in hosted by HR, approved as HR reassigning to rohan)
  const hrUser = users.find((u) => u.email === 'hr@abctech.in');
  r = await call('POST', '/gate/walk-in', {
    token: GT,
    body: { visitorName: 'Reassign Host Guest', visitorPhone: '+91 90000 77704', hostUserId: hrUser._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'Host reassign test' },
  });
  const reassignInvId = r.json.data?.invitation?._id;
  r = await call('POST', `/approvals/${reassignInvId}/approve`, { token: HT, body: { hostUserId: rohan._id } });
  check('host can be reassigned on approval (updates host + department)', r.status === 200 && String(r.json.data?.invitation?.hostUserId) === String(rohan._id) && r.json.data?.invitation?.department === (rohan.department || ''), JSON.stringify(r.json).slice(0, 280));

  // Overstay flag + clear-stale
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Stale Inside Guest', visitorPhone: '+91 90000 77705', visitorEmail: 'stale@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, approveImmediately: true },
  });
  const staleInvId = r.json.data?.invitation?._id;
  const staleCheckIn = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: staleInvId, gateId: visitorGate._id, via: 'otp' } });
  await VisitorLog.updateOne({ visitorInvitationId: staleInvId }, { $set: { checkInTime: new Date(Date.now() - 26 * 3600 * 1000) } });
  r = await call('GET', '/gate/current-visitors', { token: GT });
  const staleRec = r.json.data?.find((x) => x.visitorInvitationId === staleInvId);
  check('current inside list marks previous-day visitor as overstay', staleCheckIn.status === 200 && r.status === 200 && !!staleRec && staleRec.isOverstay === true, JSON.stringify(staleRec && { overstay: staleRec.isOverstay, checkInTime: staleRec.checkInTime }).slice(0, 200));
  r = await call('GET', '/companies/dashboard', { token: AT });
  const staleDashRec = r.json.data?.insideVisitors?.find((x) => String(x.visitorInvitationId?._id || x.visitorInvitationId) === String(staleInvId));
  check('company dashboard marks overstay + counts previous-day inside visitors', r.status === 200 && r.json.data?.previousDayInside >= 1 && staleDashRec?.isOverstay === true, JSON.stringify({ prev: r.json.data?.previousDayInside, overstay: staleDashRec?.isOverstay }).slice(0, 180));
  r = await call('POST', '/gate/clear-stale', { token: GT, body: {} });
  check('guard cannot clear stale visits (403)', r.status === 403);
  const staleOutWait = waitEvent(sockGuard, 'gate:checked_out');
  r = await call('POST', '/gate/clear-stale', { token: AT, body: {} });
  const staleOutEvent = await staleOutWait;
  const staleInvDb = await VisitorInvitation.findById(staleInvId).lean();
  const staleLogDb = await VisitorLog.findOne({ visitorInvitationId: staleInvId }).lean();
  check('clear-stale checks out previous-day visitors, audits & emits gate:checked_out', r.status === 200 && r.json.data?.cleared >= 1 && staleInvDb?.approvalStatus === 'checked_out' && staleLogDb?.status === 'checked_out' && !!staleLogDb?.checkOutTime && staleOutEvent?.status === 'checked_out', JSON.stringify({ status: r.status, cleared: r.json.data?.cleared, inv: staleInvDb?.approvalStatus, log: staleLogDb?.status, ev: staleOutEvent?.action }).slice(0, 260));

  await new Promise((r) => setTimeout(r, 150));
  check('Socket.IO tenant isolation: Company A received zero ABC events', !tenantALeaked);

  sockHost.disconnect();
  sockGuard.disconnect();
  sockTenantA.disconnect();

  // 21. Feature 1: multi-day passes (permissions, validity, multi-day check-in/out lifecycle)
  const endDate = new Date(Date.now() + 4 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  const endDateEnd = new Date(endDate); endDateEnd.setHours(23, 59, 59, 999);
  r = await call('POST', '/visitors/invitations', {
    token: ET,
    body: { visitorName: 'Employee MultiDay Blocked', visitorPhone: '+91 90000 88801', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, visitEndDate: endDate, purpose: 'Multi-day block test' },
  });
  check('employee cannot create multi-day pass (403 FORBIDDEN)', r.status === 403 && r.json.code === 'FORBIDDEN', JSON.stringify(r.json).slice(0, 180));

  r = await call('POST', '/visitors/invitations', {
    token: AT,
    body: { visitorName: 'MultiDay Guest', visitorPhone: '+91 90000 88802', visitorEmail: 'multiday@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, visitEndDate: endDate, expectedArrival: '10:00', expectedDeparture: '17:00', approveImmediately: true, purpose: 'Multi-day test' },
  });
  const mdInvId = r.json.data?.invitation?._id;
  const mdOtp = r.json.data?.gatePass?.otp;
  const mdQr = r.json.data?.gatePass?.qrToken;
  const mdPass = await GatePass.findOne({ visitorInvitationId: mdInvId }).lean();
  const mdValidCoversEnd = mdPass?.validUntil && new Date(mdPass.validUntil).getTime() >= endDateEnd.getTime() - 1000;
  const mdOtpCoversEnd = mdPass?.otpExpiresAt && new Date(mdPass.otpExpiresAt).getTime() >= endDateEnd.getTime() - 1000;
  check('admin creates 5-day pass with validUntil & otpExpiresAt covering end date', r.status === 201 && r.json.data?.invitation?.isMultiDay === true && r.json.data?.invitation?.approvalStatus === 'approved' && mdValidCoversEnd && mdOtpCoversEnd, JSON.stringify({ status: r.status, inv: r.json.data?.invitation, pass: mdPass && { status: mdPass.status, validUntil: mdPass.validUntil, otpExpiresAt: mdPass.otpExpiresAt } }).slice(0, 400));

  let vr = await call('POST', '/gate/verify-otp', { token: SVT, body: { otp: mdOtp, gateId: visitorGate._id } });
  const otpEndStr = vr.json.data?.visitEndDate ? new Date(vr.json.data.visitEndDate).toISOString().slice(0, 10) : '';
  check('multi-day OTP verifies and returns isMultiDay + visitEndDate', vr.status === 200 && vr.json.data?.verified === true && vr.json.data?.isMultiDay === true && otpEndStr === endDate, JSON.stringify({ status: vr.status, isMultiDay: vr.json.data?.isMultiDay, visitEndDate: vr.json.data?.visitEndDate }).slice(0, 220));
  vr = await call('POST', '/gate/verify-qr', { token: SVT, body: { qrToken: mdQr, gateId: visitorGate._id } });
  const qrEndStr = vr.json.data?.visitEndDate ? new Date(vr.json.data.visitEndDate).toISOString().slice(0, 10) : '';
  check('multi-day QR verify returns isMultiDay + visitEndDate', vr.status === 200 && vr.json.data?.verified === true && vr.json.data?.isMultiDay === true && qrEndStr === endDate, JSON.stringify({ status: vr.status, isMultiDay: vr.json.data?.isMultiDay, visitEndDate: vr.json.data?.visitEndDate }).slice(0, 220));
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: mdInvId, gateId: visitorGate._id, via: 'otp' } });
  const mdPassAfterIn = await GatePass.findOne({ visitorInvitationId: mdInvId }).lean();
  check('multi-day day 1 check-in keeps pass active', r.status === 200 && r.json.data?.invitation?.approvalStatus === 'checked_in' && mdPassAfterIn?.status === 'active', JSON.stringify({ status: r.status, pass: mdPassAfterIn?.status }).slice(0, 200));
  r = await call('POST', '/gate/check-out', { token: GT, body: { invitationId: mdInvId, gateId: visitorGate._id } });
  const mdPassAfterOut = await GatePass.findOne({ visitorInvitationId: mdInvId }).lean();
  const mdLogsAfterDay1 = await VisitorLog.find({ visitorInvitationId: mdInvId }).sort({ checkInTime: -1 }).lean();
  check('multi-day day 1 checkout resets invitation to approved, logs checked_out, keeps pass active', r.status === 200 && r.json.data?.invitation?.approvalStatus === 'approved' && mdPassAfterOut?.status === 'active' && mdLogsAfterDay1.length === 1 && mdLogsAfterDay1[0].status === 'checked_out', JSON.stringify({ status: r.status, inv: r.json.data?.invitation?.approvalStatus, pass: mdPassAfterOut?.status, logs: mdLogsAfterDay1.map((x) => x.status) }).slice(0, 260));
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: mdInvId, gateId: visitorGate._id, via: 'otp' } });
  const mdLogsDay2 = await VisitorLog.find({ visitorInvitationId: mdInvId }).lean();
  check('multi-day day 2 check-in creates second log without duplicate-key error', r.status === 200 && r.json.data?.invitation?.approvalStatus === 'checked_in' && mdLogsDay2.length === 2 && mdLogsDay2.filter((x) => x.status === 'inside').length === 1, JSON.stringify({ status: r.status, logs: mdLogsDay2.length, msg: r.json.message }).slice(0, 260));

  // Previous-day rejected walk-ins must not keep appearing in guard expected/dashboard lists
  const oldRejWalk = await call('POST', '/gate/walk-in', {
    token: GT,
    body: { visitorName: 'Old Rejected Walk Guest', visitorPhone: '+91 90000 88831', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'Old rejection test' },
  });
  const oldRejId = oldRejWalk.json.data?.invitation?._id;
  await call('POST', `/approvals/${oldRejId}/reject`, { token: ET, body: { reason: 'Past day rejection' } });
  await VisitorInvitation.updateOne({ _id: oldRejId }, { $set: { visitDate: new Date(Date.now() - 24 * 3600 * 1000), visitEndDate: null } });
  const expOld = await call('GET', `/gate/expected?gateId=${visitorGate._id}`, { token: GT });
  const dashOld = await call('GET', `/gate/dashboard?gateId=${visitorGate._id}`, { token: GT });
  const oldInExpected = (expOld.json.data || []).some((x) => String(x._id) === String(oldRejId));
  const oldInDashExpected = (dashOld.json.data?.expectedToday || []).some((x) => String(x._id) === String(oldRejId));
  check('previous-day rejected walk-in hidden from guard expected & dashboard lists', expOld.status === 200 && dashOld.status === 200 && !oldInExpected && !oldInDashExpected, JSON.stringify({ inExpected: oldInExpected, inDashboard: oldInDashExpected }).slice(0, 200));

  // 22. Feature 1: bulk CSV import permissions + mixed rows
  const bulkRows = [
    { visitorName: 'Bulk Guest One', visitorPhone: '+91 90000 88811', visitorEmail: 'bulk1@example.com', visitDate: todayStr, hostEmail: 'rohan@abctech.in', gateId: visitorGate._id, purpose: 'Bulk test 1' },
    { visitorName: 'Bulk Guest Two', visitorPhone: '+91 90000 88812', visitorEmail: 'bulk2@example.com', visitDate: todayStr, visitEndDate: endDate, hostUserId: rohan._id, gateId: visitorGate._id, purpose: 'Bulk multi-day' },
    { visitorName: 'Bulk Bad Host', visitorPhone: '+91 90000 88813', visitDate: todayStr, hostEmail: 'nobody@abctech.in', gateId: visitorGate._id },
  ];
  r = await call('POST', '/visitors/bulk-import', { token: ET, body: { rows: bulkRows.slice(0, 1), gateId: visitorGate._id, approveImmediately: false } });
  check('employee blocked from bulk CSV import (403)', r.status === 403, JSON.stringify(r.json).slice(0, 180));
  r = await call('POST', '/visitors/bulk-import', { token: HT, body: { rows: bulkRows, gateId: visitorGate._id, locationId: surat._id, approveImmediately: false } });
  check('HR bulk import mixed rows returns exact counts and row errors', r.status === 201 && r.json.data?.createdCount === 2 && r.json.data?.failedCount === 1 && r.json.data?.created?.length === 2 && r.json.data?.errors?.length === 1 && r.json.data.errors[0].row === 4 && /host not found/i.test(r.json.data.errors[0].message), JSON.stringify(r.json).slice(0, 420));

  // 23. Feature 2: scan-to-exit by referenceId and qrToken, reject non-inside
  r = await call('POST', '/visitors/invitations', {
    token: AT,
    body: { visitorName: 'Scan Out Ref Guest', visitorPhone: '+91 90000 88821', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, approveImmediately: true, purpose: 'Scan out ref' },
  });
  const scanInv1 = r.json.data?.invitation;
  await call('POST', '/gate/check-in', { token: GT, body: { invitationId: scanInv1._id, gateId: visitorGate._id, via: 'otp' } });
  r = await call('POST', '/gate/scan-checkout', { token: GT, body: { code: String(scanInv1.referenceId).toLowerCase(), gateId: visitorGate._id } });
  const { AuditLog } = require('../src/models/AuditNotification');
  const scanAudit = await AuditLog.findOne({ action: 'gate.check_out', 'metadata.via': 'scan_checkout', 'metadata.referenceId': scanInv1.referenceId }).lean();
  check('scan-checkout by referenceId checks out inside visitor and audits via scan_checkout', r.status === 200 && r.json.data?.invitation?.approvalStatus === 'checked_out' && r.json.data?.log?.status === 'checked_out' && !!scanAudit, JSON.stringify({ status: r.status, inv: r.json.data?.invitation?.approvalStatus, audit: scanAudit?.metadata }).slice(0, 280));
  r = await call('POST', '/gate/scan-checkout', { token: GT, body: { code: scanInv1.referenceId, gateId: visitorGate._id } });
  check('scan-checkout rejects non-inside visitor (400)', r.status === 400, JSON.stringify(r.json).slice(0, 180));

  r = await call('POST', '/visitors/invitations', {
    token: AT,
    body: { visitorName: 'Scan Out QR Guest', visitorPhone: '+91 90000 88822', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, approveImmediately: true, purpose: 'Scan out qr' },
  });
  const scanInv2 = r.json.data?.invitation;
  const scanQr2 = r.json.data?.gatePass?.qrToken;
  await call('POST', '/gate/check-in', { token: GT, body: { invitationId: scanInv2._id, gateId: visitorGate._id, via: 'otp' } });
  r = await call('POST', '/gate/scan-checkout', { token: GT, body: { code: scanQr2, gateId: visitorGate._id } });
  check('scan-checkout by qrToken checks out inside visitor', r.status === 200 && r.json.data?.invitation?.approvalStatus === 'checked_out' && r.json.data?.log?.status === 'checked_out', JSON.stringify(r.json).slice(0, 240));

  // 24. Feature 3: notification delivery log scoping + retry of failed email
  const { Notification } = require('../src/models/AuditNotification');
  const abcCompanyId = adminL.user.companyId;
  const bCompanyId = ownerBL.user.companyId;
  const mailA = await Notification.create({ companyId: abcCompanyId, recipient: 'failed-a@example.com', channel: 'email', notificationType: 'visitor_pass', subject: 'Retry Me A', body: 'Body A', html: '<p>Body A</p>', deliveryStatus: 'failed', retryCount: 2, error: 'Test failure' });
  const mailB = await Notification.create({ companyId: bCompanyId, recipient: 'failed-b@example.com', channel: 'email', notificationType: 'visitor_pass', subject: 'Retry Me B', body: 'Body B', html: '<p>Body B</p>', deliveryStatus: 'failed', retryCount: 1, error: 'Test failure' });
  r = await call('GET', '/companies/notifications?limit=100&deliveryStatus=failed', { token: AT });
  const listA = (r.json.data || []).map((n) => String(n._id));
  check('company notification list is company-scoped and excludes raw html', r.status === 200 && listA.includes(String(mailA._id)) && !listA.includes(String(mailB._id)) && (r.json.data || []).every((n) => n.html === undefined), JSON.stringify({ status: r.status, count: listA.length }).slice(0, 200));
  r = await call('POST', `/companies/notifications/${mailB._id}/retry`, { token: AT, body: {} });
  check('cross-company notification retry blocked (404)', r.status === 404, JSON.stringify(r.json).slice(0, 180));
  r = await call('POST', `/companies/notifications/${mailA._id}/retry`, { token: AT, body: {} });
  const mailAAfter = await Notification.findById(mailA._id).lean();
  check('failed notification retry succeeds and records lastRetryAt', r.status === 200 && mailAAfter?.deliveryStatus === 'logged' && !!mailAAfter?.lastRetryAt, JSON.stringify({ status: r.status, deliveryStatus: mailAAfter?.deliveryStatus, lastRetryAt: mailAAfter?.lastRetryAt }).slice(0, 220));

  // 25. Styled Excel (.xlsx) visitor report export + supervisor column masking
  const ExcelJS = require('exceljs');
  const xlsxRes = await fetch(`${base}/reports/visitors?export=xlsx`, { headers: { Authorization: `Bearer ${AT}` } });
  const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
  const wbAdmin = new ExcelJS.Workbook();
  await wbAdmin.xlsx.load(xlsxBuf);
  const logHeadersAdmin = wbAdmin.getWorksheet('Visitor Log')?.getRow(4).values || [];
  check('admin Excel (.xlsx) report exports valid styled workbook with Summary & Visitor Log sheets', xlsxRes.status === 200 && (xlsxRes.headers.get('content-type') || '').includes('spreadsheetml.sheet') && (xlsxRes.headers.get('content-disposition') || '').includes('entrymate-visitors.xlsx') && xlsxBuf.slice(0, 2).toString() === 'PK' && !!wbAdmin.getWorksheet('Summary') && !!wbAdmin.getWorksheet('Visitor Log') && logHeadersAdmin.includes('Reference ID') && logHeadersAdmin.includes('Purpose'), JSON.stringify({ status: xlsxRes.status, sheets: wbAdmin.worksheets.map((s) => s.name), headers: logHeadersAdmin }).slice(0, 320));

  const supXlsxRes = await fetch(`${base}/reports/visitors?export=xlsx`, { headers: { Authorization: `Bearer ${SVT}` } });
  const supXlsxBuf = Buffer.from(await supXlsxRes.arrayBuffer());
  const wbSup = new ExcelJS.Workbook();
  await wbSup.xlsx.load(supXlsxBuf);
  const supHeaders = wbSup.getWorksheet('Visitor Log')?.getRow(4).values || [];
  const supSummaryText = JSON.stringify(wbSup.getWorksheet('Summary')?.getSheetValues() || []);
  check('supervisor Excel (.xlsx) report omits confidential Email/Organization/Purpose columns', supXlsxRes.status === 200 && !supHeaders.includes('Email') && !supHeaders.includes('Organization') && !supHeaders.includes('Purpose') && !supSummaryText.includes('Breakdown by Department'), JSON.stringify({ status: supXlsxRes.status, headers: supHeaders }).slice(0, 260));

  // 26. Strict Indian phone validation + clear field errors (never bare "Validation failed")
  const badPhone = (label, phone) => call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: label, visitorPhone: phone, hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, purpose: 'phone validation' },
  });
  r = await badPhone('Alpha Phone Guest', '98765ABCDE');
  check('alphabetic visitorPhone rejected with 10-digit message + field error', r.status === 400 && r.json.message !== 'Validation failed' && /10-digit/.test(r.json.message || '') && /mobile number/i.test(r.json.message || '') && Array.isArray(r.json.errors) && r.json.errors.some((e) => e.field === 'visitorPhone'), JSON.stringify(r.json).slice(0, 320));
  r = await badPhone('Nine Digit Guest', '987654321');
  check('9-digit visitorPhone rejected (400, clear message)', r.status === 400 && r.json.message !== 'Validation failed' && /10-digit/.test(r.json.message || ''), JSON.stringify(r.json).slice(0, 240));
  r = await badPhone('Eleven Digit Guest', '98765432109');
  check('11-digit visitorPhone rejected (400, clear message)', r.status === 400 && r.json.message !== 'Validation failed' && /10-digit/.test(r.json.message || ''), JSON.stringify(r.json).slice(0, 240));
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Plain Ten Digit Guest', visitorPhone: '9876543210', visitorEmail: 'plain10@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, purpose: 'plain 10-digit accepted', expectedArrival: '10:00', expectedDeparture: '09:00' },
  });
  check('departure <= arrival rejected with clear time-range message', r.status === 400 && /Expected departure time must be after expected arrival time/.test(r.json.message || ''), JSON.stringify(r.json).slice(0, 280));
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: { visitorName: 'Plain Ten Digit Guest', visitorPhone: '9876543210', visitorEmail: 'plain10@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, visitDate: todayStr, purpose: 'plain 10-digit accepted', expectedArrival: '10:00', expectedDeparture: '11:00' },
  });
  check('plain 10-digit phone accepted and normalized to +91XXXXXXXXXX', r.status === 201 && r.json.data?.visitor?.phone === '+919876543210', JSON.stringify(r.json.data?.visitor?.phone || r.json).slice(0, 240));
  r = await call('POST', '/gate/walk-in', {
    token: GT,
    body: { visitorName: 'Alpha Walk Guest', visitorPhone: 'abcdefghij', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'phone validation' },
  });
  check('walk-in alphabetic phone rejected with clear 10-digit message', r.status === 400 && /10-digit/.test(r.json.message || '') && r.json.message !== 'Validation failed', JSON.stringify(r.json).slice(0, 280));
  r = await call('POST', '/visitors/bulk-import', { token: HT, body: { rows: [{ visitorName: 'Bulk Alpha Phone', visitorPhone: 'ABC1234567', visitDate: todayStr, hostEmail: 'rohan@abctech.in', gateId: visitorGate._id }], gateId: visitorGate._id, locationId: surat._id, approveImmediately: false } });
  check('bulk import row with alphabetic phone fails with per-row 10-digit error', r.status === 201 && r.json.data?.createdCount === 0 && r.json.data?.failedCount === 1 && /10-digit/.test(r.json.data?.errors?.[0]?.message || ''), JSON.stringify(r.json).slice(0, 320));
  r = await call('PATCH', '/companies/me', { token: AT, body: { gstin: 'BAD123' } });
  check('invalid GSTIN rejected with clear GSTIN message (not generic)', r.status === 400 && /GSTIN/.test(r.json.message || '') && r.json.message !== 'Validation failed', JSON.stringify(r.json).slice(0, 280));
  r = await call('PATCH', '/companies/me', { token: AT, body: { postalCode: '12345' } });
  check('invalid PIN rejected with clear 6-digit PIN message', r.status === 400 && /6-digit PIN/.test(r.json.message || '') && r.json.message !== 'Validation failed', JSON.stringify(r.json).slice(0, 280));
  r = await call('PATCH', '/companies/me', { token: AT, body: { phone: '98abc43210' } });
  check('invalid company phone rejected with clear 10-digit message', r.status === 400 && /10-digit/.test(r.json.message || '') && r.json.message !== 'Validation failed', JSON.stringify(r.json).slice(0, 280));
  r = await call('PATCH', '/companies/me', { token: AT, body: { settings: { otpExpiryMinutes: 0 } } });
  check('out-of-range OTP validity rejected with clear range message', r.status === 400 && /OTP validity/.test(r.json.message || '') && r.json.message !== 'Validation failed', JSON.stringify(r.json).slice(0, 280));

  closeRealtime();
  console.log(`\n==== ${passed} passed, ${failed} failed ====`);
  server.close();
  await mongod.stop();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('E2E harness error:', e); process.exit(1); });
