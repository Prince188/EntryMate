export const IN_RUPEE = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
export function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}
export function fmtTimeOnly(d) {
  if (!d) return '—';
  return new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
export function todayISO(offsetDays = 0) {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}
export function durationMins(start, end) {
  if (!start) return '—';
  const e = end ? new Date(end) : new Date();
  const mins = Math.max(0, Math.round((e - new Date(start)) / 60000));
  if (mins < 60) return `${mins}m inside`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m inside`;
}

export const STATUS_LABELS = {
  draft: 'Draft', pending_approval: 'Pending Approval', approved: 'Approved', rejected: 'Rejected',
  cancelled: 'Cancelled', expired: 'Expired', checked_in: 'Checked In', checked_out: 'Checked Out',
  active: 'Active', inactive: 'Inactive', suspended: 'Suspended', trial: 'Trial',
  pending_verification: 'Pending Verification', invited: 'Invited',
};
export const statusLabel = (s) => STATUS_LABELS[s] || (s ? s.replace(/_/g, ' ') : '—');
