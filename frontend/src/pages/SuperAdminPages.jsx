import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Users, MapPin, DoorOpen, CreditCard, IndianRupee, Search, Plus, Pencil, Power, Eye, RefreshCw, Wallet, ClipboardList, Settings as SettingsIcon, Mail, ShieldCheck, Download } from 'lucide-react';
import client, { apiErrorMessage } from '../api/client';
import { useSocketEvent } from '../context/SocketContext';
import { PlatformRenewalRequests } from '../components/RenewalRequests';
import PlatformDashboard from '../components/PlatformDashboard';
import { Badge, Button, Card, ConfirmModal, EmptyState, Field, Input, Modal, PageHeader, PhoneInput, Select, Spinner, StatCard, TableSkeleton, TableWrap, Textarea, Toast, isValidEmail, isValidIndianPhone, phoneDigits, tdCls, thCls, useToast } from '../components/ui';
import { IN_RUPEE, fmtDate, fmtDateTime, statusLabel } from '../utils/format';
import { useDebounce } from '../utils/useDebounce';

export function SuperDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try { setData((await client.get('/admin/dashboard')).data.data); setError(''); }
    catch (e) { setError(apiErrorMessage(e, 'Could not load platform overview')); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['admin:renewal_requested', 'admin:renewal_reviewed', 'admin:subscription_updated'], load);
  return <PlatformDashboard data={data} error={error} loading={loading} onRefresh={load} />;
}

export function SuperCompaniesPage() {
  const [items, setItems] = useState(null);
  const [plans, setPlans] = useState([]);
  const [search, setSearch] = useState(''); const [status, setStatus] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [selected, setSelected] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const emptyCreate = {
    companyName: '', companyEmail: '', phone: '', city: '', address: '', planSlug: 'starter', subscriptionStatus: 'trial',
    adminName: '', adminEmail: '', adminPhone: '', password: '',
  };
  const [createForm, setCreateForm] = useState(emptyCreate);
  const [editForm, setEditForm] = useState({ companyName: '', email: '', phone: '', city: '', address: '', state: '', postalCode: '' });
  const { toast, show } = useToast();

  const load = useCallback(async () => {
    try {
      const params = { limit: 50 }; if (debouncedSearch) params.search = debouncedSearch; if (status) params.status = status;
      const [{ data }, planRes] = await Promise.all([
        client.get('/admin/companies', { params }),
        client.get('/admin/plans').catch(() => ({ data: { data: [] } })),
      ]);
      setItems(data.data);
      setPlans(planRes.data.data || []);
    } catch (e) { show(apiErrorMessage(e), 'error'); setItems([]); }
  }, [debouncedSearch, status, show]);
  useEffect(() => { load(); }, [load]);

  const view = async (id) => {
    try { const { data } = await client.get(`/admin/companies/${id}`); setSelected(data.data); }
    catch (e) { show(apiErrorMessage(e), 'error'); }
  };
  const createCompany = async (e) => {
    e.preventDefault();
    if (!createForm.companyName.trim()) { show('Please enter the company name', 'error'); return; }
    if (createForm.companyName.trim().length < 2) { show('Company name must be at least 2 characters', 'error'); return; }
    if (!createForm.companyEmail.trim()) { show('Please enter the company email', 'error'); return; }
    if (!isValidEmail(createForm.companyEmail)) { show('Enter a valid email address for the company email', 'error'); return; }
    if (!createForm.adminName.trim()) { show('Please enter the owner full name', 'error'); return; }
    if (!createForm.adminEmail.trim()) { show('Please enter the owner work email', 'error'); return; }
    if (!isValidEmail(createForm.adminEmail)) { show('Enter a valid email address for the owner email', 'error'); return; }
    if (!createForm.password) { show('Please enter an initial password', 'error'); return; }
    if (!isValidIndianPhone(createForm.phone)) { show('Company phone: Enter a valid 10-digit mobile number', 'error'); return; }
    if (!isValidIndianPhone(createForm.adminPhone)) { show('Owner phone: Enter a valid 10-digit mobile number', 'error'); return; }
    if (createForm.password.length < 8) { show('Password must be at least 8 characters', 'error'); return; }
    setBusy(true);
    try {
      await client.post('/admin/companies', { ...createForm, phone: `+91${phoneDigits(createForm.phone)}`, adminPhone: `+91${phoneDigits(createForm.adminPhone)}` });
      show(`Company & office "${createForm.companyName}" created and owner invitation sent.`);
      setCreateOpen(false);
      setCreateForm(emptyCreate);
      load();
    } catch (err) { show(apiErrorMessage(err, 'Could not create company'), 'error'); }
    finally { setBusy(false); }
  };
  const saveEdit = async (e) => {
    e.preventDefault(); if (!editTarget) return;
    if (!editForm.companyName.trim()) { show('Please enter the company name', 'error'); return; }
    if (!editForm.email.trim()) { show('Please enter the company email', 'error'); return; }
    if (!isValidEmail(editForm.email)) { show('Enter a valid email address', 'error'); return; }
    if (!isValidIndianPhone(editForm.phone)) { show('Enter a valid 10-digit mobile number', 'error'); return; }
    setBusy(true);
    try {
      await client.patch(`/admin/companies/${editTarget._id}`, { ...editForm, phone: `+91${phoneDigits(editForm.phone)}` });
      show('Company updated');
      setEditTarget(null);
      load();
      if (selected?.company._id === editTarget._id) view(editTarget._id);
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const toggle = async () => {
    if (!toggleTarget) return; setBusy(true);
    const next = toggleTarget.status === 'active' ? 'suspended' : 'active';
    try { await client.patch(`/admin/companies/${toggleTarget._id}/status`, { status: next }); show(`${toggleTarget.companyName} ${next}`); setToggleTarget(null); load(); if (selected) view(toggleTarget._id); }
    catch (e) { show(apiErrorMessage(e), 'error'); }
    finally { setBusy(false); }
  };

  const setCF = (k) => (e) => setCreateForm({ ...createForm, [k]: e.target.value });
  const setEF = (k) => (e) => setEditForm({ ...editForm, [k]: e.target.value });

  return (
    <div>
      <PageHeader
        title="Companies"
        subtitle="Create and manage company workspaces, their active office and subscriptions."
        actions={<Button onClick={() => { setCreateForm(emptyCreate); setCreateOpen(true); }}><Plus className="h-4 w-4" /> Create Company</Button>}
      />
      <Card className="p-4 mb-4 grid sm:grid-cols-[1fr_220px] gap-3">
        <div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" /><Input placeholder="Search companies…" value={search} onChange={(e) => setSearch(e.target.value)} className="!pl-9" /></div>
        <Select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option></Select>
      </Card>
      <Card>
        {items === null ? <TableSkeleton rows={6} cols={7} /> : items.length === 0 ? <EmptyState icon={Building2} title="No companies found" message="Create the first company workspace to onboard an owner." action={<Button onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4" /> Create Company</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr><th className={thCls}>Company</th><th className={thCls}>Plan</th><th className={thCls}>Subscription</th><th className={thCls}>City</th><th className={thCls}>Status</th><th className={thCls}>Joined</th><th className={thCls}>Actions</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {items.map((c) => (
                  <tr key={c._id} className="hover:bg-zinc-100/70">
                    <td className={tdCls}><span className="font-semibold text-zinc-900 block">{c.companyName}</span><span className="text-xs text-zinc-500">{c.companyCode} · {c.email}</span></td>
                    <td className={tdCls}>{c.subscription?.planId?.planName || '—'}</td>
                    <td className={tdCls}>{c.subscription ? <Badge status={c.subscription.subscriptionStatus}>{statusLabel(c.subscription.subscriptionStatus)} · ends {fmtDate(c.subscription.endDate)}</Badge> : '—'}</td>
                    <td className={tdCls}>{c.city || 'India'}</td>
                    <td className={tdCls}><Badge status={c.status} /></td>
                    <td className={tdCls}>{fmtDate(c.createdAt)}</td>
                    <td className={tdCls}>
                      <div className="flex gap-1.5">
                        <button onClick={() => view(c._id)} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9] transition-colors" title="View company"><Eye className="h-3.5 w-3.5" /></button>
                        <button onClick={() => { setEditTarget(c); setEditForm({ companyName: c.companyName || '', email: c.email || '', phone: phoneDigits(c.phone || ''), city: c.city || '', address: c.address || '', state: c.state || '', postalCode: c.postalCode || '' }); }} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9] transition-colors" title="Edit company"><Pencil className="h-3.5 w-3.5" /></button>
                        <button onClick={() => setToggleTarget(c)} className={`rounded-md border border-[#DCE5EE] bg-white p-1.5 transition-colors ${c.status === 'active' ? 'text-[#991B1B] hover:bg-red-50' : 'text-[#243B5A] hover:bg-[#F3F6F9]'}`} title={c.status === 'active' ? 'Suspend company' : 'Reactivate company'}><Power className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Company & Office Workspace" wide>
        <form onSubmit={createCompany} noValidate className="space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-500 mb-3">Company &amp; office details</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Company name" required><Input required value={createForm.companyName} onChange={setCF('companyName')} placeholder="ABC Technologies" /></Field>
              <Field label="Company email" required><Input type="email" required value={createForm.companyEmail} onChange={setCF('companyEmail')} placeholder="admin@abctech.in" /></Field>
              <Field label="City"><Input value={createForm.city} onChange={setCF('city')} placeholder="Surat" /></Field>
              <Field label="Phone" required><PhoneInput required value={createForm.phone} onChange={setCF('phone')} /></Field>
              <div className="sm:col-span-2"><Field label="Office address"><Input value={createForm.address} onChange={setCF('address')} placeholder="C-501, Millennium Business Hub, Ring Road" /></Field></div>
              <Field label="Subscription plan">
                <Select value={createForm.planSlug} onChange={setCF('planSlug')}>
                  {plans.filter((p) => p.isActive).map((p) => (
                    <option key={p._id} value={p.slug}>{p.planName} — {p.gateLimit} gate(s), {p.staffLimit} staff{p.isCustom ? ' (custom)' : ` · ${IN_RUPEE(p.monthlyPrice)}/mo`}</option>
                  ))}
                  {!plans.length && <option value="starter">Starter</option>}
                </Select>
              </Field>
              <Field label="Initial status">
                <Select value={createForm.subscriptionStatus} onChange={setCF('subscriptionStatus')}>
                  <option value="trial">Trial (1 month free)</option>
                  <option value="active">Active (paid)</option>
                </Select>
              </Field>
            </div>
          </div>
          <div className="border-t border-zinc-200 pt-4">
            <p className="text-xs font-bold uppercase tracking-wide text-zinc-500 mb-3">Company Owner / Admin details</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Full name" required><Input required value={createForm.adminName} onChange={setCF('adminName')} placeholder="John Doe" /></Field>
              <Field label="Work email" required><Input type="email" required value={createForm.adminEmail} onChange={setCF('adminEmail')} placeholder="john@abctech.in" /></Field>
              <Field label="Phone" required><PhoneInput required value={createForm.adminPhone} onChange={setCF('adminPhone')} /></Field>
              <Field label="Initial password" required hint="Min 8 chars — activation link is emailed (password is never emailed)"><Input type="password" required minLength={8} value={createForm.password} onChange={setCF('password')} placeholder="••••••••" autoComplete="new-password" /></Field>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Create Company</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title={`Edit — ${editTarget?.companyName}`}>
        <form onSubmit={saveEdit} noValidate className="space-y-3">
          <Field label="Company name" required><Input required value={editForm.companyName} onChange={setEF('companyName')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Company email" required><Input type="email" required value={editForm.email} onChange={setEF('email')} /></Field>
            <Field label="Phone" required><PhoneInput required value={editForm.phone} onChange={setEF('phone')} /></Field>
            <Field label="City"><Input value={editForm.city} onChange={setEF('city')} /></Field>
            <Field label="State"><Input value={editForm.state} onChange={setEF('state')} /></Field>
          </div>
          <Field label="Address"><Textarea value={editForm.address} onChange={setEF('address')} rows={2} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button type="submit" loading={busy}>Save changes</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.company.companyName} wide>
        {selected && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={selected.company.status} />
              <span className="text-zinc-500">{selected.company.companyCode} · {selected.company.email} · {selected.company.phone}</span>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="rounded-xl bg-zinc-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-zinc-500">Plan</p><p className="font-bold mt-0.5">{selected.subscription?.planId?.planName || '—'}</p><p className="text-xs text-zinc-500">{selected.subscription?.subscriptionStatus?.replace(/_/g, ' ')} · {selected.subscription?.billingCycle}</p></div>
              <div className="rounded-xl bg-zinc-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-zinc-500">Limits (snapshot)</p><p className="font-bold mt-0.5">{selected.subscription?.gateLimitSnapshot ?? '—'} gates · {selected.subscription?.userLimitSnapshot ?? '—'} staff</p></div>
              <div className="rounded-xl bg-zinc-50 p-3.5"><p className="text-[11px] font-semibold uppercase text-zinc-500">Ends</p><p className="font-bold mt-0.5">{fmtDate(selected.subscription?.endDate)}</p><p className="text-xs text-zinc-500">{selected.subscription?.paymentStatus}</p></div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <h4 className="font-semibold text-[#243B5A] mb-2">Gates ({selected.gates.length})</h4>
                {selected.gates.map((g) => (
                  <p key={g._id} className="flex justify-between py-1.5 border-b border-[#DCE5EE]">
                    <span>{g.gateName} <span className="font-mono text-xs text-[#52647A]">{g.gateId}</span></span>
                    <Badge status={g.status} />
                  </p>
                ))}
                {!selected.gates.length && <p className="text-[#52647A]">None</p>}
              </div>
              <div><h4 className="font-semibold text-[#243B5A] mb-2">Users ({selected.users.length})</h4><div className="max-h-44 overflow-y-auto">{selected.users.map((u) => <p key={u._id} className="py-1.5 border-b border-[#DCE5EE]"><span className="font-medium text-[#243B5A]">{u.fullName}</span> <span className="text-xs text-[#52647A]">· {u.role.replace(/_/g, ' ')} · {u.email}</span></p>)}</div></div>
            </div>
            <div><h4 className="font-semibold text-[#243B5A] mb-2">Recent visitors</h4>{selected.recentVisitors.map((v) => <p key={v._id} className="flex justify-between py-1.5 border-b border-[#DCE5EE]"><span>{v.visitorId?.fullName} <span className="font-mono text-xs text-[#52647A]">{v.referenceId}</span></span><Badge status={v.approvalStatus} /></p>)}{!selected.recentVisitors.length && <p className="text-[#52647A]">None</p>}</div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
              <Button variant={selected.company.status === 'active' ? 'danger' : 'primary'} onClick={() => { setToggleTarget(selected.company); }}>{selected.company.status === 'active' ? 'Suspend company' : 'Reactivate company'}</Button>
            </div>
          </div>
        )}
      </Modal>
      <ConfirmModal open={!!toggleTarget} onClose={() => setToggleTarget(null)} onConfirm={toggle} loading={busy} danger={toggleTarget?.status === 'active'} title={toggleTarget?.status === 'active' ? 'Suspend this company?' : 'Reactivate this company?'} message={toggleTarget?.status === 'active' ? `All users at ${toggleTarget?.companyName} will immediately lose access. Their data is retained.` : `${toggleTarget?.companyName} users will be able to log in again.`} confirmLabel={toggleTarget?.status === 'active' ? 'Suspend company' : 'Reactivate'} />
      <Toast toast={toast} />
    </div>
  );
}

export function SuperPlansPage() {
  const [plans, setPlans] = useState(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const empty = { planName: '', monthlyPrice: 999, annualPrice: 9990, locationLimit: 1, gateLimit: 2, staffLimit: 10, guardLimit: 5, features: 'Visitor pre-registration, OTP & QR verification', isActive: true, isCustom: false };
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => { try { const { data } = await client.get('/admin/plans'); setPlans(data.data); } catch (e) { show(apiErrorMessage(e), 'error'); setPlans([]); } }, [show]);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : ['monthlyPrice', 'annualPrice', 'locationLimit', 'gateLimit', 'staffLimit', 'guardLimit'].includes(k) ? Number(e.target.value) : e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    const payload = { ...form, features: form.features.split(',').map((s) => s.trim()).filter(Boolean) };
    try {
      if (editing) { await client.patch(`/admin/plans/${editing._id}`, payload); show('Plan updated. Existing subscriptions keep their snapshot limits until reassigned.'); }
      else { await client.post('/admin/plans', payload); show('Plan created'); }
      setOpen(false); setEditing(null); setForm(empty); load();
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  return (
    <div>
      <PageHeader title="Plans & Pricing" subtitle="All subscription values come from the database — nothing is hardcoded in the frontend." actions={<Button onClick={() => { setEditing(null); setForm(empty); setOpen(true); }}><Plus className="h-4 w-4" /> New Plan</Button>} />
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {plans === null ? <Spinner /> : plans.map((p) => (
          <Card key={p._id} className="p-5 flex flex-col">
            <div className="flex items-center justify-between"><h3 className="font-bold text-zinc-900">{p.planName}</h3><Badge status={p.isActive ? 'active' : 'inactive'}>{p.isActive ? 'Active' : 'Disabled'}</Badge></div>
            <p className="mt-2 text-2xl font-bold">{p.isCustom ? 'Custom' : IN_RUPEE(p.monthlyPrice)}<span className="text-sm font-medium text-zinc-500">{p.isCustom ? '' : '/month'}</span></p>
            <p className="text-xs text-zinc-500">{p.isCustom ? 'Custom pricing' : `Annual ${IN_RUPEE(p.annualPrice)}`}</p>
            <ul className="mt-3 space-y-1.5 text-sm text-zinc-600 flex-1">
              <li><b>{p.locationLimit}</b> location(s) · <b>{p.gateLimit}</b> gate(s)</li>
              <li><b>{p.staffLimit}</b> staff · <b>{p.guardLimit}</b> security staff</li>
              {(p.features || []).map((f) => <li key={f} className="flex gap-1.5"><span className="text-zinc-900">✓</span>{f}</li>)}
            </ul>
            <Button variant="secondary" className="mt-4" onClick={() => { setEditing(p); setForm({ planName: p.planName, monthlyPrice: p.monthlyPrice, annualPrice: p.annualPrice, locationLimit: p.locationLimit, gateLimit: p.gateLimit, staffLimit: p.staffLimit, guardLimit: p.guardLimit, features: (p.features || []).join(', '), isActive: p.isActive, isCustom: p.isCustom }); setOpen(true); }}><Pencil className="h-4 w-4" /> Edit plan</Button>
          </Card>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? `Edit — ${editing.planName}` : 'Create Plan'}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Plan name" required><Input required value={form.planName} onChange={set('planName')} placeholder="Growth" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monthly price (₹)"><Input type="number" min="0" value={form.monthlyPrice} onChange={set('monthlyPrice')} /></Field>
            <Field label="Annual price (₹)"><Input type="number" min="0" value={form.annualPrice} onChange={set('annualPrice')} /></Field>
            <Field label="Location limit"><Input type="number" min="0" value={form.locationLimit} onChange={set('locationLimit')} /></Field>
            <Field label="Gate limit"><Input type="number" min="0" value={form.gateLimit} onChange={set('gateLimit')} /></Field>
            <Field label="Staff limit"><Input type="number" min="0" value={form.staffLimit} onChange={set('staffLimit')} /></Field>
            <Field label="Security staff limit"><Input type="number" min="0" value={form.guardLimit} onChange={set('guardLimit')} /></Field>
          </div>
          <Field label="Features (comma separated)"><Textarea value={form.features} onChange={set('features')} rows={3} /></Field>
          <div className="flex gap-5">
            <label className="flex items-center gap-2 text-[13px] font-medium text-[#243B5A]"><input type="checkbox" checked={form.isActive} onChange={set('isActive')} className="h-4 w-4 accent-[#243B5A]" /> Active (sellable)</label>
            <label className="flex items-center gap-2 text-[13px] font-medium text-[#243B5A]"><input type="checkbox" checked={form.isCustom} onChange={set('isCustom')} className="h-4 w-4 accent-[#243B5A]" /> Custom pricing</label>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={busy}>{editing ? 'Save plan' : 'Create plan'}</Button></div>
        </form>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

export function SuperSubscriptionsPage() {
  const [subs, setSubs] = useState(null);
  const [periodMeta, setPeriodMeta] = useState(null);
  const [periodPage, setPeriodPage] = useState(1);
  const [includeVoided, setIncludeVoided] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [restorePrevious, setRestorePrevious] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [companies, setCompanies] = useState([]);
  const [plans, setPlans] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ companyId: '', planId: '', billingCycle: 'monthly', months: 12, subscriptionStatus: 'active', paymentStatus: 'paid' });
  const [extendTarget, setExtendTarget] = useState(null);
  const [extendCycle, setExtendCycle] = useState('monthly');
  const [expiryTarget, setExpiryTarget] = useState(null);
  const [expiryDate, setExpiryDate] = useState('');
  const [queueVersion, setQueueVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    try {
      const [{ data: s }, cs, ps] = await Promise.all([
        client.get('/admin/subscription-periods', { params: { page: periodPage, limit: 20, includeVoided } }),
        client.get('/admin/companies?limit=100').then((r) => r.data.data),
        client.get('/admin/plans').then((r) => r.data.data),
      ]);
      setSubs(s.data); setPeriodMeta(s.meta); setCompanies(cs); setPlans(ps);
      if (cs.length && !form.companyId) setForm((f) => ({ ...f, companyId: cs[0]._id }));
      if (ps.length && !form.planId) setForm((f) => ({ ...f, planId: ps.find((p) => p.slug === 'growth')?._id || ps[0]._id }));
    } catch (e) { show(apiErrorMessage(e), 'error'); setSubs([]); }
  }, [show, periodPage, includeVoided]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['admin:renewal_requested', 'admin:renewal_reviewed', 'admin:subscription_updated'], load);
  const set = (k) => (e) => setForm({ ...form, [k]: k === 'months' ? Number(e.target.value) : e.target.value });

  const assign = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await client.post('/admin/subscriptions', form);
      show('Subscription assigned and history recorded'); setOpen(false);
      if (periodPage === 1) load(); else setPeriodPage(1);
    }
    catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const openExtend = (sub, cycle = sub.billingCycle) => {
    setExtendCycle(cycle === 'annual' ? 'annual' : 'monthly');
    setExtendTarget({ ...sub, _id: sub.subscriptionId || sub._id, planId: { planName: sub.planName || sub.planId?.planName } });
  };
  const extend = async (e) => {
    e.preventDefault();
    if (!extendTarget) return; setBusy(true);
    const months = extendCycle === 'annual' ? 12 : 1;
    try {
      await client.patch(`/admin/subscriptions/${extendTarget._id}/extend`, { months, billingCycle: extendCycle });
      if (extendTarget.requestId) {
        try {
          await client.patch('/admin/renewal-requests/' + extendTarget.requestId, {
            status: 'reviewed', reviewNote: 'Subscription extended by ' + months + ' month(s).',
          });
          show('Subscription extended and request reviewed');
        } catch {
          show('Subscription extended. The request could not be marked reviewed; update it separately.', 'error');
        }
      } else show('Subscription extended by ' + months + ' month(s)');
      setExtendTarget(null); setQueueVersion((v) => v + 1); load();
    }
    catch (e) { show(apiErrorMessage(e), 'error'); }
    finally { setBusy(false); }
  };
  const openExpiry = (sub) => {
    setExpiryDate(sub.endDate ? new Date(sub.endDate).toISOString().slice(0, 10) : '');
    setExpiryTarget({ ...sub, _id: sub.subscriptionId || sub._id, planId: { planName: sub.planName || sub.planId?.planName } });
  };
  const saveExpiry = async (e) => {
    e.preventDefault();
    if (!expiryTarget || !expiryDate) return;
    setBusy(true);
    try {
      await client.patch(`/admin/subscriptions/${expiryTarget._id}/expiry`, { expiryDate });
      show('Subscription expiry date updated');
      setExpiryTarget(null); load();
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const deletePeriod = async (e) => {
    e.preventDefault();
    if (!deleteTarget || deleteReason.trim().length < 3) return;
    setBusy(true);
    try {
      const { data } = await client.delete('/admin/subscription-periods/' + deleteTarget._id, {
        data: { reason: deleteReason.trim(), restorePrevious },
      });
      show(data.data.restoredPrevious ? 'Period deleted. Previous subscription restored.' : 'Period deleted.');
      setDeleteTarget(null); setDeleteReason(''); setQueueVersion((v) => v + 1);
      if (periodPage === 1) load(); else setPeriodPage(1);
    } catch (err) { setDeleteError(apiErrorMessage(err, 'Could not delete subscription period.')); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Subscriptions" subtitle="Review each company’s subscription periods and renew the latest period." actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Assign Subscription</Button>} />
      <PlatformRenewalRequests key={queueVersion} onExtend={(r) => openExtend({
        _id: r.subscriptionId, companyId: r.companyId, planId: { planName: r.planName }, requestId: r._id,
      }, r.billingCycle)} />
      <label className="mb-3 inline-flex items-center gap-2 text-sm text-zinc-600">
        <input type="checkbox" checked={includeVoided} onChange={(e) => { setIncludeVoided(e.target.checked); setPeriodPage(1); }} />
        Show deleted periods
      </label>
      <Card>
        {subs === null ? <Spinner /> : subs.length === 0 ? <EmptyState icon={CreditCard} title="No subscriptions yet" message="Assign a plan to a company to activate its entitlements." action={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Assign Subscription</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr><th className={thCls}>Company</th><th className={thCls}>Plan</th><th className={thCls}>Status</th><th className={thCls}>Period</th><th className={thCls}>History</th><th className={thCls}>Amount</th><th className={thCls}>Actions</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {subs.map((s) => (
                  <tr key={s._id}>
                    <td className={tdCls}><span className="font-semibold text-zinc-900 block">{s.companyId?.companyName}</span><span className="text-xs text-zinc-500">{s.companyId?.companyCode}</span></td>
                    <td className={tdCls}>{s.planName}</td>
                    <td className={tdCls}><Badge status={s.displayStatus}>{statusLabel(s.displayStatus)} · {s.paymentStatus}</Badge></td>
                    <td className={tdCls}>{fmtDate(s.startDate)} → {fmtDate(s.endDate)}<div className="text-xs text-zinc-500">{s.billingCycle}</div></td>
                    <td className={tdCls}><span className="block">{s.companyPeriodCount} period(s)</span><span className="text-xs text-zinc-500">{statusLabel(s.kind)}</span></td>
                    <td className={tdCls}>{IN_RUPEE(s.amount)}</td>
                    <td className={tdCls}><div className="flex flex-wrap gap-2">
                      {s.isCurrent && <>
                        <Button variant="secondary" onClick={() => openExtend(s)} className="!px-3 !py-1.5 !text-xs">Extend</Button>
                        <Button variant="secondary" onClick={() => openExpiry(s)} className="!px-3 !py-1.5 !text-xs">Set expiry date</Button>
                      </>}
                      {!s.voidedAt && <Button variant="danger" disabled={s.deletionBlocked}
                        title={s.deletionBlocked ? 'Current active subscriptions cannot be deleted' : undefined} onClick={() => {
                        setDeleteTarget(s); setDeleteReason(''); setRestorePrevious(false); setDeleteError('');
                      }} className="!px-3 !py-1.5 !text-xs">{s.isCurrent ? 'Delete current' : 'Delete'}</Button>}
                      {s.deletionBlocked && <span className="w-full text-xs text-zinc-500">Active subscription cannot be deleted.</span>}
                      {s.voidedAt && <span className="text-xs text-zinc-500">{s.voidReason}</span>}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {periodMeta && periodMeta.totalPages > 1 && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 p-4 text-sm">
          <span>Page {periodMeta.page} of {periodMeta.totalPages} · {periodMeta.total} periods</span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={periodPage <= 1} onClick={() => setPeriodPage((p) => p - 1)}>Previous</Button>
            <Button variant="secondary" disabled={periodPage >= periodMeta.totalPages} onClick={() => setPeriodPage((p) => p + 1)}>Next</Button>
          </div>
        </div>}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Assign Subscription">
        <form onSubmit={assign} className="space-y-4">
          <p className="text-sm text-zinc-600">For an active subscription, the new period is counted from its existing expiry date. The selected plan and limits apply immediately.</p>
          <Field label="Company" required><Select required value={form.companyId} onChange={set('companyId')}>{companies.map((c) => <option key={c._id} value={c._id}>{c.companyName} ({c.companyCode})</option>)}</Select></Field>
          <Field label="Plan" required><Select required value={form.planId} onChange={set('planId')}>{plans.map((p) => <option key={p._id} value={p._id}>{p.planName} — {p.locationLimit} loc / {p.gateLimit} gates</option>)}</Select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Billing cycle"><Select value={form.billingCycle} onChange={set('billingCycle')}><option value="monthly">Monthly</option><option value="annual">Annual</option><option value="manual">Manual</option></Select></Field>
            <Field label="Duration (months)"><Input type="number" min="1" max="36" required value={form.months} onChange={set('months')} /></Field>
            <Field label="Status"><Select value={form.subscriptionStatus} onChange={set('subscriptionStatus')}><option value="active">Active</option><option value="trial">Trial</option><option value="past_due">Past due</option><option value="suspended">Suspended</option></Select></Field>
            <Field label="Payment"><Select value={form.paymentStatus} onChange={set('paymentStatus')}><option value="paid">Paid</option><option value="pending">Pending</option><option value="trial">Trial (free)</option></Select></Field>
          </div>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={busy}>Assign subscription</Button></div>
        </form>
      </Modal>
      <Modal open={!!extendTarget} onClose={() => setExtendTarget(null)} title="Extend subscription">
        <form onSubmit={extend} className="space-y-4">
          <p className="text-sm text-zinc-600">{extendTarget?.companyId?.companyName} · {extendTarget?.planId?.planName}</p>
          <Field label="Renewal period">
            <Select value={extendCycle} onChange={(e) => setExtendCycle(e.target.value)}>
              <option value="monthly">Monthly · 1 month</option>
              <option value="annual">Annual · 12 months</option>
            </Select>
          </Field>
          <p className="text-sm text-zinc-600">The extension starts at the current end date, or today if expired. This action does not collect or record payment.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setExtendTarget(null)}>Cancel</Button>
            <Button type="submit" loading={busy}>Extend {extendCycle === 'annual' ? '12 months' : '1 month'}</Button>
          </div>
        </form>
      </Modal>
      <Modal open={!!expiryTarget} onClose={() => setExpiryTarget(null)} title="Set subscription expiry date">
        <form onSubmit={saveExpiry} className="space-y-4">
          <p className="text-sm text-zinc-600">{expiryTarget?.companyId?.companyName} · {expiryTarget?.planId?.planName}</p>
          <Field label="Expiry date" required hint="The subscription ends at the end of this UTC day.">
            <Input type="date" required value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} />
          </Field>
          {expiryDate && expiryDate < new Date().toISOString().slice(0, 10) && (
            <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">This date is in the past. An active or trial subscription will be marked expired.</p>
          )}
          <p className="text-sm text-zinc-600">Changing the date leaves payment records unchanged.</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setExpiryTarget(null)}>Cancel</Button>
            <Button type="submit" loading={busy}>Save expiry date</Button>
          </div>
        </form>
      </Modal>
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete subscription period?">
        <form onSubmit={deletePeriod} className="space-y-4">
          <p className="text-sm font-semibold">{deleteTarget?.companyId?.companyName} · {deleteTarget?.planName}</p>
          <p className="text-sm text-zinc-600">{deleteTarget?.isCurrent
            ? 'Deleting the current period cancels the company subscription unless you choose to restore the previous period.'
            : 'This removes the historical period from the normal list. The current subscription stays unchanged.'} Payment records remain unchanged.</p>
          {deleteTarget?.isCurrent && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={restorePrevious} onChange={(e) => setRestorePrevious(e.target.checked)} />
            Restore previous period if available
          </label>}
          <Field label="Reason for deletion" required>
            <Textarea required minLength={3} maxLength={500} value={deleteReason} onChange={(e) => setDeleteReason(e.target.value)} />
          </Field>
          {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button type="submit" variant="danger" loading={busy}>Delete period</Button>
          </div>
        </form>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

export function SuperLocationsPage() {
  const [items, setItems] = useState(null);
  const [status, setStatus] = useState('');
  const [busyId, setBusyId] = useState(null);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    try { const { data } = await client.get('/admin/locations?limit=100', { params: status ? { status } : {} }); setItems(data.data); }
    catch (e) { show(apiErrorMessage(e), 'error'); setItems([]); }
  }, [status, show]);
  useEffect(() => { load(); }, [load]);
  const setActivation = async (loc, next) => {
    setBusyId(loc._id);
    try { await client.patch(`/admin/locations/${loc._id}/activation`, { activationStatus: next }); show(`${loc.locationName} → ${next.replace(/_/g, ' ')}`); load(); }
    catch (e) { show(apiErrorMessage(e), 'error'); }
    finally { setBusyId(null); }
  };
  return (
    <div>
      <PageHeader title="Company Offices" subtitle="Each company has 1 office workspace. Review status and activation here." actions={<Select value={status} onChange={(e) => setStatus(e.target.value)} className="!w-auto"><option value="">All statuses</option>{['active', 'inactive', 'suspended'].map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}</Select>} />
      <Card>
        {items === null ? <Spinner /> : items.length === 0 ? <EmptyState icon={MapPin} title="No offices" message="Offices created automatically with companies will appear here." /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr><th className={thCls}>Office</th><th className={thCls}>Company</th><th className={thCls}>Address</th><th className={thCls}>Status</th><th className={thCls}>Actions</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {items.map((l) => (
                  <tr key={l._id}>
                    <td className={tdCls}>
                      <span className="font-semibold text-zinc-900">{l.locationName}</span>
                      <span className="block text-xs font-mono text-zinc-500">{l.locationId}</span>
                    </td>
                    <td className={tdCls}>{l.companyId?.companyName}</td>
                    <td className={tdCls}>{l.city}, {l.state} {l.postalCode}</td>
                    <td className={tdCls}><Badge status={l.activationStatus} /></td>
                    <td className={tdCls}>
                      <div className="flex gap-1.5">
                        {l.activationStatus !== 'active' && <Button loading={busyId === l._id} onClick={() => setActivation(l, 'active')} className="!px-3 !py-1.5 !text-xs">Activate</Button>}
                        {l.activationStatus === 'active' && <Button variant="danger" loading={busyId === l._id} onClick={() => setActivation(l, 'suspended')} className="!px-3 !py-1.5 !text-xs">Suspend</Button>}
                        {l.activationStatus === 'suspended' && <Button variant="secondary" loading={busyId === l._id} onClick={() => setActivation(l, 'inactive')} className="!px-3 !py-1.5 !text-xs">Deactivate</Button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Toast toast={toast} />
    </div>
  );
}

export function SuperTransactionsPage() {
  const [data, setData] = useState(null);
  const { toast, show } = useToast();
  useEffect(() => { client.get('/admin/transactions').then((r) => setData(r.data.data)).catch(() => setData({ invoices: [], collected: 0 })); }, []);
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
  if (!data) return <Spinner />;
  return (
    <div>
      <PageHeader title="Transactions" subtitle="Invoice records across all companies (Cashfree webhook-verified in production)." />
      <StatCard icon={Wallet} label="Collected (paid invoices shown)" value={IN_RUPEE(data.collected)} />
      <Card className="mt-4">
        {data.invoices.length === 0 ? <EmptyState icon={Wallet} title="No transactions yet" message="Invoices are created when plans are assigned or changed." /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr><th className={thCls}>Company</th><th className={thCls}>Amount</th><th className={thCls}>Status</th><th className={thCls}>Date</th><th className={thCls}>Cashfree</th><th className={thCls}>Invoice</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {data.invoices.map((inv) => (
                  <tr key={inv._id}>
                    <td className={tdCls}><span className="font-semibold text-zinc-900 block">{inv.companyId?.companyName}</span><span className="text-xs text-zinc-500">{inv.companyId?.companyCode}</span></td>
                    <td className={tdCls}>{IN_RUPEE(inv.totalAmount || inv.amount)}</td>
                    <td className={tdCls}><Badge status={inv.status === 'paid' ? 'approved' : inv.status === 'pending' ? 'pending_approval' : 'rejected'}>{inv.status}</Badge></td>
                    <td className={tdCls}>{fmtDateTime(inv.createdAt)}{inv.paidAt && <span className="block text-xs text-zinc-500">Paid {fmtDate(inv.paidAt)}</span>}</td>
                    <td className={tdCls}><span className="font-mono text-xs text-zinc-500">{inv.cfPaymentId || inv.orderId || '—'}</span></td>
                    <td className={tdCls}>
                      {inv.status === 'paid' ? (
                        <Button variant="secondary" className="px-2.5 py-1.5 text-xs" onClick={() => downloadInvoice(inv)}>
                          <Download className="h-3.5 w-3.5" /> PDF
                        </Button>
                      ) : <span className="font-mono text-xs text-zinc-500">{inv.invoiceNumber || '—'}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Toast toast={toast} />
    </div>
  );
}

export function SuperAuditPage() {
  const [items, setItems] = useState(null);
  useEffect(() => { client.get('/admin/audit-logs?limit=100').then((r) => setItems(r.data.data)).catch(() => setItems([])); }, []);
  return (
    <div>
      <PageHeader title="Audit Logs" subtitle="Platform-wide record of significant actions (logins, subscriptions, gate operations…)." />
      <Card>
        {items === null ? <Spinner /> : items.length === 0 ? <EmptyState icon={ClipboardList} title="No audit entries yet" /> : (
          <div className="divide-y divide-zinc-200">
            {items.map((a) => (
              <div key={a._id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                <span>
                  <b className="text-zinc-900">{a.action}</b>{' '}
                  <span className="text-zinc-500">· {a.resourceType}{a.companyId?.companyName ? ` · ${a.companyId.companyName}` : ''}{a.branchId?.locationName ? ` (${a.branchId.locationName})` : ''}</span>
                  {a.description && <span className="block text-xs text-zinc-600">{a.description}</span>}
                  <span className="block text-xs text-zinc-500">{a.userId?.fullName || 'System'} ({a.userId?.role?.replace(/_/g, ' ') || '—'}) · {fmtDateTime(a.timestamp)}</span>
                </span>
                <span className="font-mono text-[11px] text-zinc-500">{a.resourceId?.slice(0, 24)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function SuperSettingsPage() {
  const [data, setData] = useState(null);
  useEffect(() => { client.get('/admin/settings').then((r) => setData(r.data.data)).catch(() => {}); }, []);
  if (!data) return <Spinner />;
  const rows = [
    ['Email provider', data.emailProvider, 'Set RESEND_API_KEY in backend/.env to send via Resend; otherwise emails are logged + stored as Notification records.'],
    ['Payments (Cashfree)', data.cashfreeConfigured ? `Configured (${data.cashfreeEnv || 'sandbox'} mode)` : 'Not configured', 'Plan activation happens only after Cashfree payment verification / signed webhook. Set CASHFREE_APP_ID, CASHFREE_SECRET_KEY and CASHFREE_ENV in backend/.env.'],
    ['OTP expiry', `${data.otpExpiryMinutes} minutes`, 'Default; companies can override in Settings.'],
    ['Gate pass validity', `${data.passValidityHours} hours`, 'Default maximum; a pass also expires after the visit date window.'],
  ];
  return (
    <div className="max-w-3xl">
      <PageHeader title="Platform Settings" subtitle="Live configuration status from the backend environment." />
      <Card className="divide-y divide-zinc-200">
        {rows.map(([k, v, hint]) => (
          <div key={k} className="flex flex-wrap justify-between gap-2 px-5 py-4">
            <span><span className="font-semibold text-zinc-900 flex items-center gap-2"><SettingsIcon className="h-4 w-4 text-zinc-500" />{k}</span><span className="block text-xs text-zinc-500 mt-0.5 max-w-md">{hint}</span></span>
            <span className="font-semibold text-zinc-900">{v}</span>
          </div>
        ))}
      </Card>
      <Card className="mt-4 p-5">
        <h3 className="font-bold text-zinc-900 flex items-center gap-2"><Mail className="h-5 w-5 text-zinc-900" /> Support</h3>
        <p className="mt-2 text-sm text-zinc-500">Support requests submitted from company workspaces are handled via your email / helpdesk. Every significant action is captured in <b>Audit Logs</b> for investigation. For a suspended-company customer, reactivate from Companies.</p>
      </Card>
    </div>
  );
}
