const ExcelJS = require('exceljs');

const NAVY = 'FF243B5A';
const SOFT_BG = 'FFF3F6F9';
const ZEBRA_BG = 'FFF8FAFC';
const BORDER_HEX = 'FFDCE5EE';
const TEXT_DARK = 'FF1E293B';
const TEXT_MUTED = 'FF52647A';

const STATUS_LABELS = {
  pending_approval: 'Pending Approval',
  approved: 'Approved',
  checked_in: 'Checked In',
  checked_out: 'Checked Out',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  expired: 'Expired',
  draft: 'Draft',
};

const SOURCE_LABELS = {
  manual: 'Manual Invite',
  employee_invite: 'Employee Invite',
  self_registration: 'Self Registration',
  walk_in: 'Walk-In',
};

const STATUS_COLORS = {
  approved: { fill: 'FFE0F2FE', font: 'FF0369A1' },
  checked_in: { fill: 'FFDCFCE7', font: 'FF166534' },
  checked_out: { fill: 'FFF1F5F9', font: 'FF334155' },
  pending_approval: { fill: 'FFFEF3C7', font: 'FF92400E' },
  rejected: { fill: 'FFFEE2E2', font: 'FF991B1B' },
  cancelled: { fill: 'FFFEE2E2', font: 'FF991B1B' },
  expired: { fill: 'FFF3F4F6', font: 'FF4B5563' },
  draft: { fill: 'FFF3F4F6', font: 'FF4B5563' },
};

function fmtDateShort(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTimeShort(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDuration(inTime, outTime) {
  if (!inTime) return '—';
  const start = new Date(inTime).getTime();
  const end = outTime ? new Date(outTime).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';
  const mins = Math.round((end - start) / 60000);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

function maskPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length <= 3 ? '*'.repeat(digits.length) : `${'*'.repeat(digits.length - 3)}${digits.slice(-3)}`;
}

function thinBorder() {
  const side = { style: 'thin', color: { argb: BORDER_HEX } };
  return { top: side, left: side, bottom: side, right: side };
}

function addBanner(sheet, { title, subtitle, colCount }) {
  const lastCol = Math.max(2, colCount);
  sheet.mergeCells(1, 1, 1, lastCol);
  const r1 = sheet.getRow(1);
  r1.height = 30;
  const c1 = r1.getCell(1);
  c1.value = title;
  c1.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  sheet.mergeCells(2, 1, 2, lastCol);
  const r2 = sheet.getRow(2);
  r2.height = 22;
  const c2 = r2.getCell(1);
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10, italic: true, color: { argb: TEXT_MUTED } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT_BG } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  c2.border = { bottom: { style: 'thin', color: { argb: BORDER_HEX } } };
}

function styleTableHeader(row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = thinBorder();
  });
}

function autoFitColumns(sheet, columnsMeta) {
  columnsMeta.forEach((meta, idx) => {
    const col = sheet.getColumn(idx + 1);
    let maxLen = String(meta.header || '').length + 4;
    col.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
      if (rowNumber <= 2) return; // skip merged banner rows
      const raw = cell.value == null ? '' : String(cell.value);
      const longestLine = raw.split('\n').reduce((m, s) => Math.max(m, s.length), 0);
      if (longestLine + 3 > maxLen) maxLen = longestLine + 3;
    });
    const minW = meta.minWidth || 12;
    const maxW = meta.maxWidth || 38;
    col.width = Math.max(minW, Math.min(maxW, maxLen));
  });
}

function buildGroupStats(items, keyFn, fallback = 'Unassigned') {
  const map = new Map();
  for (const inv of items) {
    const label = keyFn(inv) || fallback;
    if (!map.has(label)) {
      map.set(label, { label, total: 0, approved: 0, checkedIn: 0, checkedOut: 0 });
    }
    const bucket = map.get(label);
    bucket.total += 1;
    if (inv.approvalStatus === 'approved') bucket.approved += 1;
    if (inv.approvalStatus === 'checked_in') bucket.checkedIn += 1;
    if (inv.approvalStatus === 'checked_out') bucket.checkedOut += 1;
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}

function writeSummarySection(sheet, startRow, title, headers, rows) {
  const titleRow = sheet.getRow(startRow);
  sheet.mergeCells(startRow, 1, startRow, headers.length);
  titleRow.height = 22;
  const tc = titleRow.getCell(1);
  tc.value = title;
  tc.font = { name: 'Calibri', size: 11, bold: true, color: { argb: NAVY } };
  tc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SOFT_BG } };
  tc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  tc.border = thinBorder();

  const headerRow = sheet.getRow(startRow + 1);
  headers.forEach((h, i) => {
    headerRow.getCell(i + 1).value = h;
  });
  styleTableHeader(headerRow);
  headerRow.eachCell((cell, colNumber) => {
    if (colNumber > 1) cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  rows.forEach((vals, rIdx) => {
    const r = sheet.getRow(startRow + 2 + rIdx);
    r.height = 20;
    const bg = rIdx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';
    vals.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 10, bold: cIdx === 0, color: { argb: TEXT_DARK } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 0 ? 'left' : 'center' };
      cell.border = thinBorder();
    });
  });

  return startRow + 2 + rows.length + 1;
}

/**
 * Build a formatted, multi-sheet EntryMate Visitor Report (.xlsx) buffer.
 */
async function buildVisitorsWorkbook({ items, logsByInvId, company, filterMeta = {}, isSupervisor = false }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EntryMate';
  wb.created = new Date();

  const companyName = company?.companyName || 'EntryMate Workspace';
  const generatedAt = fmtDateTimeShort(new Date());
  const filterParts = [
    filterMeta.from || filterMeta.to ? `Dates: ${filterMeta.from || 'Start'} to ${filterMeta.to || 'Today'}` : 'Dates: All dates',
    filterMeta.gateName ? `Gate: ${filterMeta.gateName}` : 'Gate: All gates',
    filterMeta.status ? `Status: ${STATUS_LABELS[filterMeta.status] || filterMeta.status}` : 'Status: All',
  ];
  const subtitle = `${companyName}  |  Generated ${generatedAt}  |  ${filterParts.join('  •  ')}`;

  // ---------- Sheet 1: Summary ----------
  const summarySheet = wb.addWorksheet('Summary', {
    views: [{ showGridLines: true }],
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  addBanner(summarySheet, { title: `${companyName} — Visitor Report Summary`, subtitle, colCount: 5 });
  summarySheet.getRow(3).height = 10;

  const statusCounts = items.reduce((acc, inv) => {
    acc[inv.approvalStatus] = (acc[inv.approvalStatus] || 0) + 1;
    return acc;
  }, {});
  const multiDayCount = items.filter((inv) => inv.isMultiDay || (inv.visitEndDate && new Date(inv.visitEndDate) > new Date(inv.visitDate))).length;

  let cursor = writeSummarySection(
    summarySheet,
    4,
    'Overview Metrics',
    ['Metric', 'Count'],
    [
      ['Total Visitors', items.length],
      ['Approved (Expected)', statusCounts.approved || 0],
      ['Currently Inside (Checked In)', statusCounts.checked_in || 0],
      ['Checked Out (Completed)', statusCounts.checked_out || 0],
      ['Pending Approval', statusCounts.pending_approval || 0],
      ['Rejected', statusCounts.rejected || 0],
      ['Cancelled', statusCounts.cancelled || 0],
      ['Expired', statusCounts.expired || 0],
      ['Multi-Day Passes', multiDayCount],
    ]
  );

  const gateStats = buildGroupStats(items, (inv) => inv.gateId?.gateName, 'Unassigned Gate');
  if (gateStats.length) {
    cursor = writeSummarySection(
      summarySheet,
      cursor,
      'Breakdown by Gate',
      ['Gate', 'Total', 'Approved', 'Inside', 'Checked Out'],
      gateStats.map((g) => [g.label, g.total, g.approved, g.checkedIn, g.checkedOut])
    );
  }

  if (!isSupervisor) {
    const deptStats = buildGroupStats(items, (inv) => inv.department, 'General');
    if (deptStats.length) {
      writeSummarySection(
        summarySheet,
        cursor,
        'Breakdown by Department',
        ['Department', 'Total', 'Approved', 'Inside', 'Checked Out'],
        deptStats.map((d) => [d.label, d.total, d.approved, d.checkedIn, d.checkedOut])
      );
    }
  }

  summarySheet.getColumn(1).width = 34;
  summarySheet.getColumn(2).width = 16;
  summarySheet.getColumn(3).width = 16;
  summarySheet.getColumn(4).width = 16;
  summarySheet.getColumn(5).width = 16;

  // ---------- Sheet 2: Visitor Log ----------
  const logSheet = wb.addWorksheet('Visitor Log', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  const columnsMeta = [
    { header: 'Reference ID', minWidth: 16, maxWidth: 20, center: true, get: (r) => r.inv.referenceId || '—' },
    { header: 'Visitor Name', minWidth: 18, maxWidth: 28, get: (r) => r.inv.visitorId?.fullName || '—' },
    { header: 'Phone', minWidth: 15, maxWidth: 20, get: (r) => (isSupervisor ? maskPhone(r.inv.visitorId?.phone) : (r.inv.visitorId?.phone || '—')) },
    ...(isSupervisor ? [] : [
      { header: 'Email', minWidth: 20, maxWidth: 30, get: (r) => r.inv.visitorId?.email || '—' },
      { header: 'Organization', minWidth: 16, maxWidth: 26, get: (r) => r.inv.visitorId?.organization || '—' },
    ]),
    { header: 'Person to Meet', minWidth: 18, maxWidth: 26, get: (r) => r.inv.hostUserId?.fullName || '—' },
    { header: 'Department', minWidth: 14, maxWidth: 22, get: (r) => r.inv.department || '—' },
    { header: 'Location', minWidth: 18, maxWidth: 28, get: (r) => r.inv.locationId?.locationName || '—' },
    { header: 'Gate', minWidth: 14, maxWidth: 22, get: (r) => r.inv.gateId?.gateName || '—' },
    ...(isSupervisor ? [] : [
      { header: 'Purpose', minWidth: 18, maxWidth: 36, wrap: true, get: (r) => r.inv.purpose || '—' },
    ]),
    {
      header: 'Visit Type',
      minWidth: 12,
      maxWidth: 15,
      center: true,
      get: (r) => (r.inv.isMultiDay || (r.inv.visitEndDate && new Date(r.inv.visitEndDate) > new Date(r.inv.visitDate)) ? 'Multi-day' : 'Single-day'),
    },
    {
      header: 'Visit Date',
      minWidth: 16,
      maxWidth: 26,
      get: (r) => (r.inv.isMultiDay && r.inv.visitEndDate
        ? `${fmtDateShort(r.inv.visitDate)} – ${fmtDateShort(r.inv.visitEndDate)}`
        : fmtDateShort(r.inv.visitDate)),
    },
    {
      header: 'Expected Time',
      minWidth: 15,
      maxWidth: 22,
      get: (r) => {
        if (r.inv.expectedArrival && r.inv.expectedDeparture) return `${r.inv.expectedArrival} – ${r.inv.expectedDeparture}`;
        return r.inv.expectedArrival || r.inv.expectedDeparture || '—';
      },
    },
    { header: 'Check-In Time', minWidth: 19, maxWidth: 24, get: (r) => fmtDateTimeShort(r.latestLog?.checkInTime) },
    { header: 'Check-Out Time', minWidth: 19, maxWidth: 24, get: (r) => fmtDateTimeShort(r.latestLog?.checkOutTime) },
    { header: 'Duration', minWidth: 11, maxWidth: 14, center: true, get: (r) => (r.latestLog?.checkOutTime ? fmtDuration(r.latestLog.checkInTime, r.latestLog.checkOutTime) : (r.latestLog?.checkInTime ? 'Inside' : '—')) },
    { header: 'Check-Ins', minWidth: 11, maxWidth: 13, center: true, get: (r) => r.logCount },
    { header: 'Source', minWidth: 15, maxWidth: 20, get: (r) => SOURCE_LABELS[r.inv.invitationSource] || r.inv.invitationSource || '—' },
    { header: 'Status', minWidth: 16, maxWidth: 20, center: true, isStatus: true, get: (r) => STATUS_LABELS[r.inv.approvalStatus] || r.inv.approvalStatus || '—' },
  ];

  addBanner(logSheet, {
    title: `${companyName} — Visitor Activity Log (${items.length} ${items.length === 1 ? 'record' : 'records'})`,
    subtitle,
    colCount: columnsMeta.length,
  });
  logSheet.getRow(3).height = 8;

  const headerRow = logSheet.getRow(4);
  columnsMeta.forEach((meta, idx) => {
    headerRow.getCell(idx + 1).value = meta.header;
  });
  styleTableHeader(headerRow);
  columnsMeta.forEach((meta, idx) => {
    if (meta.center) {
      headerRow.getCell(idx + 1).alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    }
  });

  items.forEach((inv, rIdx) => {
    const logs = logsByInvId.get(String(inv._id)) || [];
    const latestLog = logs[0] || null;
    const rowData = { inv, latestLog, logCount: logs.length };
    const row = logSheet.getRow(5 + rIdx);
    row.height = 22;
    const rowBg = rIdx % 2 === 1 ? ZEBRA_BG : 'FFFFFFFF';

    columnsMeta.forEach((meta, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = meta.get(rowData);
      cell.border = thinBorder();
      cell.alignment = {
        vertical: 'middle',
        horizontal: meta.center ? 'center' : 'left',
        wrapText: Boolean(meta.wrap),
      };

      if (meta.isStatus) {
        const badge = STATUS_COLORS[inv.approvalStatus] || { fill: rowBg, font: TEXT_DARK };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: badge.fill } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: badge.font } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowBg } };
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: cIdx === 0 || cIdx === 1,
          color: { argb: TEXT_DARK },
        };
      }
    });
  });

  if (items.length === 0) {
    logSheet.mergeCells(5, 1, 5, columnsMeta.length);
    const emptyRow = logSheet.getRow(5);
    emptyRow.height = 26;
    const emptyCell = emptyRow.getCell(1);
    emptyCell.value = 'No visitor records match the selected filters.';
    emptyCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: TEXT_MUTED } };
    emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
    emptyCell.border = thinBorder();
  } else {
    logSheet.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4 + items.length, column: columnsMeta.length },
    };
  }

  autoFitColumns(logSheet, columnsMeta);

  return wb.xlsx.writeBuffer();
}

module.exports = { buildVisitorsWorkbook };
