import React, { useCallback, useEffect, useState } from 'react';
import {
  DoorOpen, Plus, Pencil, Power, ShieldCheck, Users, UserPlus, CreditCard, Settings as SettingsIcon,
  Download, FileSpreadsheet, Eye, Building2, CheckCircle2, KeyRound, ClipboardList,
} from 'lucide-react';
import client, { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocketEvent } from '../context/SocketContext';
import { CompanyRenewalRequests } from '../components/RenewalRequests';
import { Badge, Button, Card, ConfirmModal, EmptyState, Field, Input, Modal, PageHeader, PhoneInput, Select, Spinner, StatCard, Textarea, Toast, isValidEmail, isValidIndianPhone, phoneDigits, tdCls, thCls, useToast } from '../components/ui';
import { IN_RUPEE, fmtDate, fmtDateTime, statusLabel, COMPANY_STAFF_ROLES } from '../utils/format';
import { loadCashfree } from '../utils/cashfree';

async function fetchAll(url, params = {}) {
  const { data } = await client.get(url, { params: { limit: 100, ...params } });
  return data.data || [];
}

// ---------------- Gates (multi-gate inside the company's single office) ----------------
export function GatesPage() {
  const [items, setItems] = useState(null);
  const [office, setOffice] = useState(null);
  const [usage, setUsage] = useState(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const empty = { gateName: '', gateType: 'Main Entrance', description: '', contactInfo: '' };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();

  const load = useCallback(async () => {
    try {
      const [gts, locs, sub] = await Promise.all([
        fetchAll('/gates'),
        fetchAll('/locations').catch(() => []),
        client.get('/companies/subscription').then((r) => r.data.data).catch(() => null),
      ]);
      setItems(gts); setOffice(locs[0] || null); setUsage(sub);
    } catch (e) { show(apiErrorMessage(e), 'error'); setItems([]); }
  }, [show]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['gate:updated', 'company:subscription_updated'], load);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.gateName.trim()) { show('Please enter a gate name', 'error'); return; }
    setBusy(true);
    try {
      if (editing) { await client.patch(`/gates/${editing._id}`, form); show('Gate updated'); }
      else { await client.post('/gates', { ...form, ...(office?._id ? { locationId: office._id } : {}) }); show('Gate created (inactive). Activate it from the list — within your plan gate limit.'); }
      setOpen(false); setEditing(null); setForm(empty); load();
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const toggleStatus = async (gate) => {
    const next = gate.status === 'active' ? 'inactive' : 'active';
    try { await client.patch(`/gates/${gate._id}/status`, { status: next }); show(`${gate.gateName} ${next === 'active' ? 'activated' : 'deactivated'}`); load(); }
    catch (e) { show(apiErrorMessage(e, 'Could not change gate status'), 'error'); }
  };

  const atGateLimit = usage && usage.usage.activeGates >= usage.limits.gates;

  return (
    <div>
      <PageHeader
        title="Gates"
        subtitle={office ? `Manage entry gates for ${office.locationName}. Guards only operate their assigned gates.` : 'Manage entry gates for your office. Guards only operate their assigned gates.'}
        actions={<Button onClick={() => { setEditing(null); setForm(empty); setOpen(true); }}><Plus className="h-4 w-4" /> New Gate</Button>}
      />
      {usage && (
        <Card className="p-4 mb-4 flex flex-wrap items-center gap-3 text-sm">
          <DoorOpen className="h-5 w-5 text-zinc-900" />
          <span className="text-zinc-600">Active gates: <b>{usage.usage.activeGates} / {usage.limits.gates}</b> ({usage.plan?.planName} plan)</span>
          {atGateLimit && <span className="rounded border border-[#243B5A] bg-[#F3F6F9] px-2.5 py-0.5 text-[11px] font-medium text-[#243B5A]">Gate limit reached</span>}
        </Card>
      )}
      <Card>
        {items === null ? <Spinner /> : items.length === 0 ? (
          <EmptyState icon={DoorOpen} title="No gates yet" message="Create your office gates, assign guards, then activate them." action={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New Gate</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr><th className={thCls}>Gate</th><th className={thCls}>Type</th><th className={thCls}>Supervisor</th><th className={thCls}>Guards</th><th className={thCls}>Status</th><th className={thCls}>Actions</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {items.map((g) => (
                  <tr key={g._id} className="hover:bg-zinc-100/70">
                    <td className={tdCls}><div className="font-semibold text-zinc-900">{g.gateName}</div><div className="text-xs font-mono text-zinc-500">{g.gateId}</div></td>
                    <td className={tdCls}>{g.gateType}</td>
                    <td className={tdCls}>{g.assignedSupervisor?.fullName || '—'}</td>
                    <td className={tdCls}>{(g.assignedGuards || []).map((x) => x.fullName).join(', ') || '—'}</td>
                    <td className={tdCls}><Badge status={g.status} /></td>
                    <td className={tdCls}>
                      <div className="flex gap-1">
                        <button onClick={() => { setEditing(g); setForm({ gateName: g.gateName, gateType: g.gateType, description: g.description || '', contactInfo: g.contactInfo || '' }); setOpen(true); }} className="rounded-lg bg-zinc-100 p-2 text-zinc-600 hover:bg-zinc-200" title="Edit gate"><Pencil className="h-4 w-4" /></button>
                        <button onClick={() => toggleStatus(g)} disabled={g.status !== 'active' && atGateLimit} className={`rounded-md border border-[#DCE5EE] bg-white p-1.5 transition-colors ${g.status === 'active' ? 'text-[#991B1B] hover:bg-red-50' : 'text-[#243B5A] hover:bg-[#F3F6F9] disabled:opacity-40'}`} title={g.status === 'active' ? 'Deactivate gate' : atGateLimit ? 'Gate limit reached' : 'Activate gate'}>
                          <Power className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? 'Edit Gate' : 'Create Gate'}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Gate name" required><Input required value={form.gateName} onChange={set('gateName')} placeholder="Main Gate" /></Field>
          <Field label="Gate type">
            <Select value={form.gateType} onChange={set('gateType')}>
              {['Main Entrance', 'Visitor Entrance', 'Employee Entrance', 'Delivery Entrance', 'Emergency Entrance', 'Other'].map((t) => <option key={t}>{t}</option>)}
            </Select>
          </Field>
          <Field label="Description"><Textarea value={form.description} onChange={set('description')} placeholder="Primary visitor entrance on Ring Road side…" /></Field>
          <Field label="Gate contact info" hint="Optional free-text desk note — not a mobile-number field. Keep any phone inside it as +91 followed by 10 digits."><Input value={form.contactInfo} onChange={set('contactInfo')} placeholder="Security desk: +91 …" maxLength={200} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save changes' : 'Create gate'}</Button>
          </div>
        </form>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

// ---------------- People (employees + security) ----------------
const ROLE_OPTIONS_EMP = [
  ['company_admin', 'Company Admin'], ['hr', 'HR'], ['manager', 'Manager'], ['employee', 'Employee'],
];
const ROLE_OPTIONS_SEC = [
  ['security_supervisor', 'Security Supervisor'], ['security_guard', 'Security Guard'],
];

export function PeoplePage({ security = false }) {
  const { user: me } = useAuth();
  const [items, setItems] = useState(null);
  const [gates, setGates] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const empty = { fullName: '', email: '', phone: '', role: security ? 'security_guard' : 'employee', employeeId: '', department: '', designation: '', password: '', assignedGates: [], canInviteVisitors: true };
  const [form, setForm] = useState(empty);
  const [invitedEmail, setInvitedEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();

  const load = useCallback(async () => {
    try {
      const us = await fetchAll('/users', { limit: 100 });
      const filtered = security
        ? us.filter((u) => ['security_guard', 'security_supervisor'].includes(u.role))
        : us.filter((u) => COMPANY_STAFF_ROLES.includes(u.role));
      setItems(filtered);
    } catch (e) { show(apiErrorMessage(e, 'Could not load people.'), 'error'); setItems([]); }
  }, [security, show]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { fetchAll('/gates').then(setGates).catch(() => {}); }, []);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const toggleMulti = (key, id) => setForm((f) => ({ ...f, [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.fullName.trim()) { show('Please enter the full name', 'error'); return; }
    if (form.fullName.trim().length < 2) { show('Full name must be at least 2 characters', 'error'); return; }
    if (!form.email.trim()) { show('Please enter the email address', 'error'); return; }
    if (!isValidEmail(form.email)) { show('Enter a valid email address', 'error'); return; }
    if (!isValidIndianPhone(form.phone)) { show('Enter a valid 10-digit mobile number', 'error'); return; }
    if (form.password && form.password.length < 8) { show('Password must be at least 8 characters', 'error'); return; }
    setBusy(true);
    try {
      const payload = { ...form, phone: `+91${phoneDigits(form.phone)}` };
      if (!payload.password) delete payload.password;
      if (editing) {
        await client.patch(`/users/${editing._id}`, payload);
        show('Person updated');
      } else {
        const { data } = await client.post('/users', payload);
        if (data.data?.activationPending) setInvitedEmail(form.email);
        show(data.data?.activationPending ? `Invitation link emailed to ${form.email}` : `${form.fullName} added.`);
      }
      setOpen(false); setEditing(null); setForm(empty); load();
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const toggleStatus = async (u) => {
    const next = u.status === 'suspended' ? 'active' : 'suspended';
    try { await client.patch(`/users/${u._id}/status`, { status: next }); show(`${u.fullName} ${next === 'suspended' ? 'suspended — access revoked immediately' : 'reactivated'}`); load(); }
    catch (e) { show(apiErrorMessage(e), 'error'); }
  };

  const visible = (items || []).filter((u) => !search || `${u.fullName} ${u.email} ${u.department}`.toLowerCase().includes(search.toLowerCase()));
  const roleOptions = security
    ? ROLE_OPTIONS_SEC
    : (editing?.role === 'hr_manager' ? [...ROLE_OPTIONS_EMP, ['hr_manager', 'HR / Manager']] : ROLE_OPTIONS_EMP);
  const roleLabel = (r) => ({ company_admin: 'Company Admin', hr_manager: 'HR / Manager', hr: 'HR', manager: 'Manager', employee: 'Employee', security_supervisor: 'Supervisor', security_guard: 'Guard' }[r] || r);

  return (
    <div>
      <PageHeader
        title={security ? 'Security Team' : 'Employees'}
        subtitle={security ? 'Guards & supervisors. Guards can only operate their assigned gates.' : 'Staff who can invite visitors and approve requests.'}
        actions={<Button onClick={() => { setEditing(null); setForm({ ...empty, role: security ? 'security_guard' : 'employee' }); setOpen(true); }}><UserPlus className="h-4 w-4" /> Add {security ? 'Guard' : 'Employee'}</Button>}
      />
      {invitedEmail && (
        <Card className="p-4 mb-4 bg-[#F3F6F9] border-[#243B5A]">
          <p className="text-[13px] text-[#243B5A]"><b>Invitation sent to {invitedEmail}.</b> They will receive an activation link by email to set their own password and activate their account.</p>
          <Button variant="secondary" className="mt-2" onClick={() => setInvitedEmail('')}>Dismiss</Button>
        </Card>
      )}
      <Card className="p-4 mb-4">
        <Input placeholder={security ? 'Search guards…' : 'Search employees by name, email or department…'} value={search} onChange={(e) => setSearch(e.target.value)} />
      </Card>
      <Card>
        {items === null ? <Spinner /> : visible.length === 0 ? (
          <EmptyState icon={security ? ShieldCheck : Users} title={security ? 'No security staff yet' : 'No employees yet'} message="Add people here — they’ll receive an invitation email to activate their account." action={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add {security ? 'Guard' : 'Employee'}</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr>
                <th className={thCls}>Name</th><th className={thCls}>Role</th><th className={thCls}>Department</th><th className={thCls}>{security ? 'Assigned gates' : 'Employee ID / Invite'}</th><th className={thCls}>Status</th><th className={thCls}>Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {visible.map((u) => (
                  <tr key={u._id} className="hover:bg-zinc-100/70">
                    <td className={tdCls}>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-xs font-bold text-zinc-600">{u.fullName.split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
                        <span><span className="font-semibold text-zinc-900 block">{u.fullName}</span><span className="text-xs text-zinc-500">{u.email} · {u.phone}</span></span>
                      </div>
                    </td>
                    <td className={tdCls}><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${security ? 'bg-white text-zinc-900' : 'bg-zinc-500/10 text-zinc-900'}`}>{roleLabel(u.role)}</span></td>
                    <td className={tdCls}>{u.department || '—'}<div className="text-xs text-zinc-500">{u.designation}</div></td>
                    <td className={tdCls}>
                      {security ? ((u.assignedGates || []).map((g) => g.gateName || g).join(', ') || <span className="text-[#52647A]">No gates assigned</span>)
                        : <>{u.employeeId || '—'}<div className="text-xs text-zinc-500">{u.canInviteVisitors ? 'Can invite visitors' : 'Invitations disabled'}</div></>}
                    </td>
                    <td className={tdCls}><Badge status={u.status} /></td>
                    <td className={tdCls}>
                      <div className="flex gap-1">
                        <button onClick={() => { setEditing(u); setForm({ fullName: u.fullName, email: u.email, phone: phoneDigits(u.phone || ''), role: u.role, employeeId: u.employeeId || '', department: u.department || '', designation: u.designation || '', password: '', assignedGates: (u.assignedGates || []).map((x) => x._id || x), canInviteVisitors: u.canInviteVisitors !== false }); setOpen(true); }} className="rounded-lg bg-zinc-100 p-2 text-zinc-600 hover:bg-zinc-200" title="Edit"><Pencil className="h-4 w-4" /></button>
                        {me?._id !== u._id && <button onClick={() => toggleStatus(u)} className={`rounded-md border border-[#DCE5EE] bg-white p-1.5 transition-colors ${u.status === 'suspended' ? 'text-[#243B5A] hover:bg-[#F3F6F9]' : 'text-[#991B1B] hover:bg-red-50'}`} title={u.status === 'suspended' ? 'Reactivate' : 'Suspend (revokes access immediately)'}><Power className="h-3.5 w-3.5" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit — ${editing.fullName}` : security ? 'Add Security Staff' : 'Add Employee'} wide>
        <form onSubmit={submit} noValidate className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Full name" required><Input required value={form.fullName} onChange={set('fullName')} /></Field>
            <Field label="Email" required><Input type="email" required value={form.email} onChange={set('email')} disabled={!!editing} /></Field>
            <Field label="Phone" required><PhoneInput required value={form.phone} onChange={set('phone')} /></Field>
            <Field label="Role" required>
              <Select value={form.role} onChange={set('role')}>
                {roleOptions.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Employee ID"><Input value={form.employeeId} onChange={set('employeeId')} placeholder="EMP-010" /></Field>
            <Field label="Department"><Input value={form.department} onChange={set('department')} placeholder="Engineering" list="emp-depts" /><datalist id="emp-depts">{['Engineering', 'Human Resources', 'Sales', 'Finance', 'Operations', 'Security', 'Marketing'].map((d) => <option key={d} value={d} />)}</datalist></Field>
            <Field label="Designation"><Input value={form.designation} onChange={set('designation')} placeholder="Senior Engineer" /></Field>
            <Field label={editing ? 'New password (leave blank to keep)' : 'Password (leave blank to email activation link)'} hint="If entered, at least 8 characters">
              <Input type="password" minLength={8} autoComplete="new-password" value={form.password} onChange={set('password')} placeholder={editing ? '••••••••' : 'Leave blank to send invite link'} />
              {form.password && form.password.length < 8 && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Password must be at least 8 characters</span>}
            </Field>
          </div>
          {!security && (
            <label className="flex items-center gap-3 rounded-xl bg-zinc-50 px-4 py-3 cursor-pointer">
              <input type="checkbox" checked={form.canInviteVisitors} onChange={set('canInviteVisitors')} className="h-4 w-4 accent-[#243B5A]" />
              <span className="text-sm"><b>Can create visitor invitations &amp; registration links</b></span>
            </label>
          )}
          {security && form.role === 'security_guard' && !form.assignedGates.length && (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[12px] font-medium text-amber-900">
              Warning: no gates assigned. This guard will not be able to operate any gate until at least one gate is assigned below.
            </div>
          )}
          {security && (
            <div>
              <p className="text-[13px] font-semibold text-zinc-600 mb-2">Assigned gates <span className="text-zinc-500 font-normal">(guards can only operate these)</span></p>
              <div className="flex flex-wrap gap-2">
                {gates.map((g) => (
                  <button type="button" key={g._id} onClick={() => toggleMulti('assignedGates', g._id)} className={`rounded-md px-3 py-1.5 text-[12px] font-medium border transition-colors ${form.assignedGates.includes(g._id) ? 'bg-[#243B5A] text-white border-[#243B5A]' : 'bg-white text-[#52647A] border-[#DCE5EE] hover:bg-[#F3F6F9]'}`}>{g.gateName}</button>
                ))}
                {!gates.length && <span className="text-xs text-zinc-500">No gates yet — add gates under Gates.</span>}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save changes' : 'Add person'}</Button>
          </div>
        </form>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

// ---------------- Reports ----------------
export function ReportsPage() {
  const { user } = useAuth();
  const isCompanyAdmin = ['company_admin', 'super_admin'].includes(user?.role);
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(null);
  const [gates, setGates] = useState([]);
  const [gateFilter, setGateFilter] = useState(''); const [statusFilter, setStatusFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();

  useEffect(() => { fetchAll('/gates').then(setGates).catch(() => {}); }, []);

  const load = useCallback(async () => {
    setBusy(true);
    const params = {};
    if (from) params.from = from;
    if (to) params.to = to;
    if (gateFilter) params.gateId = gateFilter;
    if (statusFilter) params.status = statusFilter;
    try {
      const [visitors, gateReports, deptReports, guards] = await Promise.all([
        client.get('/reports/visitors', { params }).then((r) => r.data.data),
        client.get('/reports/gates', { params }).then((r) => r.data.data),
        isCompanyAdmin ? client.get('/reports/departments', { params }).then((r) => r.data.data) : Promise.resolve([]),
        isCompanyAdmin ? client.get('/reports/guards', { params: { ...(from && { from }), ...(to && { to }) } }).then((r) => r.data.data) : Promise.resolve([]),
      ]);
      setData({ visitors, gateReports, deptReports, guards });
    } catch (e) { show(apiErrorMessage(e, 'Could not load reports'), 'error'); }
    finally { setBusy(false); }
  }, [from, to, gateFilter, statusFilter, isCompanyAdmin, show]);
  useEffect(() => { load(); }, [load]);

  const download = (kind) => {
    const isExcel = kind === 'excel';
    const params = new URLSearchParams({ export: isExcel ? 'xlsx' : 'csv' });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (gateFilter) params.set('gateId', gateFilter);
    if (statusFilter) params.set('status', statusFilter);
    client.get(`/reports/visitors?${params.toString()}`, { responseType: 'blob' })
      .then((res) => {
        const mime = res.headers?.['content-type'] || (isExcel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv');
        const url = URL.createObjectURL(new Blob([res.data], { type: mime }));
        const a = document.createElement('a'); a.href = url;
        a.download = isExcel ? 'entrymate-visitors.xlsx' : 'entrymate-visitors.csv';
        a.click(); URL.revokeObjectURL(url);
        show(isExcel ? 'Excel report (.xlsx) downloaded' : 'CSV downloaded');
      })
      .catch(() => show('Export failed', 'error'));
  };

  const maxDaily = Math.max(1, ...(data?.visitors?.daily || []).map((d) => d.count));

  return (
    <div>
      <PageHeader title="Reports & Analytics" subtitle={isCompanyAdmin ? 'Visitor volumes by day, gate, department and guard activity.' : 'View and download your own visitor logs.'} actions={(
        <>
          <Button variant="secondary" onClick={() => download('excel')}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
          <Button variant="secondary" onClick={() => download('csv')}><Download className="h-4 w-4" /> CSV</Button>
          <Button onClick={() => window.print()}><Eye className="h-4 w-4" /> Print</Button>
        </>
      )} />
      <Card className="p-4 mb-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Gate"><Select value={gateFilter} onChange={(e) => setGateFilter(e.target.value)}><option value="">All gates</option>{gates.map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}</Select></Field>
          <Field label="Status"><Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="">All statuses</option>{['approved', 'pending_approval', 'checked_in', 'checked_out', 'rejected', 'cancelled'].map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select></Field>
        </div>
        <div className="mt-3 flex gap-2">
          {(from || to || gateFilter || statusFilter) && (
            <Button type="button" variant="secondary" onClick={() => {
              setFrom(''); setTo(''); setGateFilter(''); setStatusFilter('');
            }}>Clear filters</Button>
          )}
          {(isCompanyAdmin ? ['overview', 'gates', 'departments', 'guards'] : ['overview', 'gates']).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-full px-4 py-2 text-sm font-semibold capitalize ${tab === t ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}`}>{t}</button>
          ))}
          {busy && <span className="ml-auto text-xs text-zinc-500 self-center">Updating…</span>}
        </div>
      </Card>

      {!data ? <Spinner label="Crunching visitor data…" /> : (
        <>
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <StatCard icon={Users} label="Total visitors" value={data.visitors.total} sub={from || to ? `${from || 'Beginning'} → ${to || 'Present'}` : 'All dates'} />
                <StatCard icon={CheckCircle2} label="Approved" value={data.visitors.byStatus.approved || 0} />
                <StatCard icon={ClockIcon} label="Checked in / out" value={`${data.visitors.byStatus.checked_in || 0} / ${data.visitors.byStatus.checked_out || 0}`} />
                <StatCard icon={XIcon} label="Rejected / Cancelled" value={`${data.visitors.byStatus.rejected || 0} / ${data.visitors.byStatus.cancelled || 0}`} />
              </div>
              <Card className="p-5">
                <h3 className="font-bold text-zinc-900">Daily visitor count</h3>
                <div className="mt-4 flex items-end gap-1 h-40 overflow-x-auto pb-1">
                  {data.visitors.daily.length ? data.visitors.daily.map((d) => (
                    <div key={d.date} className="flex flex-col items-center gap-1 min-w-[26px] flex-1" title={`${d.date}: ${d.count}`}>
                      <span className="text-[10px] font-bold text-zinc-600">{d.count}</span>
                      <div className="w-full max-w-[26px] rounded-t-lg bg-zinc-900" style={{ height: `${Math.max(4, (d.count / maxDaily) * 110)}px` }} />
                      <span className="text-[9px] text-zinc-500 -rotate-45 sm:rotate-0 origin-left sm:origin-center whitespace-nowrap">{d.date.slice(5)}</span>
                    </div>
                  )) : <p className="text-sm text-zinc-500 mx-auto">No data in this range.</p>}
                </div>
              </Card>
            </div>
          )}
          {tab !== 'overview' && (
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-zinc-50 border-b border-zinc-200"><tr>
                    <th className={thCls}>{tab === 'guards' ? 'Guard' : 'Name'}</th>
                    <th className={thCls}>{tab === 'guards' ? 'Check-ins' : 'Visitors'}</th>
                    {tab !== 'guards' && <><th className={thCls}>Approved</th><th className={thCls}>Checked-in (current status)</th></>}
                    {tab === 'guards' && <th className={thCls}>Check-outs recorded</th>}
                  </tr></thead>
                  <tbody className="divide-y divide-zinc-200">
                    {(tab === 'guards' ? data.guards : data[{ gates: 'gateReports', departments: 'deptReports' }[tab]] || []).map((r, i) => (
                      <tr key={r.id || r.guardId || i}>
                        <td className={tdCls}><span className="font-semibold text-zinc-900">{tab === 'guards' ? (r.guard?.fullName || 'Unknown') : r.label}</span>{tab === 'guards' && <div className="text-xs text-zinc-500">{r.guard?.email} · {r.guard?.role?.replace(/_/g, ' ')}</div>}</td>
                        <td className={tdCls}>{tab === 'guards' ? r.checkIns : r.count}</td>
                        {tab !== 'guards' && <><td className={tdCls}>{r.approved}</td><td className={tdCls}>{r.checkedIn}</td></>}
                        {tab === 'guards' && <td className={tdCls}>{r.checkOuts}</td>}
                      </tr>
                    ))}
                    {(tab === 'guards' ? data.guards : data[{ gates: 'gateReports', departments: 'deptReports' }[tab]] || []).length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-8 text-center text-sm text-zinc-500">No records in this range.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
      <Toast toast={toast} />
    </div>
  );
}
function ClockIcon(props) { return <span {...props}><svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" strokeLinecap="round" /></svg></span>; }
function XIcon(props) { return <span {...props}><svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" strokeLinecap="round" /></svg></span>; }

// ---------------- Subscription ----------------
export function SubscriptionPage() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmPlan, setConfirmPlan] = useState(null);
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    try { const { data: d } = await client.get('/companies/subscription'); setData(d.data); }
    catch (e) { show(apiErrorMessage(e), 'error'); }
  }, [show]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent('company:subscription_updated', load);

  const verifyOrder = useCallback(async (orderId, successMessage) => {
    setBusy(true);
    try {
      await client.post('/billing/verify-order', { orderId });
      show(successMessage || 'Payment verified. Your plan is now active.');
    } catch (e) {
      show(apiErrorMessage(e, 'Could not verify payment'), 'error');
    } finally {
      setBusy(false);
      load();
    }
  }, [load, show]);

  // Redirect-based Cashfree checkout returns to /app/subscription?cf_order_id=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const cfOrderId = params.get('cf_order_id');
    if (!cfOrderId) return;
    params.delete('cf_order_id');
    const qs = params.toString();
    window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`);
    verifyOrder(cfOrderId);
  }, [verifyOrder]);

  // Fetch a live prorated quote whenever the plan confirmation modal opens.
  useEffect(() => {
    if (!confirmPlan) { setQuote(null); setQuoteLoading(false); return undefined; }
    let cancelled = false;
    setQuote(null);
    setQuoteLoading(true);
    client.get('/billing/quote', {
      params: {
        planSlug: confirmPlan.plan.slug,
        billingCycle: confirmPlan.cycle,
        action: confirmPlan.action || 'change_plan',
      },
    })
      .then(({ data: res }) => { if (!cancelled) setQuote(res.data); })
      .catch((e) => { if (!cancelled) { setQuote(null); show(apiErrorMessage(e, 'Could not calculate payable amount'), 'error'); } })
      .finally(() => { if (!cancelled) setQuoteLoading(false); });
    return () => { cancelled = true; };
  }, [confirmPlan, show]);

  const change = async (plan, cycle, action = 'change_plan') => {
    setBusy(true);
    try {
      if (data?.cashfreeEnabled) {
        const { data: orderRes } = await client.post('/billing/checkout-order', { planSlug: plan.slug, billingCycle: cycle, action });
        const order = orderRes.data;
        if (order?.zeroPayable) {
          setConfirmPlan(null);
          show(`Switched to ${plan.planName}. Covered by remaining plan credit.`);
          await load();
          return;
        }
        const cashfree = await loadCashfree(order.cashfreeMode || data.cashfreeMode);
        const outcome = await cashfree.checkout({ paymentSessionId: order.paymentSessionId, redirectTarget: '_modal' });
        setConfirmPlan(null);
        if (outcome?.error) {
          show(outcome.error?.message || 'Payment was not completed.', 'error');
          return;
        }
        if (!outcome?.paymentDetails && !outcome?.redirect) {
          show('Checkout closed before payment was completed. No payment was taken.');
          return;
        }
        await verifyOrder(order.orderId, action === 'renew'
          ? `Renewed ${plan.planName} (${cycle}). Payment verified.`
          : `Switched to ${plan.planName} (${cycle}). Payment verified.`);
      } else {
        await client.post('/companies/subscription/change-plan', { planSlug: plan.slug, billingCycle: cycle });
        show(`Switched to ${plan.planName} (${cycle}). Entitlements updated immediately.`);
        setConfirmPlan(null);
        load();
      }
    } catch (e) { show(apiErrorMessage(e, 'Could not change plan'), 'error'); }
    finally { setBusy(false); }
  };

  const downloadInvoice = async (inv) => {
    try {
      const res = await client.get(`/billing/invoices/${inv._id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `EntryMate-${inv.invoiceNumber || inv._id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { show(apiErrorMessage(e, 'Could not download invoice'), 'error'); }
  };

  if (!data) return <Spinner label="Loading your subscription…" />;
  const sub = data.subscription;
  const pct = (used, limit) => (limit ? Math.min(100, Math.round((used / limit) * 100)) : 0);
  return (
    <div>
      <PageHeader title="Subscription" subtitle="Your plan, entitlements and billing history. Limits are enforced by the backend." />
      <div className="grid lg:grid-cols-3 gap-4">
        <Card className="p-5 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Current plan</p>
              <p className="mt-1 text-2xl font-bold text-zinc-900">{data.plan?.planName} <Badge status={sub?.subscriptionStatus === 'active' ? 'active' : sub?.subscriptionStatus} /></p>
              <p className="mt-1 text-sm text-zinc-500">{data.plan?.isCustom ? 'Custom Enterprise pricing' : `${IN_RUPEE(sub?.billingCycle === 'annual' ? data.plan?.annualPrice : data.plan?.monthlyPrice)} / ${sub?.billingCycle === 'annual' ? 'year' : 'month'} · ${sub?.billingCycle}`}</p>
            </div>
            <CreditCard className="h-8 w-8 text-zinc-600" />
          </div>
          <div className="mt-5 grid sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl bg-zinc-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-zinc-500">Start</p><p className="font-bold text-zinc-900 mt-0.5">{fmtDate(sub?.startDate)}</p></div>
            <div className="rounded-xl bg-zinc-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-zinc-500">Renews / ends</p><p className="font-bold text-zinc-900 mt-0.5">{fmtDate(sub?.endDate)}</p></div>
            <div className="rounded-xl bg-zinc-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-zinc-500">Payment</p><p className="font-bold text-zinc-900 mt-0.5 capitalize">{sub?.paymentStatus}</p></div>
          </div>
          {data.expired && <p className="mt-3 rounded-md bg-red-50 border border-red-200 px-4 py-3 text-[13px] font-medium text-[#991B1B]">Subscription expired — renew to keep operating gates active.</p>}
          {!data.plan?.isCustom && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" loading={busy} onClick={() => setConfirmPlan({ plan: data.plan, cycle: 'monthly', action: 'renew' })}>Renew Monthly</Button>
              <Button variant="dark" loading={busy} onClick={() => setConfirmPlan({ plan: data.plan, cycle: 'annual', action: 'renew' })}>Renew Annual</Button>
            </div>
          )}
          <div className="mt-6 space-y-4">
            {[
              ['Gates', data.usage.activeGates, data.limits.gates],
              ['Staff', data.usage.staff, data.limits.staff],
              ['Security staff', data.usage.guards, data.limits.guards],
            ].map(([label, used, limit]) => (
              <div key={label}>
                <div className="flex justify-between text-[13px]"><span className="font-medium text-[#243B5A]">{label}</span><span className="font-mono text-[#52647A]">{used} / {limit >= 1000 ? 'Custom' : limit}</span></div>
                <div className="mt-1.5 h-2 rounded-full bg-[#F3F6F9] border border-[#DCE5EE] overflow-hidden"><div className="h-full rounded-full bg-[#243B5A]" style={{ width: `${pct(used, limit)}%` }} /></div>
              </div>
            ))}
          </div>
          <p className="mt-4 text-xs text-zinc-500">Includes 1 active office workspace. Downgrading never deletes gates or history.</p>
        </Card>
        <Card className="p-5">
          <h3 className="font-bold text-zinc-900">Billing history</h3>
          <div className="mt-3 space-y-2.5">
            {(data.invoices || []).length ? data.invoices.map((inv) => (
              <div key={inv._id} className="flex items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3.5 py-2.5 text-sm">
                <span>
                  <b>{IN_RUPEE(inv.totalAmount || inv.amount)}</b>
                  {inv.invoiceNumber && <span className="ml-1.5 font-mono text-[11px] text-zinc-500">{inv.invoiceNumber}</span>}
                  <span className="block text-xs text-zinc-500">{fmtDateTime(inv.createdAt)}</span>
                </span>
                <span className="flex items-center gap-2">
                  {inv.status === 'paid' && (
                    <Button variant="secondary" className="px-2.5 py-1.5 text-xs" onClick={() => downloadInvoice(inv)}>
                      <Download className="h-3.5 w-3.5" /> PDF
                    </Button>
                  )}
                  <Badge status={inv.status === 'paid' ? 'approved' : inv.status === 'pending' ? 'pending_approval' : 'rejected'}>{inv.status}</Badge>
                </span>
              </div>
            )) : <p className="text-sm text-zinc-500">No invoices yet.</p>}
          </div>
        </Card>
      </div>

      {(!data.cashfreeEnabled || data.plan?.isCustom) && <CompanyRenewalRequests />}
      <h3 className="mt-8 mb-3 text-lg font-bold text-zinc-900">Available plans</h3>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {(data.plans || []).map((p) => {
          const current = data.plan?._id === p._id;
          return (
            <Card key={p._id} className={`p-5 flex flex-col ${current ? 'border-[#243B5A] ring-1 ring-[#243B5A]' : ''}`}>
              <p className="font-semibold text-[#243B5A]">{p.planName} {current && <span className="ml-1 rounded bg-[#243B5A] px-2 py-0.5 font-mono text-[10px] font-medium text-white align-middle">CURRENT</span>}</p>
              <p className="mt-2 text-2xl font-bold">{p.isCustom ? 'Custom' : IN_RUPEE(p.monthlyPrice)}<span className="text-sm font-medium text-zinc-500">{p.isCustom ? '' : '/mo'}</span></p>
              <ul className="mt-3 space-y-1.5 text-sm text-zinc-600 flex-1">
                <li>{p.gateLimit >= 500 ? 'Custom gates' : `${p.gateLimit} gates`} · {p.staffLimit >= 5000 ? 'Custom staff' : `${p.staffLimit} staff`}</li>
                {(p.features || []).slice(0, 4).map((f) => <li key={f} className="flex gap-1.5"><CheckCircle2 className="h-4 w-4 text-zinc-900 shrink-0 mt-0.5" />{f}</li>)}
              </ul>
              {!current ? (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <Button variant="secondary" loading={busy} onClick={() => setConfirmPlan({ plan: p, cycle: 'monthly' })}>Monthly</Button>
                  <Button variant="dark" loading={busy} onClick={() => setConfirmPlan({ plan: p, cycle: 'annual' })}>Annual</Button>
                </div>
              ) : <p className="mt-4 text-center text-xs font-semibold text-zinc-900">You’re on this plan</p>}
            </Card>
          );
        })}
      </div>
      <Modal
        open={!!confirmPlan}
        onClose={() => { if (!busy) setConfirmPlan(null); }}
        title={confirmPlan?.action === 'renew' ? `Renew ${confirmPlan?.plan.planName} (${confirmPlan?.cycle})?` : `Switch to ${confirmPlan?.plan.planName}?`}
      >
        {quoteLoading || !quote ? (
          <Spinner label="Calculating payable amount…" />
        ) : (
          <div className="space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between text-[#52647A]">
              <span>Plan price</span>
              <span className="font-mono text-[#243B5A]">{IN_RUPEE(quote.planPrice)}</span>
            </div>
            {quote.creditApplied > 0 && (
              <>
                <div className="flex items-center justify-between text-emerald-700">
                  <span>Unused plan credit</span>
                  <span className="font-mono">- {IN_RUPEE(quote.creditApplied)}</span>
                </div>
                {quote.creditNote && <p className="text-xs text-[#52647A]">{quote.creditNote}</p>}
              </>
            )}
            <div className="flex items-center justify-between border-t border-[#DCE5EE] pt-2.5 text-[#52647A]">
              <span>Net subtotal</span>
              <span className="font-mono text-[#243B5A]">{IN_RUPEE(quote.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-[#52647A]">
              <span>GST ({quote.gstRate}%)</span>
              <span className="font-mono text-[#243B5A]">{IN_RUPEE(quote.gstAmount)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-[#DCE5EE] pt-2.5 text-base font-semibold text-[#243B5A]">
              <span>Total payable</span>
              <span className="font-mono">{IN_RUPEE(quote.totalAmount)}</span>
            </div>
            {quote.totalAmount <= 0 && (
              <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                Covered fully by your remaining plan credit — no payment needed.
              </p>
            )}
            {quote.downgradeBlockers?.length > 0 && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-[#991B1B]">
                <p className="font-semibold">This plan cannot be activated until you reduce your active usage:</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  {quote.downgradeBlockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs text-[#52647A]">
              New limits: {confirmPlan?.plan?.gateLimit} gate(s), {confirmPlan?.plan?.staffLimit} staff.{' '}
              {quote.downgradeBlockers?.length > 0
                ? 'Reduce active usage first, then try switching again.'
                : data.cashfreeEnabled && quote.totalAmount > 0
                  ? 'You will be taken to Cashfree secure checkout; your plan activates after payment verification.'
                  : quote.totalAmount <= 0
                    ? 'Your plan will switch immediately.'
                    : 'In development without Cashfree keys, the plan updates immediately.'}
            </p>
          </div>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmPlan(null)} disabled={busy}>Cancel</Button>
          <Button
            loading={busy}
            disabled={quoteLoading || !quote || (quote.downgradeBlockers?.length > 0)}
            onClick={() => confirmPlan && change(confirmPlan.plan, confirmPlan.cycle, confirmPlan.action || 'change_plan')}
          >
            {quote && quote.totalAmount <= 0
              ? (confirmPlan?.action === 'renew' ? 'Renew plan' : 'Apply credit & switch')
              : (confirmPlan?.action === 'renew' ? 'Renew plan' : 'Pay & switch')}
          </Button>
        </div>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

// ---------------- Office & Company Settings ----------------
export function CompanySettingsPage() {
  const { company, setCompany } = useAuth();
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState(null);
  const [mailOpen, setMailOpen] = useState(false);
  const [mailLogs, setMailLogs] = useState(null);
  const [mailFilter, setMailFilter] = useState('');
  const [mailBusyId, setMailBusyId] = useState('');
  const { toast, show } = useToast();

  useEffect(() => {
    if (company) setForm({
      companyName: company.companyName || '', phone: phoneDigits(company.phone || ''), email: company.email || '',
      address: company.address || '', city: company.city || '', state: company.state || '', postalCode: company.postalCode || '', gstin: company.gstin || '', timezone: company.timezone || 'Asia/Kolkata',
      settings: { passValidityHours: 12, otpExpiryMinutes: 30, strictGateOnly: true, allowAlternateGates: false, supervisorCanAuthorizeAlternate: false, walkInAutoApprove: false, employeesCanInvite: true, dataRetentionDays: 365, ...(company.settings || {}) },
    });
  }, [company]);

  if (!form) return <Spinner />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setSetting = (k) => (e) => setForm({ ...form, settings: { ...form.settings, [k]: e.target.type === 'checkbox' ? e.target.checked : Number(e.target.value) } });

  const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  const save = async (e) => {
    e.preventDefault();
    if (!form.companyName.trim()) { show('Please enter the company / office name', 'error'); return; }
    if (form.companyName.trim().length < 2) { show('Company name must be at least 2 characters', 'error'); return; }
    if (form.email && !isValidEmail(form.email)) { show('Enter a valid email address', 'error'); return; }
    if (!isValidIndianPhone(form.phone)) { show('Enter a valid 10-digit mobile number', 'error'); return; }
    if (form.postalCode && !/^\d{6}$/.test(form.postalCode)) { show('Postal code must be a 6-digit PIN code', 'error'); return; }
    if (form.gstin && !GSTIN_RE.test(form.gstin.toUpperCase())) { show('Enter a valid 15-character GSTIN (e.g. 24ABCDE1234F1Z5)', 'error'); return; }
    const s = form.settings || {};
    if (!Number.isFinite(s.otpExpiryMinutes) || s.otpExpiryMinutes < 1 || s.otpExpiryMinutes > 1440) { show('OTP validity must be between 1 and 1440 minutes', 'error'); return; }
    if (!Number.isFinite(s.passValidityHours) || s.passValidityHours < 1 || s.passValidityHours > 720) { show('Pass validity must be between 1 and 720 hours', 'error'); return; }
    if (!Number.isFinite(s.dataRetentionDays) || s.dataRetentionDays < 30) { show('Data retention must be at least 30 days', 'error'); return; }
    setBusy(true);
    try {
      const payload = { ...form, phone: `+91${phoneDigits(form.phone)}`, gstin: (form.gstin || '').toUpperCase() };
      const { data } = await client.patch('/companies/me', payload);
      setCompany(data.data); show('Office & company settings saved');
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const loadAudit = async () => {
    setAuditOpen(true);
    try { const { data } = await client.get('/companies/audit-logs?limit=50'); setAuditLogs(data.data); }
    catch (e) { show(apiErrorMessage(e), 'error'); setAuditLogs([]); }
  };
  const loadMailLogs = async (status = mailFilter) => {
    setMailOpen(true);
    try {
      const { data } = await client.get('/companies/notifications', { params: { limit: 50, ...(status ? { deliveryStatus: status } : {}) } });
      setMailLogs(data.data || []);
    } catch (e) { show(apiErrorMessage(e), 'error'); setMailLogs([]); }
  };
  const retryMail = async (id) => {
    setMailBusyId(id);
    try {
      await client.post(`/companies/notifications/${id}/retry`);
      show('Email retried');
      await loadMailLogs();
    } catch (e) { show(apiErrorMessage(e, 'Retry failed'), 'error'); }
    finally { setMailBusyId(''); }
  };

  const Toggle = ({ k, label, hint }) => (
    <label className="flex items-start justify-between gap-4 rounded-xl border border-zinc-200 px-4 py-3.5 cursor-pointer hover:bg-zinc-100">
      <span><span className="block text-sm font-semibold text-zinc-900">{label}</span>{hint && <span className="block text-xs text-zinc-500 mt-0.5">{hint}</span>}</span>
      <input type="checkbox" checked={!!form.settings[k]} onChange={setSetting(k)} className="mt-1 h-4 w-4 shrink-0 accent-[#243B5A]" />
    </label>
  );

  return (
    <div className="max-w-4xl">
      <PageHeader title="Office & Company Settings" subtitle="Office profile, pass & OTP policy, gate rules and notifications." actions={<div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => loadMailLogs()}><Eye className="h-4 w-4" /> Email Delivery Log</Button><Button variant="secondary" onClick={loadAudit}><Eye className="h-4 w-4" /> View Audit Log</Button></div>} />
      <form onSubmit={save} noValidate className="space-y-4">
        <Card className="p-5 sm:p-6">
          <h3 className="font-bold text-zinc-900 flex items-center gap-2"><Building2 className="h-5 w-5 text-zinc-900" /> Company &amp; office profile</h3>
          <div className="mt-4 grid sm:grid-cols-2 gap-4">
            <Field label="Company / Office name" required><Input required value={form.companyName} onChange={set('companyName')} /></Field>
            <Field label="Timezone"><Input value={form.timezone} onChange={set('timezone')} /></Field>
            <Field label="Email"><Input type="email" value={form.email} onChange={set('email')} /></Field>
            <Field label="Phone" required><PhoneInput required value={form.phone} onChange={set('phone')} /></Field>
            <div className="sm:col-span-2"><Field label="Office address"><Textarea value={form.address} onChange={set('address')} rows={2} /></Field></div>
            <Field label="City"><Input value={form.city} onChange={set('city')} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="State"><Input value={form.state} onChange={set('state')} /></Field>
              <Field label="Postal code" hint="6-digit PIN">
                <Input value={form.postalCode} inputMode="numeric" maxLength={6} onChange={(e) => setForm({ ...form, postalCode: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
                {form.postalCode && !/^\d{6}$/.test(form.postalCode) && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Postal code must be a 6-digit PIN code</span>}
              </Field>
            </div>
            <Field label="GSTIN (optional)" hint="Printed on your GST tax invoices — 15 characters">
              <Input value={form.gstin} maxLength={15} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15) })} placeholder="e.g. 24ABCDE1234F1Z5" />
              {form.gstin && !GSTIN_RE.test(form.gstin.toUpperCase()) && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Enter a valid 15-character GSTIN (e.g. 24ABCDE1234F1Z5)</span>}
            </Field>
          </div>
        </Card>

        <Card className="p-5 sm:p-6">
          <h3 className="font-bold text-zinc-900 flex items-center gap-2"><KeyRound className="h-5 w-5 text-zinc-900" /> Gate pass &amp; OTP policy</h3>
          <div className="mt-4 grid sm:grid-cols-3 gap-4">
            <Field label="OTP validity (minutes)" hint="1–1440">
              <Input type="number" min="1" max="1440" value={form.settings.otpExpiryMinutes} onChange={setSetting('otpExpiryMinutes')} />
              {(!Number.isFinite(form.settings.otpExpiryMinutes) || form.settings.otpExpiryMinutes < 1 || form.settings.otpExpiryMinutes > 1440) && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">OTP validity must be between 1 and 1440 minutes</span>}
            </Field>
            <Field label="Pass validity (hours)" hint="1–720">
              <Input type="number" min="1" max="720" value={form.settings.passValidityHours} onChange={setSetting('passValidityHours')} />
              {(!Number.isFinite(form.settings.passValidityHours) || form.settings.passValidityHours < 1 || form.settings.passValidityHours > 720) && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Pass validity must be between 1 and 720 hours</span>}
            </Field>
            <Field label="Data retention (days)" hint="Minimum 30">
              <Input type="number" min="30" value={form.settings.dataRetentionDays} onChange={setSetting('dataRetentionDays')} />
              {(!Number.isFinite(form.settings.dataRetentionDays) || form.settings.dataRetentionDays < 30) && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Data retention must be at least 30 days</span>}
            </Field>
          </div>
          <p className="mt-2 text-xs text-zinc-500">OTP is sent at approval time. If a visitor arrives after the OTP expires, a host/HR can reissue a fresh pass from Visitors — the old OTP stops working.</p>
        </Card>

        <Card className="p-5 sm:p-6">
          <h3 className="font-bold text-zinc-900 flex items-center gap-2"><SettingsIcon className="h-5 w-5 text-zinc-900" /> Access &amp; approval rules</h3>
          <div className="mt-4 space-y-2.5">
            <Toggle k="strictGateOnly" label="Strict gate only (recommended)" hint="Visitors can only enter through the gate on their pass. Other gates reject the pass." />
            <Toggle k="allowAlternateGates" label="Allow alternate gates" hint="When enabled with strict off, guards may admit at another active gate of the office. (Gate mismatch is still logged.)" />
            <Toggle k="supervisorCanAuthorizeAlternate" label="Supervisors may authorize alternate entry" hint="Security supervisors can override gate assignment in exceptional cases (audited)." />
            <Toggle k="employeesCanInvite" label="Employees can invite visitors" hint="When off, only HR / Managers / Company Admin can create invitations and links." />
            <Toggle k="walkInAutoApprove" label="Auto-approve walk-ins" hint="Walk-ins are checked in immediately without host approval. Leave OFF unless your policy allows it." />
          </div>
        </Card>

        <div className="flex justify-end"><Button type="submit" loading={busy}><CheckCircle2 className="h-4 w-4" /> Save settings</Button></div>
      </form>

      <Modal open={auditOpen} onClose={() => setAuditOpen(false)} title="Company Audit Log" wide>
        {auditLogs === null ? <Spinner /> : auditLogs.length === 0 ? <p className="text-sm text-zinc-500 text-center py-8">No audit entries yet.</p> : (
          <div className="divide-y divide-zinc-200 max-h-[60vh] overflow-y-auto">
            {auditLogs.map((a) => (
              <div key={a._id} className="py-3 text-sm flex flex-wrap gap-2 justify-between">
                <span><b className="text-zinc-900">{a.action}</b> <span className="text-zinc-500">· {a.resourceType}</span><span className="block text-xs text-zinc-500">{a.userId?.fullName || 'System'} ({a.userId?.role?.replace(/_/g, ' ') || '—'}) · {fmtDateTime(a.timestamp)}</span></span>
                {a.metadata && Object.keys(a.metadata).length > 0 && <span className="font-mono text-[11px] text-zinc-500">{JSON.stringify(a.metadata).slice(0, 90)}</span>}
              </div>
            ))}
          </div>
        )}
      </Modal>
      <Modal open={mailOpen} onClose={() => setMailOpen(false)} title="Email Delivery Log" wide>
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Filter by status">
              <Select value={mailFilter} onChange={(e) => { setMailFilter(e.target.value); loadMailLogs(e.target.value); }}>
                <option value="">All</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
                <option value="logged">Logged</option>
              </Select>
            </Field>
            <Button variant="secondary" onClick={() => loadMailLogs()}>Refresh</Button>
          </div>
          {mailLogs === null ? <Spinner /> : mailLogs.length === 0 ? <p className="text-sm text-zinc-500 text-center py-8">No email notifications yet.</p> : (
            <div className="divide-y divide-zinc-200 max-h-[60vh] overflow-y-auto">
              {mailLogs.map((n) => (
                <div key={n._id} className="py-3 text-sm flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 break-all">{n.subject || '(no subject)'}</p>
                    <p className="text-xs text-zinc-500">To {n.recipient} · {n.notificationType || n.type || 'email'} · {fmtDateTime(n.createdAt || n.sentAt)}</p>
                    <p className="text-xs text-zinc-500">Status: <span className={n.deliveryStatus === 'failed' ? 'font-semibold text-red-700' : 'font-semibold text-zinc-800'}>{n.deliveryStatus || 'logged'}</span> · Retries: {n.retryCount || 0}{n.error ? ` · ${n.error}` : ''}</p>
                  </div>
                  {['failed', 'logged'].includes(n.deliveryStatus) && (
                    <Button variant="secondary" loading={mailBusyId === n._id} onClick={() => retryMail(n._id)}>Retry</Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

// ---------------- Audit Logs ----------------
export function CompanyAuditLogsPage() {
  const [items, setItems] = useState(null);
  const { toast, show } = useToast();

  const load = useCallback(async () => {
    try {
      const { data } = await client.get('/companies/audit-logs', { params: { limit: 100 } });
      setItems(data.data || []);
    } catch (e) {
      show(apiErrorMessage(e, 'Could not load audit logs'), 'error');
      setItems([]);
    }
  }, [show]);

  useEffect(() => { load(); }, [load]);

  return (
    <div>
      <PageHeader title="Audit Logs" subtitle="Company-wide activity log across gates, visitors and staff." />
      <Card>
        {items === null ? <Spinner /> : items.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No audit entries yet" message="User changes, gate check-ins and approvals appear here." />
        ) : (
          <div className="divide-y divide-zinc-200">
            {items.map((a) => (
              <div key={a._id} className="flex flex-wrap justify-between gap-2 px-5 py-3.5 text-sm">
                <span>
                  <b className="text-zinc-900">{a.action}</b>{' '}
                  <span className="text-zinc-500">· {a.resourceType}</span>
                  <span className="block text-xs text-zinc-500">{a.userId?.fullName || 'System'} ({a.userId?.role?.replace(/_/g, ' ') || '—'}) · {fmtDateTime(a.timestamp)}</span>
                </span>
                <span className="font-mono text-[11px] text-zinc-500">{a.resourceId?.slice(0, 24)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Toast toast={toast} />
    </div>
  );
}
