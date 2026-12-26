import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'react-qr-code';
import {
  Users, UserCheck, Clock, LogOut as LogOutIcon, Hourglass, MapPin, DoorOpen, Plus, Search, Link2, Copy, Check,
  ShieldCheck, CalendarDays, Building2, Phone, Mail, XCircle, CheckCircle2, Printer, RefreshCw, Download, FileSpreadsheet,
  Pencil, Power, Trash2, UserPlus, Eye, Ban, Settings as SettingsIcon, CreditCard, AlertCircle, ArrowRight,
} from 'lucide-react';
import client, { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useSocketEvent } from '../context/SocketContext';
import { companyDestinations } from '../components/companyDestinations';
import AnimatedNumber from '../components/AnimatedNumber';
import LinkDetailsModal from '../components/LinkDetailsModal';
import { Badge, Button, Card, ConfirmModal, EmptyState, Field, Input, Modal, PageHeader, PhoneInput, Select, Spinner, StatCard, TableSkeleton, Textarea, Toast, inputCls, isValidEmail, isValidIndianPhone, phoneDigits, tdCls, thCls, useToast } from '../components/ui';
import { IN_RUPEE, fmtDate, fmtDateTime, durationMins, todayISO, statusLabel, formatIdProof, formatAccompanying, COMPANY_STAFF_ROLES, isHrOrManager } from '../utils/format';
import { useDebounce } from '../utils/useDebounce';

async function fetchAll(url, params = {}) {
  const { data } = await client.get(url, { params: { limit: 100, ...params } });
  return data.data || [];
}

function toDateInputValue(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function toTimeInputValue(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^\d{2}:\d{2}$/.test(raw)) return raw;
  const match = raw.match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])$/);
  if (!match) return '';
  let hours = Number(match[1]);
  const minutes = match[2];
  const meridiem = match[3].toLowerCase();
  if (meridiem === 'pm' && hours !== 12) hours += 12;
  if (meridiem === 'am' && hours === 12) hours = 0;
  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

// ---------- Shared selects ----------
function useLocationsGates() {
  const [locations, setLocations] = useState([]);
  const [gates, setGates] = useState([]);
  const [users, setUsers] = useState([]);
  const load = useCallback(async () => {
    const [locs, gts, us] = await Promise.all([
      fetchAll('/locations').catch(() => []),
      fetchAll('/gates').catch(() => []),
      fetchAll('/users').catch(() => []),
    ]);
    setLocations(locs); setGates(gts); setUsers(us);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { locations, gates, users, load, setLocations, setGates, setUsers };
}

// ---------------- Dashboard ----------------
export function CompanyDashboard() {
  const { user, company } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [date, setDate] = useState('');
  const [exitTarget, setExitTarget] = useState(null);
  const [exiting, setExiting] = useState(false);
  const [approvalBusyId, setApprovalBusyId] = useState('');
  const [clearingStale, setClearingStale] = useState(false);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [issuedPass, setIssuedPass] = useState(null);
  const { toast, show } = useToast();
  const isAdmin = user?.role === 'company_admin';
  const isManager = isHrOrManager(user?.role);
  const canManage = isAdmin || isManager;

  const load = useCallback(async () => {
    try {
      const { data: d } = await client.get('/companies/dashboard', { params: date ? { date } : {} });
      setData(d.data); setError('');
    } catch (e) { setError(apiErrorMessage(e, 'Could not load dashboard')); }
  }, [date]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent(['visitor:updated', 'approval:new', 'approval:decided', 'gate:checked_in', 'gate:checked_out', 'gate:updated'], load);

  const exitVisitor = async () => {
    if (!exitTarget) return;
    const invId = exitTarget.invitation?._id || exitTarget.visitorInvitationId?._id || exitTarget.visitorInvitationId;
    if (!invId) return;
    setExiting(true);
    try {
      await client.post(`/visitors/${invId}/check-out`, {});
      show(`${exitTarget.visitorId?.fullName || 'Visitor'} checked out`);
      setExitTarget(null);
      load();
    } catch (e) {
      show(apiErrorMessage(e, 'Could not exit visitor'), 'error');
    } finally {
      setExiting(false);
    }
  };

  const clearStale = async () => {
    setClearingStale(true);
    try {
      const { data: res } = await client.post('/gate/clear-stale', {});
      show(res.message || `Cleared ${res.data?.cleared ?? 0} previous-day visit(s)`);
      load();
    } catch (e) {
      show(apiErrorMessage(e, 'Could not clear previous-day visits'), 'error');
    } finally {
      setClearingStale(false);
    }
  };

  const quickApprove = async (inv) => {
    setApprovalBusyId(inv._id);
    try {
      const gateId = inv.gateId?._id || inv.gateId;
      const { data: res } = await client.post(`/approvals/${inv._id}/approve`, gateId ? { gateId } : {});
      if (inv.invitationSource !== 'walk_in' && res.data.gatePass && (res.data.gatePass.otp || res.data.gatePass.qrToken)) {
        show(`Approved ${inv.visitorId?.fullName || inv.referenceId}. Gate pass issued.`);
        setIssuedPass({ ...res.data.gatePass, referenceId: inv.referenceId, invitation: inv });
      } else {
        show(`Approved ${inv.visitorId?.fullName || inv.referenceId}. Guard notified to allow entry.`);
      }
      load();
    } catch (e) {
      show(apiErrorMessage(e, 'Could not approve request'), 'error');
    } finally {
      setApprovalBusyId('');
    }
  };

  const quickReject = async () => {
    if (!rejectTarget) return;
    setApprovalBusyId(rejectTarget._id);
    try {
      await client.post(`/approvals/${rejectTarget._id}/reject`, { reason: rejectReason });
      show('Request rejected.');
      setRejectTarget(null);
      setRejectReason('');
      load();
    } catch (e) {
      show(apiErrorMessage(e, 'Could not reject request'), 'error');
    } finally {
      setApprovalBusyId('');
    }
  };

  const viewExpectedPass = async (inv) => {
    try {
      const { data: res } = await client.post(`/visitors/${inv._id}/regenerate-pass`);
      setIssuedPass({ ...res.data, invitation: inv });
    } catch (e) {
      show(apiErrorMessage(e, 'Could not load gate pass'), 'error');
    }
  };
  const pendingCount = data?.pendingApprovals ?? 0;
  const pendingPreview = (data?.pendingApprovalList || []).slice(0, 3);
  const pendingRemaining = Math.max(0, pendingCount - pendingPreview.length);
  const insideCount = data?.currentlyInside ?? 0;
  const insidePreview = (data?.insideVisitors || []).slice(0, 3);
  const insideRemaining = Math.max(0, insideCount - insidePreview.length);
  const expectedCount = data?.expectedTodayCount ?? data?.expectedTodayList?.length ?? 0;
  return (
    <div className="company-dashboard role-dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="dashboard-eyebrow">{company?.companyName || 'Company workspace'}</p>
          <h1>Welcome, {user?.fullName?.split(' ')[0] || 'there'}</h1>
          <p>{canManage ? 'Your office activity and tasks in one place.' : 'Your visitor workspace at a glance.'}</p>
        </div>
        <label className="dashboard-date">
          <span>Activity date</span>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="!w-auto" />
        </label>
      </div>
      {error && <div className="mb-4 rounded-md bg-red-50 border border-red-200 px-4 py-3 text-[13px] text-[#991B1B]">{error}</div>}
      {!data && !error && <Spinner label="Loading activity…" />}
      <div className="dashboard-columns">
      <div className="dashboard-main-column">
      {data && (
        <>
          <div className="dashboard-metrics grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatCard animated icon={Users} label={date ? 'Visitors on date' : 'Visitors across all dates'} value={data.visitorsToday} />
            <StatCard animated icon={UserCheck} label="Approved visits" value={data.expectedVisitors} sub={date ? 'For selected date' : 'Across all dates'} />
            <StatCard
              animated
              icon={Clock}
              label="Currently inside"
              value={data.currentlyInside}
              sub={insideCount > 0 ? 'Live now — open list' : 'No one inside'}
              className={`dashboard-inside-metric ${insideCount > 0 ? 'is-live' : ''}`}
              to="/app/visitors?status=checked_in"
              linkLabel={`Currently inside: ${insideCount}. Open inside visitors.`}
            />
            <StatCard
              animated
              icon={Hourglass}
              label="Pending approvals"
              value={data.pendingApprovals}
              sub={pendingCount > 0 ? 'Action needed — open queue' : 'All clear'}
              className={`dashboard-pending-metric ${pendingCount > 0 ? 'is-attention' : ''}`}
              to="/app/approvals"
              linkLabel={`Pending approvals: ${pendingCount}. Open approval queue.`}
            />
          </div>

          <Card className="mt-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCE5EE]">
              <div>
                <h3 className="text-[15px] font-semibold text-[#243B5A] flex items-center gap-2">
                  {date ? `Expected on ${fmtDate(date)}` : 'Expected today'}
                  <span className="inline-flex items-center justify-center rounded-full bg-[#F3F6F9] border border-[#DCE5EE] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#243B5A]">
                    Total {expectedCount}
                  </span>
                </h3>
                <p className="text-[12px] text-[#52647A]">Approved visitors scheduled to arrive {date ? 'on the selected date' : 'today'}.</p>
              </div>
              <Link to={`/app/visitors?status=approved&date=${date || todayISO()}`} className="text-[12px] font-medium text-[#416B95] hover:underline">
                View all approved
              </Link>
            </div>
            {data.expectedTodayList?.length ? (
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {data.expectedTodayList.slice(0, 4).map((inv) => {
                  const hostId = inv.hostUserId?._id || inv.hostUserId;
                  const canViewPass = isAdmin || (hostId && user?._id && String(hostId) === String(user._id)) || (isManager && inv.createdBy && String(inv.createdBy) === String(user._id));
                  return (
                    <div key={inv._id} className="flex items-center justify-between gap-3 rounded-lg border border-[#DCE5EE] bg-[#F3F6F9]/60 px-3.5 py-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#DCE5EE] bg-white text-[#243B5A] text-[11px] font-semibold">
                          {(inv.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#243B5A] truncate">
                            {inv.visitorId?.fullName}
                            {inv.visitorId?.organization && <span className="font-normal text-[#52647A]"> · {inv.visitorId.organization}</span>}
                          </p>
                          <p className="text-[12px] text-[#52647A] truncate">
                            {inv.expectedArrival || 'Anytime'} · Meets {inv.hostUserId?.fullName || '—'} · {inv.gateId?.gateName || 'Gate'}
                          </p>
                          <p className="text-[11px] font-mono text-[#52647A]">{inv.referenceId}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {inv.invitationSource === 'walk_in' ? (
                          <Badge status="approved">Walk-in approved</Badge>
                        ) : canViewPass ? (
                          <Button variant="secondary" className="!px-2.5 !py-1.5 !text-[12px]" onClick={() => viewExpectedPass(inv)}>
                            <RefreshCw className="h-3.5 w-3.5" /> Pass
                          </Button>
                        ) : (
                          <Badge status="approved" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-5 text-center text-[13px] text-[#52647A]">
                No approved visitors expected {date ? 'on this date' : 'today'}.
              </p>
            )}
            {expectedCount > 4 && <div className="dashboard-more-footer">
              <Link to={`/app/visitors?status=approved&date=${date || todayISO()}`} className="dashboard-more-button">
                More ({expectedCount - 4}) <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>}
          </Card>

        </>
      )}
      <section className="dashboard-hub" aria-label="Workspace tools">
        {companyDestinations(user, data?.pendingApprovals).map((group) => (
          <div className="dashboard-hub-group" key={group.title}>
            <h2>{group.title}</h2>
            <div className="dashboard-hub-grid">
              {group.items.map(({ to, icon: Icon, title, description, primary, count }) => (
                <Link key={to} to={to} className={`dashboard-hub-card ${primary ? 'dashboard-hub-primary' : ''}`}>
                  <span className="dashboard-hub-icon"><Icon size={20} strokeWidth={1.8} /></span>
                  <span className="dashboard-hub-copy">
                    <span className="dashboard-hub-title">{title}{count > 0 && <span className="dashboard-hub-count"><AnimatedNumber value={count} /></span>}</span>
                    <span className="dashboard-hub-description">{description}</span>
                  </span>
                  <span className="dashboard-hub-arrow" aria-hidden="true">→</span>
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>
      {data && (
        <>
          <div className={`dashboard-panels mt-6 grid gap-4 ${canManage ? 'lg:grid-cols-3' : ''}`}>
            <Card className={`p-5 ${canManage ? 'lg:col-span-2' : ''}`}>
              <div className="flex items-center justify-between pb-3 border-b border-[#DCE5EE]">
                <h3 className="text-[14px] font-semibold text-[#243B5A]">Recent visitor activity</h3>
                <Link to="/app/visitors" className="text-[12px] font-medium text-[#243B5A] hover:underline">View all</Link>
              </div>
              <div className="divide-y divide-[#DCE5EE]">
                {data.recentActivity?.length ? data.recentActivity.map((inv) => (
                  <div key={inv._id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#243B5A] text-[11px] font-medium">
                      {(inv.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
                    </span>
                    <div className="flex-1 min-w-[160px]">
                      <p className="dashboard-visitor-name text-[13px] font-medium text-[#243B5A]">{inv.visitorId?.fullName} <span className="font-normal text-[#52647A]">· meets {inv.hostUserId?.fullName}</span></p>
                      <p className="text-[12px] text-[#52647A]"><span className="font-mono">{inv.referenceId}</span> · {inv.isMultiDay && inv.visitEndDate ? `${fmtDate(inv.visitDate)} – ${fmtDate(inv.visitEndDate)}` : `${fmtDate(inv.visitDate)} ${inv.expectedArrival}`} · {inv.locationId?.locationName} / {inv.gateId?.gateName}</p>
                    </div>
                    <Badge status={inv.approvalStatus} />
                  </div>
                )) : <p className="py-8 text-center text-[13px] text-[#52647A]">No visitor activity yet. Create your first invitation.</p>}
              </div>
            </Card>
            {canManage && <Card className="p-5">
              <h3 className="text-[14px] font-semibold text-[#243B5A] pb-3 border-b border-[#DCE5EE]">Office &amp; gates</h3>
              <div className="mt-3 space-y-2.5 text-[13px]">
                <p className="flex justify-between"><span className="text-[#52647A] flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5" />Office</span><b className="font-semibold text-[#243B5A] truncate max-w-[160px]">{data.locations?.[0]?.locationName || company?.companyName}</b></p>
                <p className="flex justify-between"><span className="text-[#52647A] flex items-center gap-1.5"><DoorOpen className="h-3.5 w-3.5" />Active gates</span><b className="font-semibold tabular-nums text-[#243B5A]"><AnimatedNumber value={data.activeGates} /></b></p>
              </div>
              <div className="mt-4 border-t border-[#DCE5EE] pt-3 space-y-2">
                {(data.gates || []).slice(0, 5).map((g) => (
                  <div key={g._id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] text-[#243B5A]">{g.gateName}</span>
                    <Badge status={g.status} />
                  </div>
                ))}
                {!(data.gates || []).length && <p className="text-[12px] text-[#52647A]">No gates configured yet.</p>}
              </div>
              {isAdmin && (
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <Link to="/app/gates" className="rounded-md border border-[#DCE5EE] bg-white px-3 py-2 text-center text-[12px] font-medium text-[#243B5A] hover:bg-[#F3F6F9] transition-colors">Manage Gates</Link>
                  <Link to="/app/settings" className="rounded-md border border-[#DCE5EE] bg-white px-3 py-2 text-center text-[12px] font-medium text-[#243B5A] hover:bg-[#F3F6F9] transition-colors">Office Settings</Link>
                </div>
              )}
            </Card>}
          </div>
        </>
      )}
      </div>
      {data && <aside className="dashboard-right-column" aria-label="Live dashboard activity">
          <div className="dashboard-priority-grid">
          <section
            className={`dashboard-priority ${pendingCount > 0 ? 'is-action-needed' : 'is-clear'}`}
            aria-label={`Pending approvals: ${pendingCount} waiting`}
          >
            {pendingCount > 0 ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 px-5 pb-4 pt-5">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E7B75B] bg-[#FDE9BD] text-[#8A4B00]">
                      <AlertCircle className="h-5 w-5" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#5C3600]">
                          Pending approvals
                        </h2>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7B75B] bg-[#FDE9BD] px-2 py-0.5 text-[11px] font-semibold text-[#7A4A00]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#B45309]" aria-hidden="true" />
                          Total {pendingCount}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[#7A5A1E]">
                        Review walk-ins and self-registrations before visitors reach the gate.
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/app/approvals"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#243B5A] px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#1A2C45]"
                  >
                    {pendingCount === 1 ? 'Review request' : `Review all ${pendingCount}`}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
                {pendingPreview.length > 0 && (
                  <div className="border-t border-[#EED9A8] px-5">
                    <div className="divide-y divide-[#EED9A8]">
                      {pendingPreview.map((inv) => (
                        <div key={inv._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            {inv.visitorId?.photograph ? (
                              <img src={inv.visitorId.photograph} alt="" className="h-9 w-9 shrink-0 rounded-md border border-[#E7B75B] object-cover" />
                            ) : (
                              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#E7B75B] bg-[#FDE9BD] text-[11px] font-semibold text-[#7A4A00]">
                                {(inv.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-[#5C3600]">
                                {inv.visitorId?.fullName}
                                {inv.visitorId?.organization && <span className="font-normal text-[#7A5A1E]"> · {inv.visitorId.organization}</span>}
                              </p>
                              <p className="truncate text-[12px] text-[#7A5A1E]">
                                Meets {inv.hostUserId?.fullName || '—'} · {inv.isMultiDay && inv.visitEndDate ? `${fmtDate(inv.visitDate)} – ${fmtDate(inv.visitEndDate)}` : `${fmtDate(inv.visitDate)} ${inv.expectedArrival}`}
                              </p>
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[#7A5A1E]">
                                <span className="font-mono">{inv.referenceId}</span>
                                <span className={`font-medium capitalize ${inv.invitationSource === 'walk_in' ? 'text-[#8A4B00]' : ''}`}>
                                  · {inv.invitationSource?.replace(/_/g, ' ')}
                                </span>
                                {inv.gateId?.gateName && <span>· {inv.gateId.gateName}</span>}
                              </p>
                            </div>
                          </div>
                          {inv.canAction ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Button
                                className="!px-2.5 !py-1.5 !text-[12px]"
                                loading={approvalBusyId === inv._id}
                                disabled={!!approvalBusyId}
                                onClick={() => quickApprove(inv)}
                              >
                                <Check className="h-3.5 w-3.5" /> Approve
                              </Button>
                              <Button
                                variant="danger"
                                className="!px-2.5 !py-1.5 !text-[12px]"
                                disabled={!!approvalBusyId}
                                onClick={() => { setRejectTarget(inv); setRejectReason(''); }}
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </Button>
                            </div>
                          ) : (
                            <Badge status="pending_approval" />
                          )}
                        </div>
                      ))}
                    </div>
                    {pendingRemaining > 0 && (
                      <Link
                        to="/app/approvals"
                        className="dashboard-more-button"
                      >
                        More ({pendingRemaining}) <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DCE5EE] bg-[#F3F6F9] text-[#416B95]">
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-[#243B5A]">Pending approvals · Total {pendingCount}</h2>
                    <p className="text-[12px] text-[#52647A]">You&apos;re all caught up. New requests will appear here instantly.</p>
                  </div>
                </div>
                <Link to="/app/approvals" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#416B95] hover:underline">
                  Open approvals <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </section>

          <section
            className={`dashboard-priority dashboard-inside ${insideCount > 0 ? 'is-occupied' : 'is-clear'}`}
            aria-label={`Currently inside: ${insideCount} visitors`}
          >
            {insideCount > 0 ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 px-5 pb-4 pt-5">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#C5D9EA] bg-[#DCE7F1] text-[#355B80]">
                      <DoorOpen className="h-5 w-5" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[#243B5A]">
                          Currently inside
                        </h2>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C5D9EA] bg-[#DCE7F1] px-2 py-0.5 text-[11px] font-semibold text-[#355B80]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#416B95]" aria-hidden="true" />
                          Total {insideCount}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] text-[#52647A]">
                        {isAdmin ? 'End any meeting to mark the visitor checked out.' : 'Your visitors currently inside.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isAdmin && data.previousDayInside > 0 && (
                      <Button variant="secondary" className="!px-3 !py-2 !text-[12px]" loading={clearingStale} onClick={clearStale}>
                        <RefreshCw className="h-3.5 w-3.5" /> Clear previous-day visits
                      </Button>
                    )}
                    <Link
                      to="/app/visitors?status=checked_in"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#416B95] px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#355B80]"
                    >
                      {insideCount === 1 ? 'View visitor' : 'View all inside'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
                {insidePreview.length > 0 && (
                  <div className="border-t border-[#D6E4F0] px-5">
                    <div className="divide-y divide-[#D6E4F0]">
                      {insidePreview.map((log) => {
                        const inv = log.invitation;
                        const host = inv?.hostUserId;
                        const isOwnMeeting = host?._id && user?._id && String(host._id) === String(user._id);
                        return (
                          <div key={log._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                            <div className="flex min-w-0 flex-1 items-center gap-3">
                              {log.visitorId?.photograph ? (
                                <img src={log.visitorId.photograph} alt="" className="h-9 w-9 shrink-0 rounded-md border border-[#C5D9EA] object-cover" />
                              ) : (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#C5D9EA] bg-[#DCE7F1] text-[11px] font-semibold text-[#243B5A]">
                                  {(log.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
                                </span>
                              )}
                              <div className="min-w-0">
                                <p className="flex flex-wrap items-center gap-1.5 truncate text-[13px] font-semibold text-[#243B5A]">
                                  {log.visitorId?.fullName}
                                  {log.visitorId?.organization && <span className="font-normal text-[#52647A]"> · {log.visitorId.organization}</span>}
                                  {log.isOverstay && (
                                    <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${new Date(log.checkInTime) < new Date(new Date().setHours(0, 0, 0, 0)) ? 'border border-red-200 bg-red-50 text-red-700' : 'border border-amber-200 bg-amber-50 text-amber-800'}`}>
                                      {new Date(log.checkInTime) < new Date(new Date().setHours(0, 0, 0, 0)) ? 'Previous day' : 'Overdue'}
                                    </span>
                                  )}
                                </p>
                                <p className="truncate text-[12px] text-[#52647A]">
                                  {isOwnMeeting ? 'Your meeting' : `Meets ${host?.fullName || '—'}`}
                                  {inv?.purpose ? ` · ${inv.purpose}` : ''}
                                </p>
                                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[#52647A]">
                                  <span className="font-medium text-[#243B5A]">{durationMins(log.checkInTime)}</span>
                                  {log.entryGateId?.gateName && <span>· {log.entryGateId.gateName}</span>}
                                  {inv?.referenceId && <span className="font-mono">· {inv.referenceId}</span>}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              {log.canExit ? (
                                <Button variant="secondary" className="!px-2.5 !py-1.5 !text-[12px]" onClick={() => setExitTarget(log)}>
                                  <LogOutIcon className="h-3.5 w-3.5" /> Exit visitor
                                </Button>
                              ) : (
                                <Badge status="checked_in">Inside</Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {insideRemaining > 0 && (
                      <Link
                        to="/app/visitors?status=checked_in"
                        className="dashboard-more-button"
                      >
                        More ({insideRemaining}) <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#DCE5EE] bg-[#F3F6F9] text-[#416B95]">
                    <DoorOpen className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-semibold text-[#243B5A]">Currently inside · Total {insideCount}</h2>
                    <p className="text-[12px] text-[#52647A]">No visitors are inside right now.</p>
                  </div>
                </div>
                <Link to="/app/visitors?status=checked_in" className="inline-flex items-center gap-1 text-[12px] font-medium text-[#416B95] hover:underline">
                  Open inside list <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </section>
          </div>

      </aside>}
      </div>
      <ConfirmModal
        open={!!exitTarget}
        onClose={() => setExitTarget(null)}
        onConfirm={exitVisitor}
        loading={exiting}
        title="Exit this visitor?"
        message={`Mark ${exitTarget?.visitorId?.fullName || 'this visitor'} (${exitTarget?.invitation?.referenceId || ''}) as checked out and end the meeting now?`}
        confirmLabel="Confirm exit"
      />
      <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title="Reject this request?">
        <p className="text-sm text-zinc-600">The visitor will be notified by email. No gate pass will be issued.</p>
        <div className="mt-4"><Field label="Reason (optional)"><Textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="e.g. Wrong date — please re-register" /></Field></div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRejectTarget(null)}>Back</Button>
          <Button variant="danger" loading={!!rejectTarget && approvalBusyId === rejectTarget._id} onClick={quickReject}>Reject request</Button>
        </div>
      </Modal>
      <GatePassModal pass={issuedPass} onClose={() => setIssuedPass(null)} />
      <Toast toast={toast} />
    </div>
  );
}

// ---------------- Visitors list ----------------
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ',') { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseVisitorsCsv(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const row = {};
    headers.forEach((h, idx) => { row[h] = cols[idx] ?? ''; });
    return {
      visitorName: row.visitorName || row.name || '',
      visitorPhone: row.visitorPhone || row.phone || '',
      visitorEmail: row.visitorEmail || row.email || '',
      visitorOrganization: row.visitorOrganization || row.organization || '',
      vehicleNumber: row.vehicleNumber || '',
      purpose: row.purpose || '',
      visitDate: row.visitDate || '',
      visitEndDate: row.visitEndDate || '',
      expectedArrival: row.expectedArrival || '',
      expectedDeparture: row.expectedDeparture || '',
      hostEmail: row.hostEmail || '',
      hostUserId: row.hostUserId || '',
      gateName: row.gateName || '',
      gateId: row.gateId || '',
      department: row.department || '',
    };
  }).filter((r) => Object.values(r).some((v) => String(v || '').trim()));
}

const BULK_CSV_TEMPLATE = 'visitorName,visitorPhone,visitorEmail,visitorOrganization,purpose,visitDate,visitEndDate,expectedArrival,expectedDeparture,hostEmail,gateName,department\nRavi Kumar,+919876543210,ravi@example.com,Acme Corp,Meeting,2026-12-25,2026-12-27,10:00,17:00,host@company.com,Main Gate,Engineering';

export function VisitorsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isCompanyAdmin = ['company_admin', 'super_admin'].includes(user?.role);
  const canBulk = isCompanyAdmin || isHrOrManager(user?.role);
  const [items, setItems] = useState(null);
  const [meta, setMeta] = useState(null);
  const [filters, setFilters] = useState(() => ({
    search: '', status: searchParams.get('status') || '', date: searchParams.get('date') || '', gateId: '', department: '',
  }));
  const debouncedSearch = useDebounce(filters.search, 300);
  const [gates, setGates] = useState([]);
  const [selected, setSelected] = useState(null);
  const [passToShow, setPassToShow] = useState(null);
  const { toast, show } = useToast();
  const [cancelTarget, setCancelTarget] = useState(null);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({ visitDate: '', visitEndDate: '', expectedArrival: '', expectedDeparture: '', gateId: '' });
  const [busy, setBusy] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState([]);
  const [bulkDefaultGate, setBulkDefaultGate] = useState('');
  const [bulkApprove, setBulkApprove] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async (page = 1) => {
    const params = { page, limit: 20 };
    const effectiveFilters = { ...filters, search: debouncedSearch };
    Object.entries(effectiveFilters).forEach(([k, v]) => { if (v) params[k === 'date' ? 'date' : k] = v; });
    try {
      const { data } = await client.get('/visitors', { params });
      setItems(data.data); setMeta(data.meta);
    } catch (e) { show(apiErrorMessage(e, 'Could not load visitors'), 'error'); setItems([]); }
  }, [debouncedSearch, filters.status, filters.date, filters.gateId, filters.department, show]);
  useEffect(() => { load(1); }, [load]);
  useEffect(() => { fetchAll('/gates').then(setGates).catch(() => {}); }, []);
  useEffect(() => {
    if (canBulk && searchParams.get('bulk') === '1') {
      setBulkOpen(true);
      setBulkResult(null);
    }
  }, [canBulk, searchParams]);
  const closeBulk = () => {
    if (bulkBusy) return;
    setBulkOpen(false);
    if (searchParams.get('bulk')) {
      const next = new URLSearchParams(searchParams);
      next.delete('bulk');
      setSearchParams(next, { replace: true });
    }
  };
  useSocketEvent(['visitor:updated', 'approval:new', 'approval:decided', 'gate:checked_in', 'gate:checked_out'], () => {
    load(meta?.page || 1);
  });

  const cancel = async () => {
    if (!cancelTarget) return; setBusy(true);
    try { await client.patch(`/visitors/${cancelTarget._id}/cancel`); show('Invitation cancelled. Gate pass (if any) invalidated.'); setCancelTarget(null); load(meta?.page || 1); }
    catch (e) { show(apiErrorMessage(e), 'error'); } finally { setBusy(false); }
  };

  const viewPass = async (inv) => {
    try {
      const { data } = await client.post(`/visitors/${inv._id}/regenerate-pass`);
      setPassToShow({ ...data.data, invitation: inv });
    } catch (e) { show(apiErrorMessage(e, 'Could not generate pass'), 'error'); }
  };

  const openReschedule = (inv) => {
    setSelected(null);
    setRescheduleTarget(inv);
    setRescheduleForm({
      visitDate: toDateInputValue(inv.visitDate),
      visitEndDate: inv.visitEndDate ? toDateInputValue(inv.visitEndDate) : '',
      expectedArrival: toTimeInputValue(inv.expectedArrival),
      expectedDeparture: toTimeInputValue(inv.expectedDeparture),
      gateId: inv.gateId?._id || inv.gateId || '',
    });
  };

  const submitReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (!rescheduleForm.visitDate) { show('Please select a visit date', 'error'); return; }
    if (rescheduleForm.visitDate < todayISO()) { show('Visit date cannot be in the past', 'error'); return; }
    const isMulti = rescheduleForm.visitEndDate && rescheduleForm.visitEndDate > rescheduleForm.visitDate;
    if (!isMulti && rescheduleForm.expectedArrival && rescheduleForm.expectedDeparture && rescheduleForm.expectedDeparture <= rescheduleForm.expectedArrival) {
      show('Expected departure time must be after expected arrival time', 'error'); return;
    }
    setBusy(true);
    try {
      const payload = { ...rescheduleForm };
      if (!canBulk) delete payload.visitEndDate;
      const { data } = await client.patch(`/visitors/${rescheduleTarget._id}/reschedule`, payload);
      const updatedInv = data.data.invitation;
      show(data.data.gatePass ? 'Visit rescheduled. New gate pass issued and emailed.' : 'Visit rescheduled.');
      if (data.data.gatePass && (data.data.gatePass.otp || data.data.gatePass.qrToken)) {
        const newGate = gates.find((g) => String(g._id) === String(rescheduleForm.gateId)) || rescheduleTarget.gateId;
        setPassToShow({
          ...data.data.gatePass,
          referenceId: rescheduleTarget.referenceId,
          invitation: {
            ...rescheduleTarget,
            ...updatedInv,
            gateId: newGate,
            locationId: rescheduleTarget.locationId,
            visitorId: rescheduleTarget.visitorId,
            hostUserId: rescheduleTarget.hostUserId,
          },
        });
      }
      setRescheduleTarget(null);
      load(meta?.page || 1);
    } catch (e) { show(apiErrorMessage(e, 'Could not reschedule visit'), 'error'); }
    finally { setBusy(false); }
  };

  const rescheduleGates = gates.filter((g) => g.status === 'active' && (
    !rescheduleTarget?.locationId?._id && !rescheduleTarget?.locationId
      ? true
      : String(g.locationId?._id || g.locationId) === String(rescheduleTarget?.locationId?._id || rescheduleTarget?.locationId)
  ));

  const downloadBulkTemplate = () => {
    const blob = new Blob([BULK_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'entrymate-visitor-import-template.csv'; a.click();
    URL.revokeObjectURL(url);
  };
  const onBulkFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const rows = parseVisitorsCsv(text);
    setBulkRows(rows);
    setBulkResult(null);
    if (!rows.length) show('No valid rows found in CSV', 'error');
  };
  const submitBulk = async () => {
    if (!bulkRows.length) { show('Upload a CSV first', 'error'); return; }
    setBulkBusy(true);
    try {
      const { data } = await client.post('/visitors/bulk-import', {
        rows: bulkRows,
        gateId: bulkDefaultGate || undefined,
        approveImmediately: !!bulkApprove,
      });
      setBulkResult(data.data);
      show('Bulk import: ' + (data.data?.createdCount || 0) + ' created, ' + (data.data?.failedCount || 0) + ' failed', data.data?.failedCount ? 'error' : 'success');
      load();
    } catch (err) {
      show(apiErrorMessage(err, 'Bulk import failed'), 'error');
    } finally { setBulkBusy(false); }
  };

  return (
    <div className="visitors-page">
      <PageHeader title="Visitors" subtitle={isCompanyAdmin ? 'Every invitation, request and visit across your company.' : 'Your visitor invitations and visits.'} actions={<div className="flex flex-wrap gap-2">{canBulk && <Button variant="secondary" onClick={() => { setBulkOpen(true); setBulkResult(null); setBulkRows([]); }}><FileSpreadsheet className="h-4 w-4" /> Bulk CSV Import</Button>}<Link to="/app/invitations/new"><Button><Plus className="h-4 w-4" /> New Invitation</Button></Link></div>} />
      <Card className="visitor-filters p-4 mb-4">
        <div className={`grid sm:grid-cols-2 ${isCompanyAdmin ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-3`}>
          <div className="lg:col-span-2 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" />
            <Input aria-label="Search visitors" placeholder="Search name, phone, reference…" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} className="!pl-9" />
          </div>
          <Input aria-label="Visit date" type="date" value={filters.date} onChange={(e) => setFilters({ ...filters, date: e.target.value })} />
          <Select aria-label="Filter by status" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
            <option value="">All statuses</option>
            {['pending_approval', 'approved', 'checked_in', 'checked_out', 'rejected', 'cancelled', 'expired'].map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </Select>
          <Select aria-label="Filter by gate" value={filters.gateId} onChange={(e) => setFilters({ ...filters, gateId: e.target.value })}>
            <option value="">All gates</option>
            {gates.map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}
          </Select>
          {isCompanyAdmin && (
            <Select aria-label="Filter by department" value={filters.department} onChange={(e) => setFilters({ ...filters, department: e.target.value })}>
              <option value="">All departments</option>
              {['Engineering', 'Human Resources', 'Sales', 'Finance', 'Operations', 'Security'].map((d) => <option key={d}>{d}</option>)}
            </Select>
          )}
        </div>
        {Object.values(filters).some(Boolean) && (
          <button type="button" className="mt-3 text-sm font-medium text-[#416B95] hover:underline"
            onClick={() => setFilters({ search: '', status: '', date: '', gateId: '', department: '' })}>
            Clear filters
          </button>
        )}
      </Card>

      <Card className="workspace-data-table">
        {items === null ? <TableSkeleton rows={6} cols={7} /> : items.length === 0 ? (
          <EmptyState icon={Users} title="No visitors found" message="Try a different date or filter — or create a new invitation." action={<Link to="/app/invitations/new"><Button>New Invitation</Button></Link>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F3F6F9] border-b border-[#DCE5EE]"><tr>
                <th className={thCls}>Visitor</th><th className={thCls}>Reference</th><th className={thCls}>Host</th><th className={thCls}>Location / Gate</th><th className={thCls}>Date</th><th className={thCls}>Status</th><th className={thCls}>Actions</th>
              </tr></thead>
              <tbody className="divide-y divide-[#DCE5EE]">
                {items.map((inv) => (
                  <tr key={inv._id} className="hover:bg-[#F3F6F9] transition-colors">
                    <td className={tdCls}><div className="font-medium text-[#243B5A]">{inv.visitorId?.fullName}</div><div className="text-[12px] text-[#52647A]">{inv.visitorId?.phone} · {inv.visitorId?.organization || '—'}</div></td>
                    <td className={tdCls}><span className="font-mono text-[12px]">{inv.referenceId}</span><div className="text-[11px] text-[#52647A] capitalize">{inv.invitationSource?.replace(/_/g, ' ')}</div></td>
                    <td className={tdCls}>{inv.hostUserId?.fullName}<div className="text-[12px] text-[#52647A]">{inv.department}</div></td>
                    <td className={tdCls}>{inv.locationId?.locationName}<div className="text-[12px] text-[#52647A]">{inv.gateId?.gateName}</div></td>
                    <td className={tdCls}>{inv.isMultiDay && inv.visitEndDate ? <>{fmtDate(inv.visitDate)} – {fmtDate(inv.visitEndDate)}<div className="text-[12px] text-[#52647A]">Multi-day{inv.expectedArrival ? ` · ${inv.expectedArrival}` : ''}</div></> : <>{fmtDate(inv.visitDate)}<div className="text-[12px] text-[#52647A]">{inv.expectedArrival}</div></>}</td>
                    <td className={tdCls}><Badge status={inv.approvalStatus} /></td>
                    <td className={tdCls}>
                      <div className="flex gap-1.5">
                        <button onClick={() => setSelected(inv)} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9] transition-colors" title="View details"><Eye className="h-3.5 w-3.5" /></button>
                        {inv.approvalStatus === 'approved' && inv.invitationSource !== 'walk_in' && <button onClick={() => viewPass(inv)} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9] transition-colors" title="View / reissue gate pass"><RefreshCw className="h-3.5 w-3.5" /></button>}
                        {['pending_approval', 'approved', 'draft'].includes(inv.approvalStatus) && <button onClick={() => setCancelTarget(inv)} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#991B1B] hover:bg-red-50 transition-colors" title="Cancel invitation"><Ban className="h-3.5 w-3.5" /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-sm">
            <span className="text-zinc-500">Page {meta.page} of {meta.totalPages} · {meta.total} record(s)</span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={meta.page <= 1} onClick={() => load(meta.page - 1)}>Previous</Button>
              <Button variant="secondary" disabled={meta.page >= meta.totalPages} onClick={() => load(meta.page + 1)}>Next</Button>
            </div>
          </div>
        )}
      </Card>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected ? `Visitor — ${selected.referenceId}` : ''} wide>
        {selected && (
          <div className="grid sm:grid-cols-2 gap-4 text-sm">
            {[
              ['Visitor', selected.visitorId?.fullName], ['Phone', selected.visitorId?.phone], ['Email', selected.visitorId?.email || '—'],
              ['Organization', selected.visitorId?.organization || '—'], ['Vehicle', selected.visitorId?.vehicleNumber || '—'],
              ['Host', selected.hostUserId?.fullName], ['Department', selected.department || '—'],
              ['Location', selected.locationId?.locationName], ['Gate', selected.gateId?.gateName],
              ['Visit date', selected.isMultiDay && selected.visitEndDate ? `${fmtDate(selected.visitDate)} – ${fmtDate(selected.visitEndDate)} (multi-day)` : fmtDate(selected.visitDate)], ['Arrival – Departure', `${selected.expectedArrival || '—'} – ${selected.expectedDeparture || '—'}`],
              ['Accompanying guests', formatAccompanying(selected.accompanyingCount, selected.accompanyingNames)],
              ['ID proof check', formatIdProof(selected.idProofType, selected.idProofLast4)],
              ['Items carried', selected.assetsCarried || '—'],
              ['Policy accepted', selected.policyAccepted ? `Yes (${fmtDateTime(selected.policyAcceptedAt)})` : '—'],
              ['Purpose', selected.purpose || '—'],
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-zinc-50 px-3.5 py-2.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{k}</p><p className="mt-0.5 font-medium text-zinc-900 break-words">{v}</p></div>
            ))}
            <div className="sm:col-span-2 flex items-center gap-3"><Badge status={selected.approvalStatus} />{selected.rejectionReason && <span className="text-rose-400">Reason: {selected.rejectionReason}</span>}</div>
            {selected.log && (
              <div className="sm:col-span-2 rounded-xl border border-zinc-200 p-3.5">
                <p className="font-bold text-zinc-900 mb-1">Entry / exit log</p>
                <p className="text-zinc-600">Check-in: {fmtDateTime(selected.log.checkInTime)} · Check-out: {selected.log.checkOutTime ? fmtDateTime(selected.log.checkOutTime) : 'Still inside'}</p>
              </div>
            )}
            <div className="sm:col-span-2 flex flex-wrap gap-2">
              {selected.approvalStatus === 'approved' && selected.invitationSource !== 'walk_in' && <Button onClick={() => { setSelected(null); viewPass(selected); }}><RefreshCw className="h-4 w-4" /> View / reissue OTP & QR pass</Button>}
              {['pending_approval', 'approved'].includes(selected.approvalStatus) && (
                <Button variant="secondary" onClick={() => openReschedule(selected)}>
                  <CalendarDays className="h-4 w-4" /> Reschedule / change gate
                </Button>
              )}
            </div>
            {selected.approvalStatus === 'checked_in' && (isCompanyAdmin || String(selected.hostUserId?._id || selected.hostUserId) === String(user?._id)) && (
              <div className="sm:col-span-2">
                <Button
                  variant="secondary"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await client.post(`/visitors/${selected._id}/check-out`, {});
                      show(`${selected.visitorId?.fullName || 'Visitor'} checked out`);
                      setSelected(null);
                      load(meta?.page || 1);
                    } catch (e) {
                      show(apiErrorMessage(e, 'Could not exit visitor'), 'error');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <LogOutIcon className="h-4 w-4" /> End meeting &amp; exit visitor
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!rescheduleTarget} onClose={() => { if (!busy) setRescheduleTarget(null); }} title={rescheduleTarget ? `Reschedule — ${rescheduleTarget.referenceId}` : ''}>
        {rescheduleTarget && (
          <form onSubmit={submitReschedule} className="space-y-4">
            <p className="text-sm text-zinc-600">
              Update the visit date, time or entry gate.{' '}
              {rescheduleTarget.approvalStatus === 'approved' && rescheduleTarget.invitationSource !== 'walk_in'
                ? 'The existing OTP and QR pass will be invalidated and a new pass will be emailed to the visitor.'
                : ''}
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Visit date">
                <Input type="date" required min={todayISO()} value={rescheduleForm.visitDate} onChange={(e) => setRescheduleForm((f) => ({ ...f, visitDate: e.target.value }))} />
              </Field>
              {canBulk && (
                <Field label="End date (optional — multi-day)" hint="Leave empty for a single-day visit. Max 30 days.">
                  <Input type="date" min={rescheduleForm.visitDate || todayISO()} value={rescheduleForm.visitEndDate} onChange={(e) => setRescheduleForm((f) => ({ ...f, visitEndDate: e.target.value }))} />
                </Field>
              )}
              <Field label="Entry gate">
                <Select required value={rescheduleForm.gateId} onChange={(e) => setRescheduleForm((f) => ({ ...f, gateId: e.target.value }))}>
                  <option value="">Select gate</option>
                  {rescheduleGates.map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}
                </Select>
              </Field>
              <Field label="Expected arrival">
                <Input type="time" value={rescheduleForm.expectedArrival} onChange={(e) => setRescheduleForm((f) => ({ ...f, expectedArrival: e.target.value }))} />
              </Field>
              <Field label="Expected departure">
                <Input type="time" value={rescheduleForm.expectedDeparture} onChange={(e) => setRescheduleForm((f) => ({ ...f, expectedDeparture: e.target.value }))} />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="secondary" onClick={() => setRescheduleTarget(null)} disabled={busy}>Cancel</Button>
              <Button type="submit" loading={busy}>Save reschedule</Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal open={bulkOpen && canBulk} onClose={closeBulk} title="Bulk CSV Import" wide>
        <div className="space-y-4">
          <p className="text-sm text-zinc-600">Upload a CSV (max 100 rows). Required columns: <span className="font-mono">visitorName, visitorPhone, visitDate, hostEmail</span> (or hostUserId). Optional: visitorEmail, visitorOrganization, purpose, visitEndDate, expectedArrival, expectedDeparture, gateName/gateId, department, vehicleNumber. <b>visitorPhone</b> must be a valid 10-digit Indian mobile number (e.g. <span className="font-mono">9876543210</span> or <span className="font-mono">+919876543210</span>) — letters are not allowed. Rows that fail this are reported row-by-row below.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={downloadBulkTemplate}><Download className="h-4 w-4" /> Download template</Button>
            <label className="inline-flex items-center gap-2 rounded-md border border-[#DCE5EE] bg-white px-3 py-2 text-sm font-medium text-[#243B5A] hover:bg-[#F3F6F9] cursor-pointer">
              <FileSpreadsheet className="h-4 w-4" /> Upload CSV
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={onBulkFile} />
            </label>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Default gate (used when row has no gate)">
              <Select value={bulkDefaultGate} onChange={(e) => setBulkDefaultGate(e.target.value)}>
                <option value="">Select gate…</option>
                {gates.filter((g) => g.status === 'active').map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}
              </Select>
            </Field>
            <label className="flex items-center gap-3 rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-4 py-3 cursor-pointer mt-6">
              <input type="checkbox" checked={bulkApprove} onChange={(e) => setBulkApprove(e.target.checked)} className="h-4 w-4 accent-[#243B5A]" />
              <span className="text-[13px] text-[#243B5A]"><b>Approve immediately</b> <span className="text-[#52647A]">(issue passes now)</span></span>
            </label>
          </div>
          {bulkRows.length > 0 && <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3 py-2 text-sm text-[#243B5A]">{bulkRows.length} row(s) ready to import.</div>}
          {bulkResult && (
            <div className="space-y-2">
              <div className="rounded-md border border-[#DCE5EE] bg-white px-3 py-2 text-sm"><b>{bulkResult.createdCount}</b> created, <b className="text-red-700">{bulkResult.failedCount}</b> failed.</div>
              {bulkResult.errors?.length > 0 && <div className="max-h-48 overflow-auto rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800 space-y-1">{bulkResult.errors.map((er, idx) => <div key={idx}>Row {er.row}: {er.visitorName || '—'} — {er.message}</div>)}</div>}
              {bulkResult.created?.length > 0 && <div className="max-h-40 overflow-auto rounded-md border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 space-y-1">{bulkResult.created.slice(0, 20).map((c, idx) => <div key={idx}>Row {c.row}: {c.visitorName} ({c.referenceId}) — {c.status}</div>)}{bulkResult.created.length > 20 && <div>…and {bulkResult.created.length - 20} more</div>}</div>}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={closeBulk} disabled={bulkBusy}>Close</Button>
            <Button onClick={submitBulk} loading={bulkBusy} disabled={!bulkRows.length}>Import {bulkRows.length || ''} row(s)</Button>
          </div>
        </div>
      </Modal>
      <GatePassModal pass={passToShow} onClose={() => setPassToShow(null)} />
      <ConfirmModal open={!!cancelTarget} onClose={() => setCancelTarget(null)} onConfirm={cancel} loading={busy} danger title="Cancel this invitation?" message="The visitor’s OTP and QR pass (if issued) will be immediately invalidated. This cannot be undone." confirmLabel="Cancel invitation" />
      <Toast toast={toast} />
    </div>
  );
}

export function GatePassModal({ pass, onClose }) {
  const { toast, show } = useToast();
  if (!pass || (!pass.otp && !pass.qrToken) || pass.invitation?.invitationSource === 'walk_in') return null;
  const inv = pass.invitation;
  const isVisitor = inv.visitorId && typeof inv.visitorId === 'object' ? inv.visitorId : pass.visitor;
  const copy = async (text, label) => { try { await navigator.clipboard.writeText(text); show(`${label} copied`); } catch { show('Copy failed — select and copy manually', 'error'); } };
  return (
    <Modal open onClose={onClose} title="Digital Gate Pass" wide>
      <div className="print-area">
        <div className="rounded-lg border border-[#243B5A] overflow-hidden bg-white">
          <div className="bg-[#243B5A] text-white px-5 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-md bg-white/15"><ShieldCheck className="h-4 w-4" /></span>
              <div><p className="text-[14px] font-semibold leading-tight">EntryMate</p><p className="font-mono text-[10px] tracking-[0.12em] text-[#C5D5E6]">DIGITAL GATE PASS</p></div>
            </div>
            <span className="font-mono text-[12px] border border-white/25 rounded px-2.5 py-1">{pass.referenceId || inv.referenceId}</span>
          </div>
          <div className="p-5 grid sm:grid-cols-[1fr_auto] gap-5">
            <div className="text-[13px] space-y-3">
              <div>
                <p className="text-[20px] font-semibold text-[#243B5A] tracking-[-0.02em]">{isVisitor?.fullName || inv.visitorId?.fullName || 'Visitor'}</p>
                <p className="text-[#52647A]">{isVisitor?.organization || ''} {isVisitor?.phone ? `· ${isVisitor.phone}` : ''}</p>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-1">
                <p><span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-[#52647A]">Company location</span><span className="font-medium text-[#243B5A]">{inv.locationId?.locationName || '—'}</span></p>
                <p><span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-[#52647A]">Gate</span><span className="font-medium text-[#243B5A]">{inv.gateId?.gateName || '—'}</span></p>
                <p><span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-[#52647A]">Person to meet</span><span className="font-medium text-[#243B5A]">{inv.hostUserId?.fullName || pass.host?.fullName || '—'}</span></p>
                <p><span className="block font-mono text-[10px] uppercase tracking-[0.08em] text-[#52647A]">Visit date</span><span className="font-medium text-[#243B5A]">{inv.isMultiDay && inv.visitEndDate ? `${fmtDate(inv.visitDate)} – ${fmtDate(inv.visitEndDate)}` : fmtDate(inv.visitDate)} {inv.expectedArrival}</span></p>
              </div>
              <div className="rounded-md bg-[#F3F6F9] border border-[#DCE5EE] px-5 py-4 text-center">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#52647A]">Show this OTP at the gate</p>
                <p className="mt-1.5 font-mono text-[32px] font-semibold tracking-[0.28em] text-[#243B5A]">{pass.otp}</p>
                <p className="mt-1 text-[11px] text-[#52647A]">Valid until {fmtDateTime(pass.otpExpiresAt)} · {inv.isMultiDay ? 'Multi-day pass — valid for the full date range' : 'Single use'}</p>
              </div>
            </div>
            <div className="flex flex-col items-center gap-2 justify-center">
              <div className="rounded-md border border-[#DCE5EE] bg-white p-3">
                <QRCode value={pass.qrToken} size={148} />
              </div>
              <p className="text-[11px] text-[#52647A] text-center max-w-[170px]">Ask the guard to scan this QR code — or enter the OTP</p>
            </div>
          </div>
          <div className="border-t border-dashed border-[#C5D4E2] bg-[#F3F6F9] px-5 py-2.5 text-[11px] text-[#52647A] flex flex-wrap justify-between gap-2">
            <span>Valid until {fmtDateTime(pass.validUntil)}</span><span>Do not share your OTP / QR with anyone.</span>
          </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 justify-end">
        <Button variant="secondary" onClick={() => copy(pass.otp, 'OTP')}><Copy className="h-4 w-4" /> Copy OTP</Button>
        <Button variant="secondary" onClick={() => copy(pass.qrToken, 'QR token')}><Copy className="h-4 w-4" /> Copy QR token</Button>
        <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
        <Button onClick={onClose}>Done</Button>
      </div>
      <Toast toast={toast} />
    </Modal>
  );
}

// ---------------- Create invitation ----------------
export function CreateInvitationPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canMultiDay = user?.role === 'company_admin' || isHrOrManager(user?.role);
  const isMultiDayMode = canMultiDay && searchParams.get('mode') === 'multiday';
  const setInvitationMode = (multiDay) => {
    const next = new URLSearchParams(searchParams);
    if (multiDay) next.set('mode', 'multiday');
    else next.delete('mode');
    setSearchParams(next, { replace: true });
    if (!multiDay) setForm((f) => ({ ...f, visitEndDate: '' }));
  };
  const [locations, setLocations] = useState([]); const [gates, setGates] = useState([]); const [hosts, setHosts] = useState([]);
  const [form, setForm] = useState({ visitorName: '', visitorPhone: '', visitorEmail: '', visitorOrganization: '', vehicleNumber: '', hostUserId: '', locationId: '', gateId: '', department: '', purpose: '', visitDate: todayISO(), visitEndDate: '', expectedArrival: '', expectedDeparture: '', notes: '' });
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [showCreatedPass, setShowCreatedPass] = useState(false);
  const { toast, show } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const [locs, us, gts] = await Promise.all([
        fetchAll('/locations').catch(() => []),
        fetchAll('/users').catch(() => []),
        fetchAll('/gates').catch(() => []),
      ]);
      setLocations(locs);
      setHosts(us.filter((u) => COMPANY_STAFF_ROLES.includes(u.role) && u.status !== 'suspended'));
      setGates(gts);
      const active = locs.find((l) => l.activationStatus === 'active') || locs[0];
      const activeGate = gts.find((x) => x.status === 'active');
      setForm((f) => ({
        ...f,
        ...(active ? { locationId: active._id } : {}),
        ...(activeGate ? { gateId: activeGate._id } : {}),
        ...(user && COMPANY_STAFF_ROLES.includes(user.role) ? { hostUserId: user._id, department: user.department || '' } : {}),
      }));
    })();
  }, [user]);

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!isValidIndianPhone(form.visitorPhone)) { setError('Enter a valid 10-digit mobile number'); return; }
    if (!form.visitorName.trim()) { setError('Please enter the visitor full name'); return; }
    if (form.visitorEmail.trim() && !isValidEmail(form.visitorEmail)) { setError('Enter a valid email address'); return; }
    if (!form.gateId) { setError('Please select a permitted entry gate'); return; }
    if (!isEmployee && !form.hostUserId) { setError('Please select a person to meet (host)'); return; }
    if (!form.visitDate) { setError('Please select a visit date'); return; }
    if (form.visitDate < todayISO()) { setError('Visit date cannot be in the past'); return; }
    if (!isMultiDayMode && form.expectedArrival && form.expectedDeparture && form.expectedDeparture <= form.expectedArrival) {
      setError('Expected departure time must be after expected arrival time'); return;
    }
    if (isMultiDayMode) {
      if (!form.visitEndDate) { setError('Select an end date for the multi-day pass.'); return; }
      const start = new Date(form.visitDate);
      const end = new Date(form.visitEndDate);
      if (end <= start) { setError('End date must be after the start date.'); return; }
      const spanDays = Math.floor((end - start) / (24 * 3600 * 1000)) + 1;
      if (spanDays > 30) { setError('A multi-day pass can span at most 30 days.'); return; }
    }
    setBusy(true);
    try {
      const payload = { ...form, visitorPhone: `+91${phoneDigits(form.visitorPhone)}`, approveImmediately: true };
      if (!isMultiDayMode) delete payload.visitEndDate;
      const { data } = await client.post('/visitors/invitations', payload);
      setResult(data.data);
      setShowCreatedPass(!!data.data.gatePass);
      show(data.data.invitation.approvalStatus === 'approved' ? 'Invitation approved — gate pass issued!' : 'Invitation created. Approval requested from host.');
    } catch (err) { setError(apiErrorMessage(err, 'Could not create invitation')); }
    finally { setBusy(false); }
  };

  const activeGates = gates.filter((g) => g.status === 'active');
  const isEmployee = user?.role === 'employee';

  const resetForm = () => {
    setResult(null);
    setShowCreatedPass(false);
    setError('');
    setForm((f) => ({
      visitorName: '', visitorPhone: '', visitorEmail: '', visitorOrganization: '', vehicleNumber: '',
      hostUserId: isEmployee ? (user?._id || '') : (user?.role === 'company_admin' || isHrOrManager(user?.role) ? (user?._id || '') : ''),
      locationId: f.locationId, gateId: f.gateId,
      department: user?.department || '', purpose: '', visitDate: todayISO(), visitEndDate: '',
      expectedArrival: '', expectedDeparture: '', notes: '',
    }));
  };

  return (
    <div className="invitation-page">
      <PageHeader
        title={isMultiDayMode ? 'Create Multi-Day Pass' : 'Create Visitor Invitation'}
        subtitle={isMultiDayMode ? 'Issue one pass valid across multiple consecutive days (max 30 days) — gate pass is issued right away.' : 'Pre-register a visitor — their gate pass is issued right away.'}
        actions={canMultiDay ? (
          <div className="inline-flex rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-1">
            <button type="button" onClick={() => setInvitationMode(false)} className={`rounded px-3 py-1.5 text-[13px] font-medium transition-colors ${!isMultiDayMode ? 'bg-white text-[#243B5A] shadow-sm' : 'text-[#52647A] hover:text-[#243B5A]'}`}>Single-day invitation</button>
            <button type="button" onClick={() => setInvitationMode(true)} className={`rounded px-3 py-1.5 text-[13px] font-medium transition-colors ${isMultiDayMode ? 'bg-white text-[#243B5A] shadow-sm' : 'text-[#52647A] hover:text-[#243B5A]'}`}>Multi-day pass</button>
          </div>
        ) : undefined}
      />
      {result ? (
        <Card className="p-6 sm:p-8 text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-zinc-900" />
          <h3 className="mt-3 text-xl font-bold text-zinc-900">
            {result.invitation.approvalStatus === 'approved' ? 'Invitation approved — pass issued below' : 'Invitation sent for approval'}
          </h3>
          <p className="mt-2 text-sm text-zinc-500">
            Reference <b className="font-mono">{result.invitation.referenceId}</b>
            {result.invitation.approvalStatus !== 'approved' && <> · The host has been notified. Once approved, the visitor gets the OTP & QR by email (you can also view/reissue it from Visitors).</>}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/app/visitors"><Button variant="secondary">Go to Visitors</Button></Link>
            <Button onClick={resetForm}>Create another</Button>
          </div>
          {result.gatePass && showCreatedPass && <div className="mt-6 text-left"><GatePassModal pass={{ ...result.gatePass, referenceId: result.invitation.referenceId, invitation: { ...result.invitation, visitorId: result.visitor, locationId: locations.find((l) => l._id === result.invitation.locationId), gateId: gates.find((g) => g._id === result.invitation.gateId), hostUserId: hosts.find((h) => h._id === result.invitation.hostUserId) } }} onClose={() => setShowCreatedPass(false)} /></div>}
        </Card>
      ) : (
        <Card className="invitation-form-card p-5 sm:p-6">
          <form onSubmit={submit} noValidate className="space-y-5">
            {error && <div className="rounded-md bg-red-50 border border-red-200 px-4 py-3 text-[13px] font-medium text-[#991B1B]">{error}</div>}
            {!activeGates.length && <div className="rounded-md bg-[#F3F6F9] border border-[#DCE5EE] px-4 py-3 text-[13px] text-[#243B5A]">No active gate yet. <Link className="font-semibold underline" to="/app/gates">Create &amp; activate a gate</Link> first (within your plan limit).</div>}
            <div>
              <h4 className="text-sm font-bold text-zinc-900 mb-3">Visitor details</h4>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Full name" required><Input required value={form.visitorName} onChange={set('visitorName')} placeholder="Neha Sharma" /></Field>
                <Field label="Mobile number" required><PhoneInput required value={form.visitorPhone} onChange={set('visitorPhone')} /></Field>
                <Field label="Email"><Input type="email" value={form.visitorEmail} onChange={set('visitorEmail')} placeholder="visitor@example.com" /></Field>
                <Field label="Organization"><Input value={form.visitorOrganization} onChange={set('visitorOrganization')} placeholder="ClientCorp Solutions" /></Field>
                <Field label="Vehicle number"><Input value={form.vehicleNumber} onChange={set('vehicleNumber')} placeholder="GJ 05 AB 1234" /></Field>
              </div>
            </div>
            <div className="border-t border-zinc-200 pt-5">
              <h4 className="text-sm font-bold text-zinc-900 mb-3">Visit details</h4>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label="Permitted entry gate" required>
                  <Select required value={form.gateId} onChange={set('gateId')}>
                    <option value="">Select gate…</option>
                    {gates.map((g) => <option key={g._id} value={g._id} disabled={g.status !== 'active'}>{g.gateName}{g.status !== 'active' ? ' (inactive)' : ''}</option>)}
                  </Select>
                </Field>
                {isEmployee ? (
                  <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5 text-[13px]">
                    <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Person to meet (host)</p>
                    <p className="mt-0.5 font-medium text-[#243B5A]">{user?.fullName}{user?.department ? ` · ${user.department}` : ''}</p>
                  </div>
                ) : (
                  <>
                    <Field label="Person to meet (host)" required>
                      <Select required value={form.hostUserId} onChange={(e) => {
                        const host = hosts.find((h) => h._id === e.target.value);
                        setForm((f) => ({ ...f, hostUserId: e.target.value, department: host?.department || '' }));
                      }}>
                        <option value="">Select employee…</option>
                        {hosts.map((h) => <option key={h._id} value={h._id}>{h.fullName}{h.department ? ` — ${h.department}` : ''}</option>)}
                      </Select>
                    </Field>
                    <Field label="Department">
                      <Input value={form.department} onChange={set('department')} placeholder="Engineering" list="depts" />
                      <datalist id="depts">{['Engineering', 'Human Resources', 'Sales', 'Finance', 'Operations'].map((d) => <option key={d} value={d} />)}</datalist>
                    </Field>
                  </>
                )}
                {isMultiDayMode ? (
                  <div className="grid sm:grid-cols-2 gap-3">
                    <Field label="Start date" required><Input type="date" required min={todayISO()} value={form.visitDate} onChange={set('visitDate')} /></Field>
                    <Field label="End date" required hint="Must be after the start date. Max 30 days.">
                      <Input type="date" required min={form.visitDate || todayISO()} value={form.visitEndDate} onChange={set('visitEndDate')} />
                    </Field>
                  </div>
                ) : (
                  <Field label="Visit date" required><Input type="date" required min={todayISO()} value={form.visitDate} onChange={set('visitDate')} /></Field>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Expected arrival"><Input type="time" value={form.expectedArrival} onChange={set('expectedArrival')} /></Field>
                  <Field label="Expected departure"><Input type="time" value={form.expectedDeparture} onChange={set('expectedDeparture')} /></Field>
                </div>
                <div className="sm:col-span-2"><Field label="Purpose of visit"><Textarea value={form.purpose} onChange={set('purpose')} placeholder="Project kickoff meeting…" /></Field></div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 justify-end">
              <Button type="button" variant="secondary" onClick={() => navigate('/app/visitors')}>Cancel</Button>
              <Button type="submit" loading={busy} disabled={!activeGates.length}>Send invitation</Button>
            </div>
          </form>
        </Card>
      )}
      <Toast toast={toast} />
    </div>
  );
}

const REG_LINK_STORAGE_KEY = 'entrymate_reg_link_urls';
function readSavedLinkUrls() {
  try { return JSON.parse(localStorage.getItem(REG_LINK_STORAGE_KEY) || '{}'); }
  catch { return {}; }
}
function saveLinkUrl(id, url) {
  if (!id || !url) return;
  try {
    const next = { ...readSavedLinkUrls(), [id]: url };
    localStorage.setItem(REG_LINK_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

// ---------------- Registration links ----------------
export function RegistrationLinksPage() {
  const { user } = useAuth();
  const [links, setLinks] = useState(null);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [draftFilters, setDraftFilters] = useState({ approver: '', createdDate: '' });
  const [filters, setFilters] = useState({ approver: '', createdDate: '' });
  const [savedUrls, setSavedUrls] = useState(() => readSavedLinkUrls());
  const [users, setUsers] = useState([]);
  const [gates, setGates] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ linkName: '', locationId: '', gateId: '', assignedApprover: '', hostUserId: '', department: '', expiresInDays: 7, maxSubmissions: 1 });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [detailsId, setDetailsId] = useState(null);

  const load = useCallback(async () => {
    try {
      const params = { page, limit: 20 };
      Object.entries(filters).forEach(([key, value]) => { if (value) params[key] = value; });
      const { data } = await client.get('/registration-links', { params });
      setLinks(data.data); setMeta(data.meta);
    } catch (e) { show(apiErrorMessage(e), 'error'); setLinks([]); setMeta(null); }
  }, [show, page, filters]);
  useEffect(() => { load(); }, [load]);
  useSocketEvent('registration_link:updated', load);
  useEffect(() => {
    fetchAll('/locations').then((locs) => {
      const a = locs.find((l) => l.activationStatus === 'active') || locs[0];
      if (a) setForm((f) => ({ ...f, locationId: a._id }));
    }).catch(() => {});
    fetchAll('/users').then((us) => setUsers(us.filter((u) => u.status !== 'suspended'))).catch(() => {});
    fetchAll('/gates').then((gts) => setGates(gts.filter((g) => g.status === 'active'))).catch(() => {});
  }, []);
  const set = (k) => (e) => setForm({ ...form, [k]: ['expiresInDays', 'maxSubmissions'].includes(k) ? Number(e.target.value) : e.target.value });
  const isEmployee = user?.role === 'employee';

  const create = async (e) => {
    e.preventDefault();
    if (!isEmployee && !form.assignedApprover) { show('Please select an assigned approver', 'error'); return; }
    if (!Number.isInteger(form.expiresInDays) || form.expiresInDays < 1 || form.expiresInDays > 90) { show('Link expiry must be between 1 and 90 days', 'error'); return; }
    if (!Number.isInteger(form.maxSubmissions) || form.maxSubmissions < 1 || form.maxSubmissions > 1000) { show('Max submissions must be between 1 and 1000', 'error'); return; }
    setBusy(true);
    try {
      const payload = isEmployee
        ? { ...form, assignedApprover: user._id, hostUserId: user._id, department: user.department || '' }
        : { ...form, hostUserId: form.hostUserId || form.assignedApprover };
      const { data } = await client.post('/registration-links', payload);
      if (data?.data?._id && data?.data?.url) {
        saveLinkUrl(data.data._id, data.data.url);
        setSavedUrls(readSavedLinkUrls());
      }
      setCreated(data.data); setOpen(false);
      setForm((f) => ({ ...f, linkName: '', gateId: '', assignedApprover: '', hostUserId: '', department: '' }));
      load(); show('Registration link generated. Share the URL with your visitor.');
    } catch (err) { show(apiErrorMessage(err, 'Could not generate link'), 'error'); }
    finally { setBusy(false); }
  };
  const revoke = async () => {
    if (!revokeTarget) return; setBusy(true);
    try { await client.delete(`/registration-links/${revokeTarget._id}`); show('Link revoked'); setRevokeTarget(null); load(); }
    catch (e) { show(apiErrorMessage(e), 'error'); } finally { setBusy(false); }
  };
  const copyLink = async (url) => { try { await navigator.clipboard.writeText(url); show('Link copied'); } catch { show(url, 'error'); } };

  const approvers = users.filter((u) => COMPANY_STAFF_ROLES.includes(u.role));
  const hasFilters = Object.values(filters).some(Boolean);
  const applyFilters = (e) => {
    e.preventDefault();
    setPage(1);
    setFilters({ ...draftFilters, approver: draftFilters.approver.trim() });
  };
  const clearFilters = () => {
    const empty = { approver: '', createdDate: '' };
    setDraftFilters(empty); setFilters(empty); setPage(1);
  };

  return (
    <div className="registration-links-page">
      <PageHeader title="Registration Links" subtitle="Share a secure link — visitors register themselves, you approve before entry." actions={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Generate Link</Button>} />
      <Card className="p-4 mb-4">
        <form onSubmit={applyFilters} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
          <Field label="Approver name">
            <Input placeholder="Search by name" value={draftFilters.approver} maxLength={100}
              onChange={(e) => setDraftFilters({ ...draftFilters, approver: e.target.value })} />
          </Field>
          <Field label="Created date">
            <Input type="date" value={draftFilters.createdDate}
              onChange={(e) => setDraftFilters({ ...draftFilters, createdDate: e.target.value })} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit"><Search className="h-4 w-4" /> Search</Button>
            <Button type="button" variant="secondary" onClick={clearFilters}>Clear</Button>
          </div>
        </form>
        <p className="mt-2 text-xs text-zinc-500">Creation dates use UTC.</p>
      </Card>
      {created && (
        <Card className="registration-notice p-5 mb-4 border-zinc-300 bg-zinc-100">
          <p className="flex items-center gap-2 font-bold text-zinc-900"><CheckCircle2 className="h-5 w-5 text-zinc-900" /> Link generated — share it now (shown once)</p>
          <div className="mt-3 flex flex-col sm:flex-row gap-2">
            <Input readOnly value={created.url} onFocus={(e) => e.target.select()} className="font-mono text-xs flex-1" />
            <Button onClick={() => copyLink(created.url)}><Copy className="h-4 w-4" /> Copy link</Button>
            <a href={created.url} target="_blank" rel="noreferrer"><Button variant="secondary">Open form</Button></a>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Expires {fmtDate(created.expiresAt)} · Max {created.maxSubmissions} submission(s). The visitor still needs your approval before they can enter.</p>
        </Card>
      )}
      <Card className="workspace-data-table">
        {links === null ? <Spinner /> : links.length === 0 && hasFilters ? (
          <EmptyState icon={Search} title="No matching links" message="Try another approver or created date." action={<Button variant="secondary" onClick={clearFilters}>Clear filters</Button>} />
        ) : links.length === 0 ? (
          <EmptyState icon={Link2} title="No registration links yet" message="Generate a link and share it on WhatsApp/email — the visitor fills a short form and you approve from the dashboard." action={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Generate Link</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F3F6F9] border-b border-[#DCE5EE]"><tr><th className={thCls}>Link</th><th className={thCls}>Approver</th><th className={thCls}>Expires</th><th className={thCls}>Submissions</th><th className={thCls}>Status</th><th className={thCls}>Actions</th></tr></thead>
              <tbody className="divide-y divide-[#DCE5EE]">
                {links.map((l) => {
                  const isExpired = l.expiresAt ? new Date(l.expiresAt) <= new Date() : false;
                  const isActive = (l.effectiveStatus || l.status) === 'active' && !isExpired;
                  return (
                  <tr key={l._id} className="hover:bg-[#F3F6F9] transition-colors">
                    <td className={tdCls}><div className="font-medium text-[#243B5A]">{l.linkName || 'Visitor registration'}</div><div className="text-[12px] text-[#52647A]">Created {fmtDate(l.createdAt)}</div></td>
                    <td className={tdCls}>{l.assignedApprover?.fullName}</td>
                    <td className={tdCls}>{fmtDate(l.expiresAt)}</td>
                    <td className={tdCls}><span className="tabular-nums">{l.submissionCount} / {l.maxSubmissions}</span></td>
                    <td className={tdCls}><Badge status={l.effectiveStatus || l.status} /></td>
                    <td className={tdCls}>
                      <div className="flex gap-1.5">
                        <button onClick={() => setDetailsId(l._id)} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9]" title="View link details and submissions" aria-label="View link details and submissions">
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {isActive && (
                          <button
                            onClick={() => {
                              const url = l.url || (l.token ? `${window.location.origin}/register-visitor.html?token=${l.token}` : '') || savedUrls[l._id] || '';
                              if (url) copyLink(url);
                              else show('This link was created before row-copy was enabled — generate a new link to copy.', 'error');
                            }}
                            className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9] transition-colors"
                            title="Copy registration link"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isActive && <button onClick={() => setRevokeTarget(l)} className="rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#991B1B] hover:bg-red-50 transition-colors" title="Revoke link"><Trash2 className="h-3.5 w-3.5" /></button>}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {meta && meta.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 p-4 text-sm">
            <span className="text-zinc-600">Page {meta.page} of {meta.totalPages} · {meta.total} links</span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button variant="secondary" disabled={page >= meta.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </Card>

      <Modal open={open} onClose={() => setOpen(false)} title="Generate Registration Link">
        <form onSubmit={create} className="space-y-4">
          <Field label="Link name"><Input value={form.linkName} onChange={set('linkName')} placeholder="e.g. Vendor visits" /></Field>
          {isEmployee ? (
            <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2.5 text-[13px]">
              <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#52647A]">Approver &amp; meeting host</p>
              <p className="mt-0.5 font-medium text-[#243B5A]">{user?.fullName}{user?.department ? ` · ${user.department}` : ''}</p>
              <p className="mt-0.5 text-[12px] text-[#52647A]">Registrations from this link are routed directly to you.</p>
            </div>
          ) : (
            <>
              <Field label="Assigned approver" required hint="Approves every registration from this link">
                <Select required value={form.assignedApprover} onChange={set('assignedApprover')}>
                  <option value="">Select approver…</option>
                  {approvers.map((u) => <option key={u._id} value={u._id}>{u.fullName} — {u.role.replace(/_/g, ' ')}</option>)}
                </Select>
              </Field>
              <Field label="Meeting host" hint="Leave as Same as approver, or choose another employee when creating on their behalf.">
                <Select value={form.hostUserId} onChange={set('hostUserId')}>
                  <option value="">Same as approver</option>
                  {approvers.map((u) => <option key={u._id} value={u._id}>{u.fullName}{u.department ? ` — ${u.department}` : ''}</option>)}
                </Select>
              </Field>
            </>
          )}
          {gates.length > 0 && (
            <Field label="Default gate (optional)" hint="Leave empty to use the office's primary gate or choose at approval">
              <Select value={form.gateId} onChange={set('gateId')}>
                <option value="">Auto (primary active gate)</option>
                {gates.map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}
              </Select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Expires in (days)" required><Input type="number" min="1" max="90" required value={form.expiresInDays} onChange={set('expiresInDays')} /></Field>
            <Field label="Max submissions" required hint="1 = single-use (recommended)"><Input type="number" min="1" max="1000" required value={form.maxSubmissions} onChange={set('maxSubmissions')} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>Generate link</Button>
          </div>
        </form>
      </Modal>
      <ConfirmModal open={!!revokeTarget} onClose={() => setRevokeTarget(null)} onConfirm={revoke} loading={busy} danger title="Revoke this link?" message="The registration URL will stop working immediately. Already-submitted requests are unaffected." confirmLabel="Revoke link" />
      {detailsId && <LinkDetailsModal id={detailsId} onClose={() => setDetailsId(null)} />}
      <Toast toast={toast} />
    </div>
  );
}

// ---------------- Approvals ----------------
export function ApprovalsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState(null);
  const [gates, setGates] = useState([]);
  const [hosts, setHosts] = useState([]);
  const [gateChoices, setGateChoices] = useState({});
  const [hostChoices, setHostChoices] = useState({});
  const [issuedPass, setIssuedPass] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast, show } = useToast();
  const load = useCallback(async () => {
    try { setItems(await fetchAll('/approvals/pending')); }
    catch (e) { show(apiErrorMessage(e), 'error'); setItems([]); }
  }, [show]);
  const canReassignHost = ['company_admin', 'super_admin'].includes(user?.role) || isHrOrManager(user?.role);
  useEffect(() => {
    load();
    fetchAll('/gates').then((gts) => setGates(gts.filter((g) => g.status === 'active'))).catch(() => {});
    if (canReassignHost) {
      fetchAll('/users')
        .then((us) => setHosts(us.filter((u) => COMPANY_STAFF_ROLES.includes(u.role) && ['active', 'invited'].includes(u.status))))
        .catch(() => {});
    }
  }, [load, canReassignHost]);
  useSocketEvent(['approval:new', 'approval:decided', 'visitor:updated'], load);

  const approve = async (inv) => {
    setBusy(true);
    try {
      const selectedGateId = gateChoices[inv._id] || inv.gateId?._id || inv.gateId;
      const currentHostId = inv.hostUserId?._id || inv.hostUserId || '';
      const selectedHostId = hostChoices[inv._id] || currentHostId;
      const payload = {};
      if (selectedGateId) payload.gateId = selectedGateId;
      if (selectedHostId && String(selectedHostId) !== String(currentHostId)) payload.hostUserId = selectedHostId;
      const { data } = await client.post(`/approvals/${inv._id}/approve`, payload);
      if (inv.invitationSource !== 'walk_in' && data.data.gatePass && (data.data.gatePass.otp || data.data.gatePass.qrToken)) {
        show(`Approved ${inv.visitorId?.fullName}. Gate pass issued.`);
        setIssuedPass({ ...data.data.gatePass, referenceId: inv.referenceId, invitation: inv });
      } else {
        show(`Approved ${inv.visitorId?.fullName}. Guard notified to allow entry.`);
      }
      load();
    } catch (e) { show(apiErrorMessage(e, 'Could not approve'), 'error'); }
    finally { setBusy(false); }
  };
  const reject = async () => {
    if (!rejectTarget) return; setBusy(true);
    try { await client.post(`/approvals/${rejectTarget._id}/reject`, { reason }); show('Request rejected.'); setRejectTarget(null); setReason(''); load(); }
    catch (e) { show(apiErrorMessage(e), 'error'); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="Approvals" subtitle="Pending visitor requests awaiting your decision." actions={<Button variant="secondary" onClick={load}><RefreshCw className="h-4 w-4" /> Refresh</Button>} />
      <Card>
        {items === null ? <Spinner /> : items.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="All caught up" message="No pending approvals. New self-registrations and walk-ins will appear here." />
        ) : (
          <div className="divide-y divide-zinc-200">
            {items.map((inv) => (
              <div key={inv._id} className="p-4 sm:p-5 flex flex-col lg:flex-row gap-4">
                <div className="flex gap-3 flex-1 min-w-0">
                  {inv.visitorId?.photograph ? (
                    <img src={inv.visitorId.photograph} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover border border-[#DCE5EE]" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#243B5A] font-medium text-[12px]">
                      {(inv.visitorId?.fullName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
                    </span>
                  )}
                  <div className="min-w-0 text-[13px]">
                    <p className="font-semibold text-[#243B5A]">
                      {inv.visitorId?.fullName}{' '}
                      <span className="font-normal text-[#52647A]">· {inv.visitorId?.organization || 'Independent visitor'}</span>
                    </p>
                    <p className="text-[#52647A] flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                      <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" />{inv.visitorId?.phone}</span>
                      {inv.visitorId?.email && <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" />{inv.visitorId.email}</span>}
                      <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{inv.isMultiDay && inv.visitEndDate ? `${fmtDate(inv.visitDate)} – ${fmtDate(inv.visitEndDate)}` : `${fmtDate(inv.visitDate)} ${inv.expectedArrival}`}</span>
                    </p>
                    <p className="text-[#243B5A] mt-1"><span className="text-[#52647A]">Purpose:</span> {inv.purpose || '—'} · <span className="text-[#52647A]">Host:</span> {inv.hostUserId?.fullName} · <span className="text-[#52647A]">Where:</span> {inv.locationId?.locationName} / {inv.gateId?.gateName}</p>
                    {(inv.accompanyingCount > 0 || inv.idProofType || inv.assetsCarried || inv.visitorId?.vehicleNumber) && (
                      <p className="text-[12px] text-[#52647A] mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                        {inv.accompanyingCount > 0 && <span>Accompanying: <b className="text-[#243B5A]">{formatAccompanying(inv.accompanyingCount, inv.accompanyingNames)}</b></span>}
                        {inv.idProofType && <span>ID: <b className="font-mono text-[#243B5A]">{formatIdProof(inv.idProofType, inv.idProofLast4)}</b></span>}
                        {inv.assetsCarried && <span>Items: <b className="text-[#243B5A]">{inv.assetsCarried}</b></span>}
                        {inv.visitorId?.vehicleNumber && <span>Vehicle: <b className="text-[#243B5A]">{inv.visitorId.vehicleNumber}</b></span>}
                      </p>
                    )}
                    <p className="text-[11px] text-[#52647A] mt-1 font-mono">{inv.referenceId} · via {inv.invitationSource?.replace(/_/g, ' ')}{inv.invitationSource === 'walk_in' ? ' (waiting at the gate)' : ''}</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2 shrink-0 lg:w-44">
                  {canReassignHost && hosts.length > 0 && (
                    <Select
                      aria-label="Meeting host"
                      value={hostChoices[inv._id] || inv.hostUserId?._id || inv.hostUserId || ''}
                      onChange={(e) => setHostChoices((h) => ({ ...h, [inv._id]: e.target.value }))}
                      className="!py-1.5 !text-xs"
                    >
                      {hosts.map((h) => <option key={h._id} value={h._id}>{h.fullName}{h.department ? ` · ${h.department}` : ''}</option>)}
                    </Select>
                  )}
                  {gates.length > 1 && (
                    <Select
                      aria-label="Entry gate"
                      value={gateChoices[inv._id] || inv.gateId?._id || inv.gateId || ''}
                      onChange={(e) => setGateChoices((g) => ({ ...g, [inv._id]: e.target.value }))}
                      className="!py-1.5 !text-xs"
                    >
                      {gates.map((g) => <option key={g._id} value={g._id}>{g.gateName}</option>)}
                    </Select>
                  )}
                  <div className="flex lg:flex-col gap-2">
                    <Button loading={busy} onClick={() => approve(inv)} className="flex-1 lg:flex-none"><Check className="h-4 w-4" /> Approve</Button>
                    <Button variant="danger" onClick={() => setRejectTarget(inv)} className="flex-1 lg:flex-none"><XCircle className="h-4 w-4" /> Reject</Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <GatePassModal pass={issuedPass} onClose={() => setIssuedPass(null)} />
      <Modal open={!!rejectTarget} onClose={() => setRejectTarget(null)} title="Reject this request?">
        <p className="text-sm text-zinc-600">The visitor will be notified by email. No gate pass will be issued.</p>
        <div className="mt-4"><Field label="Reason (optional)"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Wrong date — please re-register" /></Field></div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setRejectTarget(null)}>Back</Button>
          <Button variant="danger" loading={busy} onClick={reject}>Reject request</Button>
        </div>
      </Modal>
      <Toast toast={toast} />
    </div>
  );
}
