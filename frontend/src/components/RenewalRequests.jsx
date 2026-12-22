import React, { useCallback, useEffect, useState } from 'react';
import client, { apiErrorMessage } from '../api/client';
import { useSocketEvent } from '../context/SocketContext';
import { Button, Card, Field, Modal, Select, Textarea, Toast, useToast } from './ui';
import { fmtDateTime } from '../utils/format';

export function CompanyRenewalRequests() {
  const [requests, setRequests] = useState([]);
  const [open, setOpen] = useState(false);
  const [cycle, setCycle] = useState('monthly');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    try { setRequests((await client.get('/companies/renewal-requests')).data.data); }
    catch (e) { show(apiErrorMessage(e), 'error'); }
  }, [show]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent('company:subscription_updated', load);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await client.post('/companies/renewal-requests', { billingCycle: cycle, message });
      setOpen(false); setMessage(''); show('Renewal request submitted'); await load();
    } catch (err) { show(apiErrorMessage(err), 'error'); }
    finally { setBusy(false); }
  };
  const pending = requests.some((r) => r.status === 'pending');
  return (
    <Card className="mt-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-bold">Renewal requests</h3><p className="text-sm text-zinc-600">Request a manual renewal from the platform team.</p></div>
        <Button disabled={pending} onClick={() => setOpen(true)}>{pending ? 'Request pending' : 'Request renewal'}</Button>
      </div>
      {requests.map((r) => <div key={r._id} className="mt-3 border-t border-zinc-200 pt-3 text-sm">
        <b>{r.planName}</b> · {r.billingCycle} · {r.status}
        <p className="text-xs text-zinc-600">{fmtDateTime(r.createdAt)}{r.reviewNote ? ' · ' + r.reviewNote : ''}</p>
      </div>)}
      <Modal open={open} onClose={() => setOpen(false)} title="Request renewal">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Billing cycle"><Select value={cycle} onChange={(e) => setCycle(e.target.value)}>
            <option value="monthly">Monthly</option><option value="annual">Annual</option>
          </Select></Field>
          <Field label="Message for the platform team"><Textarea maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          <p className="text-sm text-zinc-600">This sends a request for review. It does not collect payment or renew the plan automatically.</p>
          <Button type="submit" loading={busy}>Submit request</Button>
        </form>
      </Modal>
      <Toast toast={toast} />
    </Card>
  );
}

export function PlatformRenewalRequests({ onExtend }) {
  const [requests, setRequests] = useState(null);
  const [target, setTarget] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    try { setRequests((await client.get('/admin/renewal-requests')).data.data); }
    catch (e) { show(apiErrorMessage(e), 'error'); setRequests([]); }
  }, [show]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['admin:renewal_requested', 'admin:renewal_reviewed'], load);
  const review = async (status) => {
    setBusy(true);
    try {
      await client.patch('/admin/renewal-requests/' + target._id, { status, reviewNote: note });
      setTarget(null); setNote(''); show('Request updated'); await load();
    } catch (e) { show(apiErrorMessage(e), 'error'); }
    finally { setBusy(false); }
  };
  return (
    <Card className="mb-4 p-5">
      <h3 className="font-bold">Pending renewal requests</h3>
      {requests === null ? <p className="text-sm text-zinc-600">Loading requests…</p> :
        requests.length === 0 ? <p className="mt-2 text-sm text-zinc-600">No pending requests.</p> :
        requests.map((r) => <div key={r._id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-3 text-sm">
          <div><b>{r.companyId?.companyName}</b> · {r.planName} · {r.billingCycle}
            <p className="text-zinc-600">{fmtDateTime(r.createdAt)} {r.message && ' · ' + r.message}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onExtend && r.subscriptionId && <Button onClick={() => onExtend(r)}>Extend {r.billingCycle === 'annual' ? 'annually' : 'monthly'}</Button>}
            <Button variant="secondary" onClick={() => { setTarget(r); setNote(''); }}>Review</Button>
          </div>
        </div>)}
      <Modal open={!!target} onClose={() => setTarget(null)} title="Review renewal request">
        <p className="mb-3 text-sm text-zinc-600">Record the outcome here. Update the subscription separately after confirming the arrangement.</p>
        <Field label="Review note"><Textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button loading={busy} onClick={() => review('reviewed')}>Mark reviewed</Button>
          <Button variant="secondary" disabled={busy} onClick={() => review('declined')}>Decline</Button>
        </div>
      </Modal>
      <Toast toast={toast} />
    </Card>
  );
}
