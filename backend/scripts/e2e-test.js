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
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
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
  const guardL = await login('guard1@abctech.in', 'Demo@123');
  check('guard login', !!guardL.token && guardL.user.role === 'security_guard');
  const bad = await login('admin@abctech.in', 'wrong-password');
  check('wrong password rejected', bad.res.status === 401);

  const AT = adminL.token, HT = hrL.token, GT = guardL.token, ST = sup.token;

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

  // 5. HR creates + auto-approves invitation -> OTP/QR issued
  const todayStr = new Date().toISOString().slice(0, 10);
  r = await call('POST', '/visitors/invitations', {
    token: HT,
    body: {
      visitorName: 'Test Visitor One', visitorPhone: '+91 90000 11111', visitorEmail: 'test1@example.com',
      visitorOrganization: 'Acme', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id,
      purpose: 'E2E gate test', visitDate: todayStr, expectedArrival: '10:00 AM', approveImmediately: true,
    },
  });
  check('HR invitation auto-approved', r.status === 201 && r.json.data.invitation.approvalStatus === 'approved', JSON.stringify(r.json).slice(0, 300));
  const inv1 = r.json.data.invitation; const otp1 = r.json.data.gatePass?.otp; const qr1 = r.json.data.gatePass?.qrToken;
  check('OTP + QR issued on approval', /^\d{6}$/.test(otp1 || '') && (qr1 || '').length >= 32);

  // 6. WRONG gate rejected (visitorGate pass presented at Main Gate by guard1 who is assigned to both)
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otp1, gateId: mainGate._id } });
  check('wrong gate rejected', r.status === 400 && /gate/i.test(r.json.message), JSON.stringify(r.json).slice(0, 200));

  // 7. correct gate verifies
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otp1, gateId: visitorGate._id } });
  check('verify OTP at correct gate', r.status === 200 && r.json.data.verified === true && r.json.data.visitor.fullName === 'Test Visitor One', JSON.stringify(r.json).slice(0, 250));

  // 8. check-in, then duplicate entry prevented (both OTP reuse and direct re-check-in)
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id, via: 'otp' } });
  check('check-in succeeds', r.status === 200 && r.json.data.invitation.approvalStatus === 'checked_in', JSON.stringify(r.json).slice(0, 200));
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id, via: 'otp' } });
  check('duplicate check-in prevented', r.status === 400, JSON.stringify(r.json).slice(0, 160));
  r = await call('POST', '/gate/verify-qr', { token: GT, body: { qrToken: qr1, gateId: visitorGate._id } });
  check('reused QR rejected after entry', r.status === 400, JSON.stringify(r.json).slice(0, 160));

  // 9. currently inside -> check-out -> duplicate check-out prevented
  r = await call('GET', '/gate/current-visitors', { token: GT });
  check('current visitors includes checked-in', r.json.data.some((l) => l.visitorInvitationId === inv1._id));
  r = await call('POST', '/gate/check-out', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id } });
  check('check-out succeeds', r.status === 200 && r.json.data.invitation.approvalStatus === 'checked_out');
  r = await call('POST', '/gate/check-out', { token: GT, body: { invitationId: inv1._id, gateId: visitorGate._id } });
  check('duplicate check-out prevented', r.status === 400);

  // 10. registration link -> public submit -> pending -> approve -> QR verify + check-in
  r = await call('POST', '/registration-links', { token: HT, body: { locationId: surat._id, assignedApprover: hrL.user._id, expiresInDays: 2, maxSubmissions: 1 } });
  check('registration link created', r.status === 201 && !!r.json.data.token, JSON.stringify(r.json).slice(0, 200));
  const linkToken = r.json.data.token;
  r = await call('GET', `/public/registration/${linkToken}`);
  check('public link readable without auth', r.status === 200 && r.json.data.companyName === 'ABC Technologies');
  r = await call('POST', `/public/registration/${linkToken}/submit`, { body: { visitorName: 'Self Reg Visitor', visitorPhone: '+91 90000 22222', visitorEmail: 'self@example.com', purpose: 'Vendor meeting', visitDate: todayStr } });
  check('public self-registration submitted (pending)', r.status === 201 && r.json.data.status === 'pending_approval', JSON.stringify(r.json).slice(0, 220));
  const selfRef = r.json.data.referenceId;
  r = await call('POST', `/public/registration/${linkToken}/submit`, { body: { visitorName: 'Second', visitorPhone: '+91 90000 22223', visitDate: todayStr } });
  check('single-use link exhausted', r.status === 410, JSON.stringify(r.json).slice(0, 160));
  r = await call('GET', '/approvals/pending?limit=100', { token: HT });
  const selfInv = r.json.data.find((i) => i.referenceId === selfRef);
  check('self-registration appears in approvals', !!selfInv);
  r = await call('POST', `/approvals/${selfInv._id}/approve`, { token: HT, body: {} });
  check('approve self-registration issues pass', r.status === 200 && !!r.json.data.gatePass?.qrToken, JSON.stringify(r.json).slice(0, 200));
  const qr2 = r.json.data.gatePass.qrToken;
  const selfGateId = typeof selfInv.gateId === 'object' ? selfInv.gateId._id : selfInv.gateId;
  r = await call('POST', '/gate/verify-qr', { token: GT, body: { qrToken: qr2, gateId: selfGateId } });
  check('QR verify works for self-registered visitor', r.status === 200 && r.json.data.verified === true, JSON.stringify(r.json).slice(0, 200));

  // 11. walk-in flow
  const guardGates = (await call('GET', '/gates?limit=100', { token: GT })).json.data;
  const walkGate = guardGates.find((g) => g._id === mainGate._id);
  r = await call('POST', '/gate/walk-in', { token: GT, body: { visitorName: 'Walk In Person', visitorPhone: '+91 90000 33333', hostUserId: rohan._id, purpose: 'Urgent docs', locationId: surat._id, gateId: walkGate._id } });
  check('walk-in creates pending request', r.status === 201 && r.json.data.invitation.approvalStatus === 'pending_approval', JSON.stringify(r.json).slice(0, 300));
  const walkInvId = r.json.data.invitation._id;
  r = await call('POST', `/approvals/${walkInvId}/approve`, { token: HT, body: {} });
  check('host/HR approves walk-in', r.status === 200);
  r = await call('POST', '/gate/check-in', { token: GT, body: { invitationId: walkInvId, gateId: walkGate._id, via: 'otp' } });
  check('guard checks in approved walk-in', r.status === 200 && r.json.data.invitation.approvalStatus === 'checked_in', JSON.stringify(r.json).slice(0, 220));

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
  check('CSV export', csvRes.status === 200 && csvText.includes('Reference') && csvText.includes('EM-'));

  // 15. super admin upgrades Company B to Business -> 3rd gate activates
  const plans = (await call('GET', '/admin/plans', { token: ST })).json.data;
  const biz = plans.find((p) => p.slug === 'business');
  r = await call('POST', '/admin/subscriptions', { token: ST, body: { companyId: companyB._id, planId: biz._id, billingCycle: 'monthly', months: 12, subscriptionStatus: 'active', paymentStatus: 'paid' } });
  check('super admin upgrades Company B to Business plan', r.status === 200 && r.json.data.gateLimitSnapshot === 25, JSON.stringify(r.json).slice(0, 200));
  r = await call('PATCH', `/gates/${gB3._id}/status`, { token: OBT, body: { status: 'active' } });
  check('after upgrade, Company B 3rd gate activates', r.status === 200, JSON.stringify(r.json).slice(0, 180));

  // 16. cancelled invitation pass invalidated
  r = await call('POST', '/visitors/invitations', { token: HT, body: { visitorName: 'Cancel Me', visitorPhone: '+91 90000 44444', visitorEmail: 'cancel@example.com', hostUserId: rohan._id, locationId: surat._id, gateId: visitorGate._id, purpose: 'will cancel', visitDate: todayStr, approveImmediately: true } });
  const invC = r.json.data.invitation; const otpC = r.json.data.gatePass.otp;
  await call('PATCH', `/visitors/${invC._id}/cancel`, { token: HT, body: {} });
  r = await call('POST', '/gate/verify-otp', { token: GT, body: { otp: otpC, gateId: visitorGate._id } });
  check('cancelled invitation pass rejected', r.status === 400 && /cancelled/i.test(r.json.message), JSON.stringify(r.json).slice(0, 180));

  console.log(`\n==== ${passed} passed, ${failed} failed ====`);
  server.close();
  await mongod.stop();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error('E2E harness error:', e); process.exit(1); });
