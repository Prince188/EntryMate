import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import { ScanLine, KeyRound, Search, UserCheck, Users, History, LogOut as LogOutIcon, Eye, UserPlus, Camera, CameraOff, CheckCircle2, XCircle, ShieldAlert, Clock, MapPin, DoorOpen, Phone, Building2, Printer, RefreshCw, Download } from 'lucide-react';
import client, { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocketEvent } from '../context/SocketContext';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PhoneInput, Select, Spinner, StatCard, TableSkeleton, Textarea, Toast, VirtualList, isValidEmail, isValidIndianPhone, phoneDigits, useToast } from '../components/ui';
import AnimatedNumber from '../components/AnimatedNumber';
import { guardDestinations } from '../components/guardDestinations';
import { fmtDate, fmtDateTime, durationMins, formatIdProof, formatAccompanying, ID_PROOF_LABELS, COMPANY_STAFF_ROLES } from '../utils/format';
import { useDebounce } from '../utils/useDebounce';
import { enqueueOfflineAction, getOfflineCache, setOfflineCache } from '../utils/offlineDb';

async function fetchAll(url, params = {}) {
  const { data } = await client.get(url, { params: { limit: 100, ...params } });
  return data.data || [];
}

function useGuardInstallPrompt() {
  const [promptEvent, setPromptEvent] = useState(null);
  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setPromptEvent(e); };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  const install = useCallback(async () => {
    if (!promptEvent) return false;
    promptEvent.prompt();
    try { await promptEvent.userChoice; } catch { /* ignore */ }
    setPromptEvent(null);
    return true;
  }, [promptEvent]);
  return { canInstall: !!promptEvent, install };
}

function printBadgeWindow() {
  document.body.classList.add('printing-badge');
  const cleanup = () => {
    document.body.classList.remove('printing-badge');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 600);
}

function GuardBadge({ visitor, hostName, gateName, locationName, checkInTime, referenceId, companyName }) {
  const initials = (visitor?.fullName || 'Visitor').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="print-badge mx-auto w-full max-w-sm rounded-xl border-2 border-[#243B5A] bg-white p-4 text-left shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-[#DCE5EE] pb-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#243B5A]">Visitor Badge</span>
        <span className="font-mono text-[11px] font-semibold text-[#243B5A]">{referenceId || '—'}</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        {visitor?.photograph ? (
          <img src={visitor.photograph} alt="" width={80} height={80} loading="lazy" decoding="async" className="h-20 w-20 shrink-0 rounded-lg border border-[#DCE5EE] object-cover" />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-[#DCE5EE] bg-[#F3F6F9] text-[20px] font-bold text-[#243B5A]">{initials}</span>
        )}
        <div className="min-w-0">
          <p className="truncate text-[19px] font-bold leading-tight text-[#111111]">{visitor?.fullName || 'Visitor'}</p>
          <p className="mt-0.5 truncate text-[12px] text-[#52647A]">{visitor?.organization || 'Independent visitor'}</p>
          {companyName && <p className="mt-1 truncate text-[11px] font-medium text-[#52647A]">{companyName}</p>}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[12px]">
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[#52647A]">Host</p>
          <p className="truncate font-semibold text-[#111111]">{hostName || '—'}</p>
        </div>
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[#52647A]">Gate</p>
          <p className="truncate font-semibold text-[#111111]">{gateName || '—'}</p>
        </div>
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[#52647A]">Check-in time</p>
          <p className="truncate font-semibold text-[#111111]">{checkInTime ? fmtDateTime(checkInTime) : '—'}</p>
        </div>
        <div>
          <p className="text-[9px] font-semibold uppercase tracking-[0.1em] text-[#52647A]">Location</p>
          <p className="truncate font-semibold text-[#111111]">{locationName || '—'}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-dashed border-[#C5D4E2] pt-2 text-[10px] text-[#52647A]">
        <span>Reference ID</span>
        <span className="font-mono font-semibold text-[#111111]">{referenceId || '—'}</span>
      </div>
    </div>
  );
}

function isPreviousDay(value) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return new Date(value) < start;
}

function useGuardGates() {
  const { user } = useAuth();
  const [gates, setGates] = useState([]);
  const [gateId, setGateId] = useState('');
  const storageKey = `entrymate_gate_${user?._id || 'me'}`;
  useEffect(() => {
    if (!user) return;
    fetchAll('/gates').then((all) => {
      const assigned = (user.assignedGates || []).map((g) => (typeof g === 'object' ? g._id : g));
      let mine = all.filter((g) => assigned.includes(g._id) || user.role === 'security_supervisor');
      if (user.role === 'security_supervisor' && !assigned.length) mine = all.filter((g) => g.status === 'active');
      setGates(mine);
      const saved = localStorage.getItem(storageKey);
      const initial = (saved && mine.find((g) => g._id === saved)) || mine.find((g) => g.status === 'active') || mine[0];
      if (initial) setGateId(initial._id);
    }).catch(() => {});
  }, [user, storageKey]);
  const chooseGate = (id) => { setGateId(id); localStorage.setItem(storageKey, id); };
  return { gates, gateId, setGateId: chooseGate, user };
}

export function GateSelector({ gates, gateId, onChange, compact }) {
  if (!gates.length) return <div className="rounded-md bg-[#F3F6F9] border border-[#DCE5EE] px-4 py-3 text-[13px] text-[#243B5A]">No gate is assigned to your account yet. Ask your Company Admin / Supervisor to assign you a gate (Security Team → Edit).</div>;
  return (
    <div className="rounded-lg bg-white border border-[#DCE5EE] text-[#243B5A] px-4 py-3.5 flex flex-wrap items-center gap-3">
      <DoorOpen className="h-4 w-4 text-[#243B5A] shrink-0" />
      <div className="flex-1 min-w-[180px]">
        <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#52647A]">You are verifying at</p>
        <Select value={gateId} onChange={(e) => onChange(e.target.value)} className="mt-1">
          {gates.map((g) => <option key={g._id} value={g._id}>{g.gateName} — {g.locationId?.locationName || 'Location'}{g.status !== 'active' ? ' (inactive)' : ''}</option>)}
        </Select>
      </div>
      {!compact && gates.length > 1 && <p className="text-[12px] text-[#52647A]">Passes are only accepted at their approved gate.</p>}
    </div>
  );
}

export function GuardDashboard() {
  const { user, company } = useAuth();
  const { gates, gateId, setGateId } = useGuardGates();
  const [data, setData] = useState(null);
  const [entryBusyId, setEntryBusyId] = useState('');
  const { canInstall, install } = useGuardInstallPrompt();
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    if (!gateId) return;
    try { const { data: d } = await client.get('/gate/dashboard', { params: { gateId } }); setData(d.data); }
    catch (e) { show(apiErrorMessage(e, 'Could not load gate dashboard'), 'error'); }
  }, [gateId, show]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['gate:expected_updated', 'gate:checked_in', 'gate:checked_out', 'gate:updated', 'approval:decided', 'visitor:updated'], load);

  const giveWalkInEntry = async (inv) => {
    setEntryBusyId(inv._id);
    try {
      await client.post('/gate/check-in', {
        invitationId: inv._id,
        gateId: inv.gateId?._id || inv.gateId || gateId,
        via: 'walk_in',
      });
      show(`${inv.visitorId?.fullName || 'Walk-in visitor'} checked in`);
      load();
    } catch (e) {
      show(apiErrorMessage(e, 'Could not check in walk-in'), 'error');
    } finally {
      setEntryBusyId('');
    }
  };
  return (
    <div className="role-dashboard guard-dashboard company-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">{company?.companyName || 'Security workspace'}</p>
          <h1>Welcome, {user?.fullName?.split(' ')[0] || 'Guard'}</h1>
          <p>Verify visitors, manage arrivals and keep your gate moving.</p>
        </div>
        {canInstall && (
          <Button type="button" variant="secondary" onClick={install}>
            <Download className="h-4 w-4" /> Install Guard App
          </Button>
        )}
      </div>
      <GateSelector gates={gates} gateId={gateId} onChange={setGateId} />
      <section className="dashboard-hub guard-dashboard-hub" aria-label="Guard workspace pages">
        {guardDestinations({
          expected: data?.expectedToday?.length ?? 0,
          inside: data?.currentlyInside ?? 0,
        }).map((group) => (
          <div className="dashboard-hub-group" key={group.title}>
            <h2>{group.title}</h2>
            <div className="dashboard-hub-grid">
              {group.items.map(({ to, icon: Icon, title, description, primary, count }) => (
                <Link key={to} to={to} className={`dashboard-hub-card ${primary ? 'dashboard-hub-primary' : ''}`}>
                  <span className="dashboard-hub-icon"><Icon size={20} strokeWidth={1.8} /></span>
                  <span className="dashboard-hub-copy">
                    <span className="dashboard-hub-title">
                      {title}
                      {count > 0 && <span className="dashboard-hub-count"><AnimatedNumber value={count} /></span>}
                    </span>
                    <span className="dashboard-hub-description">{description}</span>
                  </span>
                  <span className="dashboard-hub-arrow" aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>
      {!data ? <div className="mt-6"><Spinner label="Loading gate activity…" /></div> : (
        <div className="mt-6 space-y-4">
          <div className="dashboard-metrics grid grid-cols-2 gap-3">
            <StatCard animated icon={Eye} label="Expected today" value={data.expectedToday?.length ?? 0} sub="At your gate(s)" />
            <StatCard animated icon={Users} label="Currently inside" value={data.currentlyInside} />
          </div>
          <Card className="dashboard-panel p-4">
            <h3 className="font-bold text-zinc-900">Expected &amp; walk-ins today</h3>
            {data.expectedToday?.length ? (
              <div className="mt-2 divide-y divide-zinc-200">
                {data.expectedToday.slice(0, 8).map((inv) => {
                  const isWalkIn = inv.invitationSource === 'walk_in';
                  return (
                    <div key={inv._id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-zinc-900">
                          {inv.visitorId?.fullName}
                          {isWalkIn && <span className="ml-2 rounded bg-[#F3F6F9] border border-[#DCE5EE] px-1.5 py-0.5 text-[10px] font-medium text-[#243B5A]">Walk-in</span>}
                        </span>
                        <span className="block text-xs text-zinc-500">
                          Meets {inv.hostUserId?.fullName} · {inv.isMultiDay && inv.visitEndDate ? `${fmtDate(inv.visitDate)} – ${fmtDate(inv.visitEndDate)}` : inv.expectedArrival}
                          {inv.approvalStatus === 'rejected' && inv.rejectionReason ? ` · Reason: ${inv.rejectionReason}` : ''}
                        </span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge status={inv.approvalStatus}>
                          {isWalkIn && inv.approvalStatus === 'approved' ? 'Entry approved' : isWalkIn && inv.approvalStatus === 'rejected' ? 'Entry rejected' : undefined}
                        </Badge>
                        {isWalkIn && inv.approvalStatus === 'approved' && (
                          <Button className="!px-3 !py-1.5 !text-xs" loading={entryBusyId === inv._id} onClick={() => giveWalkInEntry(inv)}>
                            <UserCheck className="h-3.5 w-3.5" /> Give entry
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {data.expectedToday.length > 8 && <Link to="/guard/expected" className="block pt-2 text-center text-sm font-semibold text-zinc-900">View all {data.expectedToday.length} expected</Link>}
              </div>
            ) : <p className="mt-2 text-sm text-zinc-500">No approved visitors or walk-ins at this gate today.</p>}
          </Card>
          <Card className="dashboard-panel p-4">
            <h3 className="font-bold text-zinc-900">Recent activity</h3>
            {data.recentActivity?.length ? (
              <div className="mt-2 divide-y divide-zinc-200">
                {data.recentActivity.map((log) => (
                  <div key={log._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span><span className="font-semibold text-zinc-900">{log.visitorId?.fullName}</span><span className="block text-xs text-zinc-500">{fmtDateTime(log.checkInTime)} by {log.checkedInBy?.fullName}</span></span>
                    <Badge status={log.status === 'inside' ? 'checked_in' : 'checked_out'}>{log.status === 'inside' ? 'Inside' : 'Out'}</Badge>
                  </div>
                ))}
              </div>
            ) : <p className="mt-2 text-sm text-zinc-500">No check-ins at this gate yet today.</p>}
          </Card>
        </div>
      )}
      <Toast toast={toast} />
    </div>
  );
}

export function GuardVerifyPage() {
  const { company } = useAuth();
  const { gates, gateId, setGateId } = useGuardGates();
  const [mode, setMode] = useState('otp');
  const [otp, setOtp] = useState('');
  const [qrManual, setQrManual] = useState('');
  const [verified, setVerified] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [done, setDone] = useState(null);
  const [scanning, setScanning] = useState(false);
  const scannerRef = useRef(null);
  const { toast, show } = useToast();

  const stopScanner = useCallback(async () => {
    if (scannerRef.current) {
      try { await scannerRef.current.stop(); } catch {}
      try { await scannerRef.current.clear(); } catch {}
      scannerRef.current = null;
    }
    setScanning(false);
  }, []);
  useEffect(() => () => { stopScanner(); }, [stopScanner]);

  const startScanner = async () => {
    setError(''); setVerified(null); setDone(null);
    try {
      const el = document.getElementById('qr-reader');
      if (!el) return;
      await stopScanner();
      const scanner = new Html5Qrcode('qr-reader');
      scannerRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        async (decoded) => {
          await stopScanner();
          setQrManual(decoded);
          verifyQrToken(decoded);
        },
        () => {}
      );
    } catch (e) {
      setScanning(false);
      setError('Camera could not be opened (permission denied or no camera). Paste / type the QR token below instead — it works exactly the same.');
    }
  };

  const doVerify = async (endpoint, payload) => {
    if (!gateId) { setError('Select your gate first.'); return; }
    setBusy(true); setError(''); setVerified(null); setDone(null);
    try {
      const { data } = await client.post(endpoint, { ...payload, gateId });
      setVerified(data.data);
    } catch (e) { setError(apiErrorMessage(e, 'Verification failed')); }
    finally { setBusy(false); }
  };
  const verifyOtp = (e) => { e?.preventDefault?.(); doVerify('/gate/verify-otp', { otp: otp.trim() }); };
  const verifyQrToken = (token) => { doVerify('/gate/verify-qr', { qrToken: token }); };
  const verifyQr = (e) => { e?.preventDefault?.(); verifyQrToken(qrManual.trim()); };

  const confirmCheckIn = async () => {
    if (!verified) return;
    setCheckingIn(true); setError('');
    try {
      const verifiedContext = verified;
      const { data } = await client.post('/gate/check-in', { invitationId: verified.invitationId, gateId, via: verified.via });
      setDone({
        ...data.data,
        visitor: { ...verifiedContext.visitor, ...data.data.visitor },
        host: verifiedContext.host,
        gate: verifiedContext.gate,
        location: verifiedContext.location,
        referenceId: verifiedContext.referenceId || data.data.invitation?.referenceId,
        visitDate: verifiedContext.visitDate,
        visitEndDate: verifiedContext.visitEndDate,
        isMultiDay: verifiedContext.isMultiDay,
      });
      setVerified(null); setOtp(''); setQrManual('');
      show('Visitor checked in successfully');
    } catch (e) { setError(apiErrorMessage(e, 'Check-in failed — the pass may have already been used')); }
    finally { setCheckingIn(false); }
  };
  const reset = () => { setVerified(null); setError(''); setDone(null); setOtp(''); setQrManual(''); stopScanner(); };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-zinc-900">Verify Visitor</h1>
        <p className="text-sm text-zinc-500">Enter the visitor’s OTP or scan their QR pass.</p>
      </div>
      <GateSelector gates={gates} gateId={gateId} onChange={(id) => { setGateId(id); reset(); }} />

      {done ? (
        <Card className="p-6 sm:p-8 text-center border-zinc-300">
          <CheckCircle2 className="mx-auto h-16 w-16 text-zinc-900" />
          <h2 className="mt-3 text-2xl font-bold text-zinc-900">Checked in — welcome!</h2>
          <p className="mt-1.5 text-zinc-600">{done.visitor?.fullName} · {done.log?.checkInTime ? fmtDateTime(done.log.checkInTime) : ''}</p>
          <p className="text-sm text-zinc-500">Reference {done.invitation?.referenceId || done.referenceId} · Host has been notified.</p>
          <div className="mt-5">
            <GuardBadge
              visitor={done.visitor}
              hostName={done.host?.fullName || done.invitation?.hostUserId?.fullName}
              gateName={done.gate?.gateName || done.invitation?.gateId?.gateName || ''}
              locationName={done.location?.locationName || ''}
              checkInTime={done.log?.checkInTime}
              referenceId={done.invitation?.referenceId || done.referenceId}
              companyName={company?.companyName || ''}
            />
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={reset}><ScanLine className="h-4 w-4" /> Verify next visitor</Button>
            <Button variant="secondary" onClick={printBadgeWindow}><Printer className="h-4 w-4" /> Print Badge</Button>
          </div>
        </Card>
      ) : verified ? (
        <Card className="overflow-hidden">
          <div className="bg-[#243B5A] text-white px-5 py-4 flex items-center gap-3">
            <CheckCircle2 className="h-6 w-6 shrink-0" />
            <div><p className="font-semibold text-[15px] leading-tight">Pass verified — {verified.via === 'otp' ? 'OTP' : 'QR'} match</p><p className="text-[#A1A1AA] text-[12px]">Confirm identity below, then allow entry.</p></div>
          </div>
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-4">
              {verified.visitor?.photograph
                ? <img src={verified.visitor.photograph} alt="" width={56} height={56} loading="lazy" decoding="async" className="h-14 w-14 rounded-md object-cover border border-[#DCE5EE]" />
                : <span className="flex h-14 w-14 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#243B5A] text-[16px] font-semibold">{(verified.visitor?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>}
              <div className="min-w-0">
                <p className="text-[18px] font-semibold text-[#243B5A] truncate">{verified.visitor?.fullName}</p>
                {(verified.visitor?.phone || verified.visitor?.email) && (
                  <p className="text-[13px] text-[#52647A] font-mono truncate">
                    {[verified.visitor?.phone, verified.visitor?.email].filter(Boolean).join(' · ')}
                  </p>
                )}
                <p className="font-mono text-[11px] text-[#52647A] mt-0.5">{verified.referenceId}{verified.visitor?.vehicleNumber ? ` · ${verified.visitor.vehicleNumber}` : ''}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5"><p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Person to meet</p><p className="font-medium text-[#243B5A] mt-0.5">{verified.host?.fullName || '—'}</p></div>
              <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5"><p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Visit date</p><p className="font-medium text-[#243B5A] mt-0.5">{verified.isMultiDay && verified.visitEndDate ? `${fmtDate(verified.visitDate)} – ${fmtDate(verified.visitEndDate)} (multi-day)` : fmtDate(verified.visitDate)} {verified.expectedArrival}</p></div>
              <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5"><p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Location / Gate</p><p className="font-medium text-[#243B5A] mt-0.5">{verified.location?.locationName} / {verified.gate?.gateName}</p></div>
              <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5"><p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Accompanying guests</p><p className="font-medium text-[#243B5A] mt-0.5">{formatAccompanying(verified.accompanyingCount, verified.accompanyingNames, 'None (solo visitor)')}</p></div>
              {(verified.idProofType || verified.idProofLast4) && (
                <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5"><p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#52647A]">ID to cross-check</p><p className="font-medium font-mono text-[#243B5A] mt-0.5">{formatIdProof(verified.idProofType, verified.idProofLast4)}</p></div>
              )}
              {verified.assetsCarried && (
                <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5 sm:col-span-2"><p className="text-[10px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Items / equipment declared</p><p className="font-medium text-[#243B5A] mt-0.5">{verified.assetsCarried}</p></div>
              )}
            </div>
            {error && <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-[13px] font-medium text-[#991B1B] flex gap-2"><XCircle className="h-4 w-4 shrink-0 mt-0.5" />{error}</div>}
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Button loading={checkingIn} onClick={confirmCheckIn} className="!py-3 !text-[14px]"><UserCheck className="h-4 w-4" /> Confirm entry &amp; check in</Button>
              <Button variant="secondary" onClick={reset} className="!py-3">Cancel</Button>
            </div>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1.5 rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-1">
            <button onClick={() => { setMode('otp'); stopScanner(); }} className={`flex items-center justify-center gap-2 rounded py-2.5 text-[13px] font-medium transition-colors ${mode === 'otp' ? 'bg-white border border-[#DCE5EE] text-[#243B5A]' : 'text-[#52647A] hover:text-[#243B5A]'}`}><KeyRound className="h-4 w-4" /> Enter OTP</button>
            <button onClick={() => setMode('qr')} className={`flex items-center justify-center gap-2 rounded py-2.5 text-[13px] font-medium transition-colors ${mode === 'qr' ? 'bg-white border border-[#DCE5EE] text-[#243B5A]' : 'text-[#52647A] hover:text-[#243B5A]'}`}><ScanLine className="h-4 w-4" /> Scan QR Code</button>
          </div>

          {error && (
            <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-[#991B1B] flex gap-2.5 animate-fade-up">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span><b>Not verified.</b> {error}</span>
            </div>
          )}

          {mode === 'otp' ? (
            <Card className="p-5">
              <form onSubmit={verifyOtp} className="space-y-4">
                <Field label="Visitor OTP (6 digits)">
                  <Input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, '').slice(0, 6))} placeholder="••••••" className="!text-center !text-3xl !font-bold tracking-[0.4em] !py-4" />
                </Field>
                <Button type="submit" loading={busy} disabled={otp.length < 6 || !gateId} className="w-full !py-4 !text-base"><KeyRound className="h-5 w-5" /> Verify OTP</Button>
                <p className="text-center text-xs text-zinc-500">The OTP is on the visitor’s email / gate pass. It expires as configured by the company.</p>
              </form>
            </Card>
          ) : (
            <Card className="p-5 space-y-4">
              <div id="qr-reader" className={`overflow-hidden rounded-xl ${scanning ? '' : 'hidden'}`} />
              {!scanning ? (
                <Button onClick={startScanner} disabled={!gateId} className="w-full !py-4 !text-base"><Camera className="h-5 w-5" /> Open camera & scan QR</Button>
              ) : (
                <Button variant="danger" onClick={stopScanner} className="w-full !py-3.5"><CameraOff className="h-5 w-5" /> Stop camera</Button>
              )}
              <div className="flex items-center gap-3 text-xs font-semibold text-zinc-500"><span className="h-px flex-1 bg-white" />OR PASTE QR TOKEN<span className="h-px flex-1 bg-white" /></div>
              <form onSubmit={verifyQr} className="space-y-3">
                <Textarea rows={3} value={qrManual} onChange={(e) => setQrManual(e.target.value)} placeholder="Scan result appears here, or paste the QR token from the visitor’s pass…" className="font-mono text-xs" />
                <Button type="submit" variant="dark" loading={busy} disabled={!qrManual.trim() || !gateId} className="w-full !py-3.5"><ScanLine className="h-5 w-5" /> Verify QR token</Button>
              </form>
            </Card>
          )}
          <p className="text-center text-xs text-zinc-500 flex items-center justify-center gap-1.5"><ShieldAlert className="h-3.5 w-3.5" /> Passes only work at their approved gate, on the visit date, once. Never admit a visitor on a screenshot alone without verification.</p>
        </>
      )}
      <Toast toast={toast} />
    </div>
  );
}

export function GuardExpectedPage() {
  const { gates, gateId, setGateId } = useGuardGates();
  const [items, setItems] = useState(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [entryBusyId, setEntryBusyId] = useState('');
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    if (!gateId) return;
    const cacheKey = `guard:expected:${gateId}`;
    try {
      const list = await fetchAll('/gate/expected', { gateId });
      setItems(list);
      setOfflineCache(cacheKey, list);
    } catch {
      const cached = await getOfflineCache(cacheKey);
      setItems(cached || []);
    }
  }, [gateId]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['gate:expected_updated', 'gate:checked_in', 'approval:decided', 'visitor:updated'], load);

  const giveWalkInEntry = async (inv) => {
    setEntryBusyId(inv._id);
    try {
      await client.post('/gate/check-in', {
        invitationId: inv._id,
        gateId: inv.gateId?._id || inv.gateId || gateId,
        via: 'walk_in',
      });
      show(`${inv.visitorId?.fullName || 'Walk-in visitor'} checked in`);
      load();
    } catch (e) {
      if (!e?.response) {
        await enqueueOfflineAction({
          method: 'POST',
          url: '/gate/check-in',
          data: { invitationId: inv._id, gateId: inv.gateId?._id || inv.gateId || gateId, via: 'walk_in' },
        });
        show(`${inv.visitorId?.fullName || 'Walk-in visitor'} queued offline — will sync when online`);
      } else {
        show(apiErrorMessage(e, 'Could not check in walk-in'), 'error');
      }
    } finally {
      setEntryBusyId('');
    }
  };

  const visible = (items || []).filter((inv) => !debouncedSearch || `${inv.visitorId?.fullName} ${inv.referenceId}`.toLowerCase().includes(debouncedSearch.toLowerCase()));
  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div><h1 className="text-xl sm:text-2xl font-bold text-zinc-900">Expected Visitors &amp; Walk-ins Today</h1><p className="text-sm text-zinc-500">{fmtDate(new Date())} at your gate. Walk-ins can be admitted directly once approved.</p></div>
      <GateSelector gates={gates} gateId={gateId} onChange={setGateId} compact />
      <div className="relative"><Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" /><Input placeholder="Search name or reference…" value={search} onChange={(e) => setSearch(e.target.value)} className="!pl-10 !py-3" /></div>
      <Card>
        {items === null ? <TableSkeleton rows={5} cols={3} /> : visible.length === 0 ? (
          <EmptyState icon={Eye} title="Nobody expected" message="Approved visitors and walk-ins for this gate will appear here." />
        ) : (
          <VirtualList
            items={visible}
            itemHeight={84}
            className="divide-y divide-zinc-200"
            renderItem={(inv) => {
              const isWalkIn = inv.invitationSource === 'walk_in';
              return (
                <div key={inv._id} className="flex flex-wrap items-center gap-3 p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-500/10 text-zinc-900 text-sm font-bold">{(inv.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
                  <div className="flex-1 min-w-[180px]">
                    <p className="truncate font-semibold text-zinc-900">
                      {inv.visitorId?.fullName}
                      {isWalkIn && <span className="ml-2 rounded bg-[#F3F6F9] border border-[#DCE5EE] px-1.5 py-0.5 text-[10px] font-medium text-[#243B5A]">Walk-in</span>}
                    </p>
                    <p className="text-xs text-zinc-500 truncate">Meets {inv.hostUserId?.fullName}{inv.expectedArrival ? ` · ${inv.expectedArrival}` : ''} · <span className="font-mono">{inv.referenceId}</span></p>
                    {inv.approvalStatus === 'rejected' && (
                      <p className="mt-1 text-xs font-medium text-[#991B1B]">
                        Entry rejected{inv.rejectionReason ? `: ${inv.rejectionReason}` : ' by host — do not admit'}
                      </p>
                    )}
                  </div>
                  <Badge status={inv.approvalStatus}>
                    {isWalkIn && inv.approvalStatus === 'approved' ? 'Entry approved' : isWalkIn && inv.approvalStatus === 'rejected' ? 'Entry rejected' : undefined}
                  </Badge>
                  {isWalkIn && inv.approvalStatus === 'approved' && (
                    <Button className="!px-3.5 !py-2" loading={entryBusyId === inv._id} onClick={() => giveWalkInEntry(inv)}>
                      <UserCheck className="h-4 w-4" /> Give entry
                    </Button>
                  )}
                  {!isWalkIn && inv.approvalStatus === 'approved' && (
                    <Link to="/guard/verify"><Button className="!px-3.5 !py-2">Verify</Button></Link>
                  )}
                </div>
              );
            }}
          />
        )}
      </Card>
      <Toast toast={toast} />
    </div>
  );
}

function ScanCheckoutCard({ gateId, onDone, show }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const scannerRef = useRef(null);
  const regionId = 'guard-scan-checkout-region';

  const stopScanner = async () => {
    const scanner = scannerRef.current;
    scannerRef.current = null;
    if (scanner) {
      try { await scanner.stop(); } catch {}
      try { scanner.clear(); } catch {}
    }
    setScanning(false);
  };

  useEffect(() => () => { void stopScanner(); }, []);

  const submit = async (raw) => {
    const value = String(raw ?? code).trim();
    if (!value) { show('Enter a QR token or reference ID', 'error'); return; }
    if (!gateId) { show('Select a gate first', 'error'); return; }
    setBusy(true);
    try {
      const { data } = await client.post('/gate/scan-checkout', { code: value, gateId });
      show(data.message || `${data?.data?.visitor?.fullName || 'Visitor'} checked out`);
      setCode('');
      onDone?.(data.data);
    } catch (e) {
      show(apiErrorMessage(e, 'Scan checkout failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const startScanner = async () => {
    setScanError('');
    if (!gateId) { setScanError('Select a gate before scanning.'); return; }
    if (scanning) { await stopScanner(); return; }
    try {
      const scanner = new Html5Qrcode(regionId);
      scannerRef.current = scanner;
      setScanning(true);
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => { await stopScanner(); await submit(decodedText); },
        () => {}
      );
    } catch (e) {
      setScanning(false);
      scannerRef.current = null;
      setScanError(e?.message || 'Camera unavailable. Use manual code entry.');
    }
  };

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-bold text-zinc-900 flex items-center gap-2"><ScanLine className="h-4 w-4 text-[#243B5A]" /> Scan / Quick Check-OUT</h3>
          <p className="mt-1 text-xs text-zinc-500">Scan a visitor QR or enter a reference ID (e.g. EM-2026-000012) to check an inside visitor out.</p>
        </div>
        <Button type="button" variant="secondary" onClick={startScanner}>
          {scanning ? <><CameraOff className="h-4 w-4" /> Stop camera</> : <><Camera className="h-4 w-4" /> Scan QR</>}
        </Button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan QR or type reference ID / token" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
        <Button onClick={() => submit()} loading={busy} disabled={!gateId}>Check OUT</Button>
      </div>
      {scanning && <div id={regionId} className="mt-3 overflow-hidden rounded-lg border border-[#DCE5EE] bg-black/5" />}
      {!scanning && <div id={regionId} className="hidden" />}
      {scanError && <p className="mt-2 text-xs text-red-600">{scanError}</p>}
    </Card>
  );
}

export function GuardInsidePage() {
  const { company } = useAuth();
  const { gates, gateId, setGateId, user } = useGuardGates();
  const [items, setItems] = useState(null);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 200);
  const [confirmOut, setConfirmOut] = useState(null);
  const [badgeTarget, setBadgeTarget] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    const cacheKey = `guard:inside:${gateId || 'all'}`;
    try {
      const list = await fetchAll('/gate/current-visitors', gateId ? { gateId } : {});
      setItems(list);
      setOfflineCache(cacheKey, list);
    } catch (e) {
      const cached = await getOfflineCache(cacheKey);
      if (cached) {
        setItems(cached);
      } else {
        show(apiErrorMessage(e, 'Could not load inside list'), 'error');
        setItems([]);
      }
    }
  }, [gateId, show]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['gate:checked_in', 'gate:checked_out', 'visitor:updated'], load);

  const checkout = async (log) => {
    setBusy(true);
    try {
      await client.post('/gate/check-out', { invitationId: log.visitorInvitationId, gateId });
      show(`${log.visitorId?.fullName} checked out`); setConfirmOut(null); load();
    } catch (e) {
      if (!e?.response) {
        await enqueueOfflineAction({
          method: 'POST',
          url: '/gate/check-out',
          data: { invitationId: log.visitorInvitationId, gateId },
        });
        setItems((prev) => (prev || []).filter((x) => x._id !== log._id));
        setConfirmOut(null);
        show(`${log.visitorId?.fullName} queued for check-out (offline)`);
      } else {
        show(apiErrorMessage(e, 'Check-out failed'), 'error');
      }
    } finally { setBusy(false); }
  };
  const clearStale = async () => {
    setClearing(true);
    try {
      const { data } = await client.post('/gate/clear-stale', {});
      show(data.message || `Cleared ${data.data?.cleared ?? 0} previous-day visit(s)`);
      load();
    } catch (e) { show(apiErrorMessage(e, 'Could not clear previous-day visits'), 'error'); }
    finally { setClearing(false); }
  };
  const canClearStale = ['company_admin', 'super_admin', 'security_supervisor'].includes(user?.role);
  const previousDayCount = (items || []).filter((l) => isPreviousDay(l.checkInTime)).length;
  const visible = (items || []).filter((l) => !debouncedSearch || `${l.visitorId?.fullName} ${l.invitation?.referenceId || ''}`.toLowerCase().includes(debouncedSearch.toLowerCase()));

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl sm:text-2xl font-bold text-zinc-900">Currently Inside</h1><p className="text-sm text-zinc-500">{items?.length ?? 0} visitor(s) on premises at your gate.</p></div>
        {canClearStale && previousDayCount > 0 && (
          <Button variant="secondary" loading={clearing} onClick={clearStale}>
            <RefreshCw className="h-4 w-4" /> Clear previous-day visits ({previousDayCount})
          </Button>
        )}
      </div>
      <GateSelector gates={gates} gateId={gateId} onChange={setGateId} compact />
      <ScanCheckoutCard gateId={gateId} onDone={() => load()} show={show} />
      <div className="relative"><Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" /><Input placeholder="Search inside visitors…" value={search} onChange={(e) => setSearch(e.target.value)} className="!pl-10 !py-3" /></div>
      <Card>
        {items === null ? <TableSkeleton rows={5} cols={3} /> : visible.length === 0 ? (
          <EmptyState icon={Users} title="Nobody is inside" message="Checked-in visitors will appear here until they’re checked out." />
        ) : (
          <VirtualList
            items={visible}
            itemHeight={88}
            className="divide-y divide-zinc-200"
            renderItem={(log) => {
              const previousDay = isPreviousDay(log.checkInTime);
              return (
                <div key={log._id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#243B5A] font-medium text-[12px]">{(log.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-zinc-900 flex flex-wrap items-center gap-1.5">
                      {log.visitorId?.fullName}
                      <span className="font-normal text-zinc-500 text-sm">· meets {log.invitation?.hostUserId?.fullName}</span>
                      {log.invitation?.isMultiDay && log.invitation?.visitEndDate && (
                        <span className="rounded border border-[#DCE5EE] bg-[#F3F6F9] px-1.5 py-0.5 text-[10px] font-medium text-[#243B5A]">Multi-day · {fmtDate(log.invitation.visitDate)} – {fmtDate(log.invitation.visitEndDate)}</span>
                      )}
                      {log.isOverstay && (
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${previousDay ? 'border border-red-200 bg-red-50 text-red-700' : 'border border-amber-200 bg-amber-50 text-amber-800'}`}>
                          {previousDay ? 'Previous day' : 'Overdue'}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-zinc-500 flex flex-wrap gap-x-3"><span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{durationMins(log.checkInTime)} · in {fmtDateTime(log.checkInTime)}</span>{log.visitorId?.phone && <span className="font-mono">{log.visitorId.phone}</span>}{log.invitation?.referenceId && <span className="font-mono">{log.invitation.referenceId}</span>}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button variant="secondary" onClick={() => setBadgeTarget(log)}>
                      <Printer className="h-4 w-4" /> Print Badge
                    </Button>
                    <Button variant={confirmOut?._id === log._id ? 'danger' : 'dark'} loading={busy && confirmOut?._id === log._id} onClick={() => (confirmOut?._id === log._id ? checkout(log) : setConfirmOut(log))}>
                      <LogOutIcon className="h-4 w-4" /> {confirmOut?._id === log._id ? 'Tap again to confirm OUT' : 'Check OUT'}
                    </Button>
                  </div>
                </div>
              );
            }}
          />
        )}
      </Card>
      <Modal open={!!badgeTarget} onClose={() => setBadgeTarget(null)} title="Visitor Badge">
        {badgeTarget && (
          <div className="space-y-4">
            <GuardBadge
              visitor={badgeTarget.visitorId}
              hostName={badgeTarget.invitation?.hostUserId?.fullName}
              gateName={badgeTarget.entryGateId?.gateName || badgeTarget.invitation?.gateId?.gateName || ''}
              locationName={badgeTarget.locationId?.locationName || ''}
              checkInTime={badgeTarget.checkInTime}
              referenceId={badgeTarget.invitation?.referenceId}
              companyName={company?.companyName || ''}
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setBadgeTarget(null)}>Close</Button>
              <Button onClick={printBadgeWindow}><Printer className="h-4 w-4" /> Print Badge</Button>
            </div>
          </div>
        )}
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}

export function GuardHistoryPage() {
  const { gates } = useGuardGates();
  const [gateId, setGateId] = useState('');
  const [items, setItems] = useState(null);
  const load = useCallback(async () => {
    try { setItems(await fetchAll('/gate/history', gateId ? { gateId } : {})); } catch { setItems([]); }
  }, [gateId]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['gate:checked_in', 'gate:checked_out'], load);
  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      <div><h1 className="text-xl sm:text-2xl font-bold text-zinc-900">Visitor History</h1><p className="text-sm text-zinc-500">Every check-in and check-out at your gates.</p></div>
      <Field label="Gate">
        <Select value={gateId} onChange={(e) => setGateId(e.target.value)}>
          <option value="">All assigned gates</option>
          {gates.map((gate) => <option key={gate._id} value={gate._id}>{gate.gateName}</option>)}
        </Select>
      </Field>
      <Card>
        {items === null ? <Spinner /> : items.length === 0 ? (
          <EmptyState icon={History} title="No history yet" message="Completed visits at your gates will be listed here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-zinc-50 border-b border-zinc-200"><tr><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase text-zinc-500">Visitor</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase text-zinc-500">Host</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase text-zinc-500">In</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase text-zinc-500">Out</th><th className="px-4 py-3 text-left text-[11px] font-semibold uppercase text-zinc-500">Status</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {items.map((l) => (
                  <tr key={l._id}>
                    <td className="px-4 py-3 text-sm"><span className="font-semibold text-zinc-900 block">{l.visitorId?.fullName}</span><span className="text-xs text-zinc-500">{l.invitation?.referenceId} · {l.entryGateId?.gateName}</span></td>
                    <td className="px-4 py-3 text-sm text-zinc-600">{l.invitation?.hostUserId?.fullName || '—'}</td>
                    <td className="px-4 py-3 text-sm text-zinc-600">{fmtDateTime(l.checkInTime)}<span className="block text-xs text-zinc-500">by {l.checkedInBy?.fullName}</span></td>
                    <td className="px-4 py-3 text-sm text-zinc-600">{l.checkOutTime ? fmtDateTime(l.checkOutTime) : '—'}<span className="block text-xs text-zinc-500">{l.checkedOutBy ? `by ${l.checkedOutBy.fullName}` : ''}</span></td>
                    <td className="px-4 py-3"><Badge status={l.status === 'inside' ? 'checked_in' : 'checked_out'}>{l.status === 'inside' ? 'Inside' : 'Out'}</Badge>{l.manualCorrection && <span className="block text-[11px] text-[#52647A] mt-1">Manual correction</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function GuardWalkInPage() {
  const { gates, gateId, setGateId, user } = useGuardGates();
  const [employees, setEmployees] = useState([]);
  const [locations, setLocations] = useState([]);
  const emptyWalkIn = {
    visitorName: '', visitorPhone: '', visitorEmail: '', visitorOrganization: '', vehicleNumber: '',
    accompanyingCount: 0, accompanyingNames: [], idProofType: '', idProofLast4: '',
    hostUserId: '', purpose: '', locationId: '', gateId: '',
  };
  const [form, setForm] = useState(emptyWalkIn);
  const [result, setResult] = useState(null);
  const [liveDecision, setLiveDecision] = useState(null);
  const [entryBusy, setEntryBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { toast, show } = useToast();

  useSocketEvent(['approval:decided', 'gate:expected_updated', 'gate:checked_in'], (payload) => {
    if (!result?.invitation?._id || !payload?.invitationId) return;
    if (String(payload.invitationId) !== String(result.invitation._id)) return;
    if (payload.status === 'approved') {
      setLiveDecision({ status: 'approved', message: payload.message || 'Entry approved by host' });
      show('Walk-in approved — you can allow entry now');
    } else if (payload.status === 'rejected') {
      setLiveDecision({ status: 'rejected', reason: payload.rejectionReason || '', message: payload.message || 'Entry rejected by host' });
      show('Walk-in entry was rejected', 'error');
    } else if (payload.status === 'checked_in') {
      setLiveDecision({ status: 'checked_in', message: 'Checked in — visitor is inside' });
    }
  });

  const giveEntryNow = async () => {
    if (!result?.invitation?._id) return;
    setEntryBusy(true);
    try {
      const { data } = await client.post('/gate/check-in', {
        invitationId: result.invitation._id,
        gateId: form.gateId || gateId,
        via: 'walk_in',
      });
      setResult((r) => ({ ...r, log: data.data.log, invitation: data.data.invitation }));
      setLiveDecision({ status: 'checked_in', message: 'Checked in — visitor is inside' });
      show('Visitor checked in');
    } catch (e) {
      show(apiErrorMessage(e, 'Could not check in visitor'), 'error');
    } finally {
      setEntryBusy(false);
    }
  };

  useEffect(() => {
    fetchAll('/users').then((us) => setEmployees(us.filter((u) => COMPANY_STAFF_ROLES.includes(u.role) && u.status !== 'suspended'))).catch(() => {});
    fetchAll('/locations').then(setLocations).catch(() => {});
  }, []);
  useEffect(() => { if (gateId) setForm((f) => ({ ...f, gateId })); }, [gateId]);
  useEffect(() => {
    const g = gates.find((x) => x._id === form.gateId);
    if (g) setForm((f) => ({ ...f, locationId: (typeof g.locationId === 'object' ? g.locationId._id : g.locationId) || f.locationId }));
  }, [form.gateId, gates]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const setAccompanyingCount = (next) => {
    const count = Math.max(0, Math.min(20, Number(next) || 0));
    setForm((f) => {
      const names = [...f.accompanyingNames];
      while (names.length < count) names.push('');
      return { ...f, accompanyingCount: count, accompanyingNames: names };
    });
  };
  const setGuestName = (idx, value) => {
    setForm((f) => {
      const names = [...f.accompanyingNames];
      names[idx] = value;
      return { ...f, accompanyingNames: names };
    });
  };
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!isValidIndianPhone(form.visitorPhone)) { setError('Enter a valid 10-digit mobile number'); return; }
    if (!form.visitorName.trim()) { setError('Please enter the visitor full name'); return; }
    if (form.visitorEmail.trim() && !isValidEmail(form.visitorEmail)) { setError('Enter a valid email address'); return; }
    if (!form.hostUserId) { setError('Please select a person to meet (host)'); return; }
    if (!form.gateId) { setError('Please select your gate'); return; }
    if (!form.locationId) { setError('Please select a location'); return; }
    const selectedLoc = locations.find((l) => l._id === form.locationId);
    if (selectedLoc && selectedLoc.activationStatus !== 'active') { setError('Selected location is inactive. Please choose an active location.'); return; }
    const selectedGate = gates.find((g) => g._id === form.gateId);
    if (selectedGate && selectedGate.status !== 'active') { setError('Selected gate is inactive. Please choose an active gate.'); return; }
    if (form.idProofType && form.idProofLast4.trim().length !== 4) {
      setError('Enter the last 4 characters of the selected ID, or clear the ID type.');
      return;
    }
    const guestNames = form.accompanyingNames.slice(0, form.accompanyingCount).map((n) => n.trim());
    if (form.accompanyingCount > 0 && guestNames.some((n) => !n)) {
      setError('Please enter the full name of each accompanying guest.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await client.post('/gate/walk-in', {
        ...form, visitorPhone: `+91${phoneDigits(form.visitorPhone)}`,
        accompanyingNames: guestNames,
        idProofLast4: form.idProofLast4.trim().toUpperCase(),
      });
      setResult(data.data);
      show(data.message || 'Walk-in submitted');
    } catch (err) { setError(apiErrorMessage(err, 'Could not register walk-in')); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4 max-w-2xl mx-auto">
      <div><h1 className="text-xl sm:text-2xl font-bold text-zinc-900">Walk-in Registration</h1><p className="text-sm text-zinc-500">Visitor arrived without an invitation? Register them — the host must approve before entry (unless your company auto-approves walk-ins).</p></div>
      <GateSelector gates={gates} gateId={gateId} onChange={(id) => { setGateId(id); }} />
      {result ? (
        <Card className="p-6 text-center">
          {result.log ? (
            <>
              <CheckCircle2 className="mx-auto h-14 w-14 text-zinc-900" />
              <h2 className="mt-3 text-xl font-bold text-zinc-900">Walk-in approved &amp; checked in</h2>
              <p className="mt-1 text-sm text-zinc-500">{result.visitor?.fullName} is now inside. Reference {result.invitation?.referenceId}.</p>
            </>
          ) : liveDecision?.status === 'approved' ? (
            <>
              <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
              <h2 className="mt-3 text-[18px] font-semibold text-[#243B5A]">Entry approved!</h2>
              <p className="mt-1 text-sm text-zinc-600">Reference <b className="font-mono">{result.invitation?.referenceId}</b> · {result.visitor?.fullName} is approved by the host.</p>
              <p className="mt-1 text-xs text-zinc-500">No OTP or QR needed — click below to allow entry and check them in.</p>
              <div className="mt-4">
                <Button loading={entryBusy} onClick={giveEntryNow} className="!px-5 !py-3">
                  <UserCheck className="h-4 w-4" /> Give entry &amp; check in
                </Button>
              </div>
            </>
          ) : liveDecision?.status === 'rejected' ? (
            <>
              <XCircle className="mx-auto h-12 w-12 text-[#991B1B]" />
              <h2 className="mt-3 text-[18px] font-semibold text-[#991B1B]">Entry rejected</h2>
              <p className="mt-1 text-sm text-zinc-600">Reference <b className="font-mono">{result.invitation?.referenceId}</b> · {result.visitor?.fullName} was not approved.</p>
              {liveDecision.reason && <p className="mt-1 text-sm font-medium text-[#991B1B]">Reason: {liveDecision.reason}</p>}
              <p className="mt-1 text-xs text-zinc-500">Do not admit this visitor.</p>
            </>
          ) : (
            <>
              <Clock className="mx-auto h-12 w-12 text-[#243B5A]" />
              <h2 className="mt-3 text-[18px] font-semibold text-[#243B5A]">Approval requested</h2>
              <p className="mt-1 text-sm text-zinc-600">Reference <b className="font-mono">{result.invitation?.referenceId}</b> · {result.visitor?.fullName} is waiting at your gate.</p>
              <p className="mt-2 text-sm text-zinc-500">No OTP or QR is needed for walk-ins. As soon as the host approves or rejects, the decision will appear live here and under <b>Expected</b>.</p>
            </>
          )}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/guard/expected"><Button variant="secondary"><Eye className="h-4 w-4" /> View Expected</Button></Link>
            <Button onClick={() => { setResult(null); setLiveDecision(null); setForm({ ...emptyWalkIn, locationId: form.locationId, gateId: form.gateId }); }}>Register another</Button>
          </div>
        </Card>
      ) : (
        <Card className="p-5">
          <form onSubmit={submit} noValidate className="space-y-4">
            {error && <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-[13px] font-medium text-[#991B1B]">{error}</div>}
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Visitor name" required><Input required value={form.visitorName} onChange={set('visitorName')} placeholder="Full name" className="!py-3" /></Field>
              <Field label="Mobile number" required><PhoneInput required value={form.visitorPhone} onChange={set('visitorPhone')} className="!py-3" /></Field>
              <Field label="Email (optional)"><Input type="email" value={form.visitorEmail} onChange={set('visitorEmail')} placeholder="visitor@example.com" className="!py-3" /></Field>
              <Field label="Organization"><Input value={form.visitorOrganization} onChange={set('visitorOrganization')} placeholder="Company" className="!py-3" /></Field>
              <Field label="Vehicle number"><Input value={form.vehicleNumber} onChange={set('vehicleNumber')} placeholder="GJ 05 AB 1234" className="!py-3" /></Field>
              <Field label="Accompanying guests" hint="0 if arriving alone">
                <div className="inline-flex items-center rounded-md border border-[#DCE5EE] bg-white overflow-hidden">
                  <button type="button" aria-label="Decrease accompanying guests" disabled={form.accompanyingCount <= 0} onClick={() => setAccompanyingCount(form.accompanyingCount - 1)} className="px-3.5 py-2.5 text-[15px] font-semibold text-[#243B5A] hover:bg-[#F3F6F9] disabled:opacity-40">−</button>
                  <input type="text" inputMode="numeric" aria-label="Accompanying guests count" value={form.accompanyingCount} onChange={(e) => setAccompanyingCount(e.target.value.replace(/[^\d]/g, ''))} className="w-14 border-x border-[#DCE5EE] py-2.5 text-center text-[13px] font-semibold tabular-nums text-[#243B5A] focus:outline-none" />
                  <button type="button" aria-label="Increase accompanying guests" disabled={form.accompanyingCount >= 20} onClick={() => setAccompanyingCount(form.accompanyingCount + 1)} className="px-3.5 py-2.5 text-[15px] font-semibold text-[#243B5A] hover:bg-[#F3F6F9] disabled:opacity-40">+</button>
                </div>
              </Field>
            </div>
            {form.accompanyingCount > 0 && (
              <div className="grid sm:grid-cols-2 gap-3 rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-3.5">
                {Array.from({ length: form.accompanyingCount }).map((_, idx) => (
                  <Field key={idx} label={`Guest ${idx + 1} full name`} required>
                    <Input required maxLength={100} value={form.accompanyingNames[idx] || ''} onChange={(e) => setGuestName(idx, e.target.value)} placeholder={`Full name of guest ${idx + 1}`} />
                  </Field>
                ))}
              </div>
            )}
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Govt / Company ID type (optional)">
                <Select value={form.idProofType} onChange={(e) => setForm({ ...form, idProofType: e.target.value, ...(e.target.value ? {} : { idProofLast4: '' }) })} className="!py-3">
                  <option value="">None / Not provided</option>
                  {Object.entries(ID_PROOF_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </Select>
              </Field>
              <Field label="Last 4 digits of ID" hint="Only last 4 characters">
                <Input maxLength={4} disabled={!form.idProofType} value={form.idProofLast4} onChange={(e) => setForm({ ...form, idProofLast4: e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() })} placeholder={form.idProofType ? 'e.g. 1234' : 'Select ID type first'} className="font-mono uppercase tracking-widest !py-3" />
              </Field>
            </div>
            <Field label="Person to meet" required>
              <Select required value={form.hostUserId} onChange={set('hostUserId')} className="!py-3">
                <option value="">Select employee / manager…</option>
                {employees.map((u) => <option key={u._id} value={u._id}>{u.fullName}{u.department ? ` — ${u.department}` : ''}</option>)}
              </Select>
            </Field>
            <Field label="Purpose of visit"><Textarea value={form.purpose} onChange={set('purpose')} placeholder="e.g. Deliver documents, interview…" /></Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Location" required>
                <Select required value={form.locationId} onChange={set('locationId')}>
                  <option value="">Select…</option>
                  {locations.map((l) => <option key={l._id} value={l._id} disabled={l.activationStatus !== 'active'}>{l.locationName}{l.activationStatus !== 'active' ? ' (inactive)' : ''}</option>)}
                </Select>
              </Field>
              <Field label="Gate" required>
                <Select required value={form.gateId} onChange={set('gateId')}>
                  <option value="">Select gate…</option>
                  {gates.map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}
                </Select>
              </Field>
            </div>
            <Button type="submit" loading={busy} disabled={!gateId} className="w-full !py-4 !text-base"><UserPlus className="h-5 w-5" /> Request approval & register walk-in</Button>
          </form>
        </Card>
      )}
      <Toast toast={toast} />
    </div>
  );
}

export function GuardProfilePage() {
  const { user, company, logout } = useAuth();
  const navigate = useNavigate();
  const handleLogout = async () => { await logout(); navigate('/login'); };
  const gateNames = (user?.assignedGates || []).map((g) => (typeof g === 'object' ? `${g.gateName || ''}` : g)).filter(Boolean);
  const { canInstall, install } = useGuardInstallPrompt();
  return (
    <div className="space-y-4 max-w-xl mx-auto">
      <h1 className="text-xl sm:text-2xl font-bold text-zinc-900">Profile</h1>
      {canInstall && (
        <Card className="p-4 flex items-center justify-between gap-3">
          <div><p className="font-semibold text-zinc-900">Install EntryMate Guard</p><p className="text-xs text-zinc-500">Add the Guard app to your home screen for quick access.</p></div>
          <Button type="button" onClick={install}><Download className="h-4 w-4" /> Install Guard App</Button>
        </Card>
      )}
      <Card className="p-5">
        <div className="flex items-center gap-4">
          <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-zinc-900 text-white text-lg font-bold">{(user?.fullName || 'User').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
          <div>
            <p className="text-lg font-bold text-zinc-900">{user?.fullName}</p>
            <p className="text-sm text-zinc-500 capitalize">{user?.role?.replace(/_/g, ' ')}{user?.employeeId ? ` · ${user.employeeId}` : ''}</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="rounded-xl bg-zinc-50 px-3.5 py-2.5"><p className="text-[11px] font-semibold uppercase text-zinc-500 flex items-center gap-1"><Building2 className="h-3 w-3" />Company</p><p className="font-semibold text-zinc-900 mt-0.5">{company?.companyName || '—'}</p></div>
          <div className="rounded-xl bg-zinc-50 px-3.5 py-2.5"><p className="text-[11px] font-semibold uppercase text-zinc-500 flex items-center gap-1"><Phone className="h-3 w-3" />Phone</p><p className="font-semibold text-zinc-900 mt-0.5">{user?.phone || '—'}</p></div>
          <div className="rounded-xl bg-zinc-50 px-3.5 py-2.5 sm:col-span-2"><p className="text-[11px] font-semibold uppercase text-zinc-500">Assigned gates (verify only here)</p><p className="font-semibold text-zinc-900 mt-0.5">{gateNames.length ? gateNames.join(' · ') : 'Contact your supervisor to assign gates'}</p></div>
        </div>
        <Button variant="danger" className="mt-5 w-full" onClick={handleLogout}><LogOutIcon className="h-4 w-4" /> Log out</Button>
        <p className="mt-3 text-center text-xs text-zinc-500">Every verification & check-in you perform is recorded against your guard ID.</p>
      </Card>
    </div>
  );
}
