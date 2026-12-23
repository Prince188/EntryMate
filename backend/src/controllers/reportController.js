const { VisitorInvitation, VisitorLog } = require('../models/Visitor');
const Company = require('../models/Company');
const { Gate } = require('../models/LocationGate');
const { isHrOrManager } = require('../models/User');
const { ApiError, asyncHandler, startOfDay, endOfDay } = require('../utils/helpers');
const { buildVisitorsWorkbook } = require('../services/reportExcelService');

function dateRange(req) {
  const range = {};
  if (req.query.from) range.$gte = startOfDay(new Date(req.query.from));
  if (req.query.to) range.$lte = endOfDay(new Date(req.query.to));
  return range;
}
function oid(v) { try { return new (require('mongoose').Types.ObjectId)(v); } catch { return v; } }
function baseQuery(req) {
  const q = { companyId: oid(req.companyId) };
  const adminWide = ['company_admin', 'super_admin'].includes(req.user.role);
  if (req.query.from || req.query.to) {
    const range = dateRange(req);
    const overlap = {};
    if (range.$lte) overlap.visitDate = { $lte: range.$lte };
    if (range.$gte) {
      overlap.$or = [
        { visitEndDate: { $gte: range.$gte } },
        { visitEndDate: null, visitDate: { $gte: range.$gte } },
        { visitEndDate: { $exists: false }, visitDate: { $gte: range.$gte } },
      ];
    }
    q.$and = [...(q.$and || []), overlap];
  }
  if (req.query.locationId) q.locationId = oid(req.query.locationId);
  if (req.query.gateId) q.gateId = oid(req.query.gateId);
  if (adminWide && req.query.department) q.department = req.query.department;
  if (adminWide && req.query.hostUserId) q.hostUserId = oid(req.query.hostUserId);
  if (req.query.status) q.approvalStatus = req.query.status;
  if (req.user.role === 'employee') q.hostUserId = oid(req.user._id.toString());
  if (isHrOrManager(req.user.role)) {
    const uid = oid(req.user._id.toString());
    q.$or = [{ hostUserId: uid }, { createdBy: uid }];
  }
  if (['security_guard', 'security_supervisor'].includes(req.user.role)) {
    const gates = (req.user.assignedGates || []).map((g) => oid(g.toString()));
    if (req.user.role === 'security_guard' || gates.length) q.gateId = { $in: gates };
  }
  return q;
}
const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function toCsv(rows, headers) {
  const head = headers.map((h) => esc(h.label)).join(',');
  const lines = rows.map((r) => headers.map((h) => esc(typeof h.get === 'function' ? h.get(r) : r[h.key])).join(','));
  return [head, ...lines].join('\n');
}

const visitorsReport = asyncHandler(async (req, res) => {
  const q = baseQuery(req);
  const [total, byStatusAgg, dailyAgg] = await Promise.all([
    VisitorInvitation.countDocuments(q),
    VisitorInvitation.aggregate([{ $match: q }, { $group: { _id: '$approvalStatus', count: { $sum: 1 } } }]),
    VisitorInvitation.aggregate([
      { $match: q },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$visitDate' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const byStatus = Object.fromEntries(byStatusAgg.map((r) => [r._id, r.count]));
  let rows = null;
  const isSupervisor = req.user.role === 'security_supervisor';
  const maskPhone = (p) => {
    const d = String(p || '').replace(/\D/g, '');
    if (!d) return '';
    return d.length <= 3 ? '*'.repeat(d.length) : `${'*'.repeat(d.length - 3)}${d.slice(-3)}`;
  };
  if (req.query.export === 'csv') {
    const items = await VisitorInvitation.find(q).sort({ visitDate: -1 }).limit(5000)
      .populate('visitorId').populate('hostUserId', 'fullName').populate('locationId', 'locationName').populate('gateId', 'gateName').lean();
    const cols = [
      { key: 'referenceId', label: 'Reference' },
      { label: 'Visitor', get: (r) => r.visitorId?.fullName },
      { label: 'Phone', get: (r) => (isSupervisor ? maskPhone(r.visitorId?.phone) : r.visitorId?.phone) },
      ...(isSupervisor ? [] : [{ label: 'Organization', get: (r) => r.visitorId?.organization }]),
      { label: 'Host', get: (r) => r.hostUserId?.fullName },
      { label: 'Location', get: (r) => r.locationId?.locationName },
      { label: 'Gate', get: (r) => r.gateId?.gateName },
      ...(isSupervisor ? [] : [{ key: 'purpose', label: 'Purpose' }]),
      { key: 'department', label: 'Department' },
      { key: 'approvalStatus', label: 'Status' },
      { label: 'VisitDate', get: (r) => new Date(r.visitDate).toISOString() },
      { key: 'expectedArrival', label: 'ExpectedArrival' },
    ];
    const csv = toCsv(items, cols);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="entrymate-visitors.csv"');
    return res.send(csv);
  }
  if (req.query.export === 'xlsx') {
    const [items, company, gateDoc] = await Promise.all([
      VisitorInvitation.find(q).sort({ visitDate: -1 }).limit(5000)
        .populate('visitorId').populate('hostUserId', 'fullName').populate('locationId', 'locationName').populate('gateId', 'gateName').lean(),
      Company.findById(req.companyId).select('companyName').lean(),
      req.query.gateId ? Gate.findOne({ _id: oid(req.query.gateId), companyId: oid(req.companyId) }).select('gateName').lean() : Promise.resolve(null),
    ]);
    const invIds = items.map((x) => x._id);
    const logs = invIds.length
      ? await VisitorLog.find({ companyId: oid(req.companyId), visitorInvitationId: { $in: invIds } }).sort({ checkInTime: -1 }).lean()
      : [];
    const logsByInvId = new Map();
    for (const log of logs) {
      const k = String(log.visitorInvitationId);
      if (!logsByInvId.has(k)) logsByInvId.set(k, []);
      logsByInvId.get(k).push(log);
    }
    const buf = await buildVisitorsWorkbook({
      items,
      logsByInvId,
      company,
      filterMeta: {
        from: req.query.from || '',
        to: req.query.to || '',
        gateName: gateDoc?.gateName || '',
        status: req.query.status || '',
      },
      isSupervisor,
    });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="entrymate-visitors.xlsx"');
    return res.send(Buffer.from(buf));
  }
  if (req.query.export === 'tsv') {
    // Excel-friendly TSV
    const items = await VisitorInvitation.find(q).sort({ visitDate: -1 }).limit(5000)
      .populate('visitorId').populate('hostUserId', 'fullName').populate('locationId', 'locationName').populate('gateId', 'gateName').lean();
    const headers = isSupervisor
      ? ['Reference', 'Visitor', 'Phone', 'Host', 'Location', 'Gate', 'Department', 'Status', 'VisitDate']
      : ['Reference', 'Visitor', 'Phone', 'Host', 'Location', 'Gate', 'Purpose', 'Department', 'Status', 'VisitDate'];
    const lines = items.map((r) => (
      isSupervisor
        ? [r.referenceId, r.visitorId?.fullName, maskPhone(r.visitorId?.phone), r.hostUserId?.fullName, r.locationId?.locationName, r.gateId?.gateName, r.department, r.approvalStatus, new Date(r.visitDate).toISOString()]
        : [r.referenceId, r.visitorId?.fullName, r.visitorId?.phone, r.hostUserId?.fullName, r.locationId?.locationName, r.gateId?.gateName, r.purpose, r.department, r.approvalStatus, new Date(r.visitDate).toISOString()]
    ).map((v) => String(v ?? '').replace(/\t/g, ' ')).join('\t'));
    res.setHeader('Content-Type', 'text/tab-separated-values');
    res.setHeader('Content-Disposition', 'attachment; filename="entrymate-visitors.xls"');
    return res.send([headers.join('\t'), ...lines].join('\n'));
  }
  res.json({ success: true, data: { total, byStatus, daily: dailyAgg.map((d) => ({ date: d._id, count: d.count })) } });
});

async function groupReport(req, res, field, populatePath, labelKey) {
  const q = baseQuery(req);
  const rows = await VisitorInvitation.aggregate([
    { $match: q },
    { $group: { _id: `$${field}`, count: { $sum: 1 }, approved: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'approved'] }, 1, 0] } }, checkedIn: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'checked_in'] }, 1, 0] } } } },
    { $sort: { count: -1 } },
  ]);
  const data = await Promise.all(rows.map(async (r) => {
    let label = '—';
    if (r._id && populatePath) {
      const Model = populatePath === 'locationId' ? require('../models/LocationGate').Location : populatePath === 'gateId' ? require('../models/LocationGate').Gate : require('../models/User');
      const doc = await Model.findById(r._id).select(labelKey).lean();
      label = doc ? (doc.locationName || doc.gateName || doc.fullName || '—') : 'Deleted';
    } else if (r._id) label = String(r._id);
    return { id: r._id, label, count: r.count, approved: r.approved, checkedIn: r.checkedIn };
  }));
  if (req.query.export === 'csv') {
    const csv = toCsv(data, [{ key: 'label', label: 'Name' }, { key: 'count', label: 'Visitors' }, { key: 'approved', label: 'Approved' }, { key: 'checkedIn', label: 'CheckedIn' }]);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="entrymate-${field}.csv"`);
    return res.send(csv);
  }
  res.json({ success: true, data });
}

const locationReport = asyncHandler((req, res) => groupReport(req, res, 'locationId', 'locationId', 'locationName'));
const gateReport = asyncHandler((req, res) => groupReport(req, res, 'gateId', 'gateId', 'gateName'));
const departmentReport = asyncHandler((req, res) => groupReport(req, res, 'department', null, null));

const guardReport = asyncHandler(async (req, res) => {
  if (!['company_admin', 'security_supervisor', 'super_admin'].includes(req.user.role)) {
    throw new ApiError(403, 'Only Company Admin or Security Supervisor can view guard activity reports', 'FORBIDDEN');
  }
  const q = { companyId: oid(req.companyId) };
  if (req.query.from || req.query.to) q.checkInTime = dateRange(req);
  if (req.user.role === 'security_guard') q.checkedInBy = oid(req.user._id.toString());
  const rows = await VisitorLog.aggregate([
    { $match: q },
    { $group: { _id: '$checkedInBy', checkIns: { $sum: 1 }, checkOuts: { $sum: { $cond: [{ $ne: ['$checkOutTime', null] }, 1, 0] } } } },
    { $sort: { checkIns: -1 } },
  ]);
  const User = require('../models/User');
  const data = await Promise.all(rows.map(async (r) => {
    const u = await User.findById(r._id).select('fullName email role').lean();
    return { guardId: r._id, guard: u, checkIns: r.checkIns, checkOuts: r.checkOuts };
  }));
  res.json({ success: true, data });
});

const entryExitReport = asyncHandler(async (req, res) => {
  const q = baseQuery(req);
  const items = await VisitorInvitation.find(q).sort({ visitDate: -1 }).limit(500)
    .populate('visitorId').populate('hostUserId', 'fullName').populate('locationId', 'locationName').populate('gateId', 'gateName').lean();
  const data = await Promise.all(items.map(async (inv) => {
    const log = await VisitorLog.findOne({ visitorInvitationId: inv._id }).sort({ checkInTime: -1 })
      .populate('entryGateId', 'gateName').populate('exitGateId', 'gateName').populate('checkedInBy', 'fullName').populate('checkedOutBy', 'fullName').lean();
    const waitMins = log?.checkInTime && inv.createdAt ? Math.max(0, Math.round((new Date(log.checkInTime) - new Date(inv.createdAt)) / 60000)) : null;
    return { invitation: inv, log, waitMinutesApprox: waitMins };
  }));
  res.json({ success: true, data });
});

module.exports = { visitorsReport, locationReport, gateReport, departmentReport, guardReport, entryExitReport };
