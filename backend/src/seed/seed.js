const Company = require('../models/Company');
const User = require('../models/User');
const { SubscriptionPlan, Subscription, Invoice } = require('../models/Subscription');
const { Location, Gate } = require('../models/LocationGate');
const { Visitor, VisitorInvitation, GatePass, VisitorLog } = require('../models/Visitor');
const { applyPlan } = require('../services/subscriptionService');
const { issueGatePass } = require('../services/gatePassService');

const PLANS = [
  { planName: 'Starter', slug: 'starter', monthlyPrice: 999, annualPrice: 9990, locationLimit: 1, gateLimit: 2, staffLimit: 10, guardLimit: 5, features: ['1 office workspace', 'Up to 2 gates', 'Visitor pre-registration', 'OTP & QR verification', 'Basic reports'] },
  { planName: 'Growth', slug: 'growth', monthlyPrice: 1999, annualPrice: 19990, locationLimit: 1, gateLimit: 8, staffLimit: 50, guardLimit: 20, features: ['1 office workspace', 'Up to 8 gates', 'Department management', 'Excel / CSV export', 'Visitor blacklist', 'Priority support'] },
  { planName: 'Business', slug: 'business', monthlyPrice: 3999, annualPrice: 39990, locationLimit: 1, gateLimit: 25, staffLimit: 200, guardLimit: 60, features: ['1 office workspace', 'Up to 25 gates', 'Advanced analytics', 'Audit logs', 'API integration', 'Advanced permissions'] },
  { planName: 'Enterprise', slug: 'enterprise', monthlyPrice: 0, annualPrice: 0, locationLimit: 1, gateLimit: 500, staffLimit: 5000, guardLimit: 1000, isCustom: true, features: ['1 office workspace', 'Custom gate & staff limits', 'Custom integrations', 'Dedicated onboarding', 'Advanced security'] },
];

async function seedPlans() {
  for (const p of PLANS) {
    await SubscriptionPlan.findOneAndUpdate({ slug: p.slug }, { $set: p, isActive: true }, { upsert: true, new: true });
  }
  return SubscriptionPlan.find().sort({ monthlyPrice: 1 });
}

async function seedIfEmpty() {
  await seedPlans();
  const existing = await Company.countDocuments();
  if (existing > 0) {
    console.log('[seed] Data already present — skipping demo seed.');
    return;
  }
  console.log('[seed] Seeding demo data (ABC Technologies)…');

  const superAdmin = await User.create({
    companyId: null, fullName: 'EntryMate Super Admin', email: 'super@entrymate.in',
    passwordHash: await User.hashPassword('Admin@123'), role: 'super_admin', status: 'active', emailVerified: true, phone: '+91 98765 00000',
  });

  const company = await Company.create({
    companyName: 'ABC Technologies', companyCode: 'ABCTECH', email: 'hr@abctech.in', phone: '+91 261 400 1234',
    address: 'C-501, Millennium Business Hub, Ring Road', city: 'Surat', state: 'Gujarat', postalCode: '395002', country: 'India',
    status: 'active',
    settings: { passValidityHours: 12, otpExpiryMinutes: 30, strictGateOnly: true, allowAlternateGates: false, supervisorCanAuthorizeAlternate: false, walkInAutoApprove: false, employeesCanInvite: true, dataRetentionDays: 365 },
  });
  const growth = await SubscriptionPlan.findOne({ slug: 'growth' });
  await applyPlan(company._id, growth, { billingCycle: 'monthly', months: 12, paymentStatus: 'paid', subscriptionStatus: 'active', amount: growth.monthlyPrice });
  await Invoice.create({ companyId: company._id, amount: growth.monthlyPrice, status: 'paid', paidAt: new Date() });

  const adminUser = await User.create({
    companyId: company._id, fullName: 'Aarav Shah', email: 'admin@abctech.in', phone: '+91 98765 11111',
    passwordHash: await User.hashPassword('Demo@123'), role: 'company_admin', status: 'active', emailVerified: true,
    department: 'Administration', designation: 'Company Admin', employeeId: 'EMP-001',
  });
  const hr = await User.create({
    companyId: company._id, fullName: 'Priya Mehta', email: 'hr@abctech.in', phone: '+91 98765 22222',
    passwordHash: await User.hashPassword('Demo@123'), role: 'hr_manager', status: 'active', emailVerified: true,
    department: 'Human Resources', designation: 'HR Manager', employeeId: 'EMP-002',
  });
  const employee = await User.create({
    companyId: company._id, fullName: 'Rohan Patel', email: 'rohan@abctech.in', phone: '+91 98765 33333',
    passwordHash: await User.hashPassword('Demo@123'), role: 'employee', status: 'active', emailVerified: true,
    department: 'Engineering', designation: 'Senior Engineer', employeeId: 'EMP-003', canInviteVisitors: true,
  });
  const employee2 = await User.create({
    companyId: company._id, fullName: 'Kavya Desai', email: 'kavya@abctech.in', phone: '+91 98765 33334',
    passwordHash: await User.hashPassword('Demo@123'), role: 'employee', status: 'active', emailVerified: true,
    department: 'Sales', designation: 'Account Manager', employeeId: 'EMP-004', canInviteVisitors: true,
  });
  const supervisor = await User.create({
    companyId: company._id, fullName: 'Manoj Kumar', email: 'supervisor@abctech.in', phone: '+91 98765 44444',
    passwordHash: await User.hashPassword('Demo@123'), role: 'security_supervisor', status: 'active', emailVerified: true,
    department: 'Security', designation: 'Security Supervisor', employeeId: 'SEC-001',
  });
  const guard1 = await User.create({
    companyId: company._id, fullName: 'Suresh Yadav', email: 'guard1@abctech.in', phone: '+91 98765 55551',
    passwordHash: await User.hashPassword('Demo@123'), role: 'security_guard', status: 'active', emailVerified: true,
    department: 'Security', designation: 'Security Guard', employeeId: 'SEC-002',
  });
  const guard2 = await User.create({
    companyId: company._id, fullName: 'Deepak Singh', email: 'guard2@abctech.in', phone: '+91 98765 55552',
    passwordHash: await User.hashPassword('Demo@123'), role: 'security_guard', status: 'active', emailVerified: true,
    department: 'Security', designation: 'Security Guard', employeeId: 'SEC-003',
  });

  const surat = await Location.create({
    companyId: company._id, locationId: 'LOC-ABCTECH-001', locationName: 'ABC Technologies — Surat Office',
    address: 'C-501, Millennium Business Hub, Ring Road', city: 'Surat', state: 'Gujarat', postalCode: '395002', country: 'India',
    contactPerson: 'Priya Mehta', contactEmail: 'hr@abctech.in', contactPhone: '+91 261 400 1234',
    activationStatus: 'active', verificationStatus: 'verified', description: 'Primary office — software development campus.',
  });

  const mainGate = await Gate.create({
    companyId: company._id, locationId: surat._id, gateId: 'GATE-ABCTECH-001', gateName: 'Main Gate',
    gateType: 'Main Entrance', status: 'active', assignedGuards: [guard1._id], assignedSupervisor: supervisor._id,
    description: 'Primary visitor entrance.', contactInfo: 'Security desk: +91 261 400 1235',
  });
  const visitorGate = await Gate.create({
    companyId: company._id, locationId: surat._id, gateId: 'GATE-ABCTECH-002', gateName: 'Visitor Gate',
    gateType: 'Visitor Entrance', status: 'active', assignedGuards: [guard1._id, guard2._id], assignedSupervisor: supervisor._id,
  });
  const deliveryGate = await Gate.create({
    companyId: company._id, locationId: surat._id, gateId: 'GATE-ABCTECH-003', gateName: 'Delivery Gate',
    gateType: 'Delivery Entrance', status: 'inactive', assignedGuards: [guard2._id],
  });
  guard1.assignedGates = [mainGate._id, visitorGate._id]; guard1.assignedLocations = [surat._id]; await guard1.save();
  guard2.assignedGates = [visitorGate._id, deliveryGate._id]; guard2.assignedLocations = [surat._id]; await guard2.save();
  supervisor.assignedLocations = [surat._id]; supervisor.assignedGates = [mainGate._id, visitorGate._id]; await supervisor.save();
  employee.assignedLocations = [surat._id]; employee.assignedGates = [mainGate._id, visitorGate._id]; await employee.save();
  employee2.assignedLocations = [surat._id]; await employee2.save();
  adminUser.assignedLocations = [surat._id]; await adminUser.save();
  hr.assignedLocations = [surat._id]; await hr.save();

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const mkVisitor = async (fullName, email, phone, org) => Visitor.create({ companyId: company._id, fullName, email, phone, organization: org });
  const v1 = await mkVisitor('Neha Sharma', 'neha.sharma@clientcorp.com', '+91 98111 10001', 'ClientCorp Solutions');
  const v2 = await mkVisitor('Arjun Nair', 'arjun.nair@vendorhub.in', '+91 98111 10002', 'VendorHub');
  const v3 = await mkVisitor('Sunita Verma', 'sunita.verma@gmail.com', '+91 98111 10003', '');
  const v4 = await mkVisitor('Rahul Gupta', 'rahul.gupta@techpartner.io', '+91 98111 10004', 'TechPartner');

  let seq = 1;
  const ref = () => `EM-${new Date().getFullYear()}-${String(seq++).padStart(6, '0')}`;

  const invApproved = await VisitorInvitation.create({
    companyId: company._id, visitorId: v1._id, referenceId: ref(), hostUserId: employee._id,
    locationId: surat._id, gateId: visitorGate._id, department: 'Engineering',
    purpose: 'Project kickoff meeting — Q3 roadmap discussion', visitDate: today,
    expectedArrival: '10:30 AM', expectedDeparture: '12:00 PM',
    approvalStatus: 'approved', invitationSource: 'manual', createdBy: hr._id, approvedBy: hr._id, approvedAt: new Date(),
  });
  const issued = await issueGatePass({ companyId: company._id, invitation: invApproved, visitor: v1, company, location: surat, gate: visitorGate, host: employee });
  console.log(`[seed] Approved pass for ${v1.fullName}: OTP ${issued.otp} (valid ${issued.pass.otpExpiresAt?.toISOString()})`);

  const invPending = await VisitorInvitation.create({
    companyId: company._id, visitorId: v2._id, referenceId: ref(), hostUserId: employee2._id,
    locationId: surat._id, gateId: mainGate._id, department: 'Sales',
    purpose: 'Vendor demo — office supplies', visitDate: today, expectedArrival: '02:00 PM', expectedDeparture: '03:00 PM',
    approvalStatus: 'pending_approval', invitationSource: 'self_registration', createdBy: hr._id,
  });

  const invInside = await VisitorInvitation.create({
    companyId: company._id, visitorId: v3._id, referenceId: ref(), hostUserId: employee._id,
    locationId: surat._id, gateId: mainGate._id, department: 'Engineering',
    purpose: 'Interview — Frontend Developer', visitDate: today, expectedArrival: '09:00 AM',
    approvalStatus: 'checked_in', invitationSource: 'walk_in', createdBy: guard1._id, approvedBy: hr._id, approvedAt: new Date(),
  });
  await VisitorLog.create({
    companyId: company._id, visitorInvitationId: invInside._id, visitorId: v3._id, locationId: surat._id,
    entryGateId: mainGate._id, checkedInBy: guard1._id, checkInTime: new Date(Date.now() - 55 * 60 * 1000), status: 'inside',
  });

  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  const invOut = await VisitorInvitation.create({
    companyId: company._id, visitorId: v4._id, referenceId: ref(), hostUserId: employee2._id,
    locationId: surat._id, gateId: visitorGate._id, department: 'Sales',
    purpose: 'Partnership discussion', visitDate: yesterday, expectedArrival: '11:00 AM',
    approvalStatus: 'checked_out', invitationSource: 'manual', createdBy: hr._id, approvedBy: hr._id, approvedAt: yesterday,
  });
  await VisitorLog.create({
    companyId: company._id, visitorInvitationId: invOut._id, visitorId: v4._id, locationId: surat._id,
    entryGateId: visitorGate._id, exitGateId: visitorGate._id, checkedInBy: guard2._id, checkedOutBy: guard2._id,
    checkInTime: new Date(yesterday.getTime() + 11 * 3600 * 1000), checkOutTime: new Date(yesterday.getTime() + 12 * 3600 * 1000), status: 'checked_out',
  });

  console.log('[seed] Done. Demo logins:');
  console.log('  Super Admin : super@entrymate.in / Admin@123');
  console.log('  Company Admin: admin@abctech.in / Demo@123');
  console.log('  HR Manager  : hr@abctech.in / Demo@123');
  console.log('  Employee    : rohan@abctech.in / Demo@123');
  console.log('  Guard       : guard1@abctech.in / Demo@123');
}

if (require.main === module) {
  require('dotenv').config();
  const connectDB = require('../config/db');
  (async () => { await connectDB(); await seedIfEmpty(); console.log('Seed complete'); process.exit(0); })()
    .catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { seedIfEmpty, seedPlans, PLANS };
