import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Clock, DoorOpen, Hourglass, UserCheck, Users } from 'lucide-react';
import { companyDestinations } from './companyDestinations';
import { Badge, Button, Input, Spinner } from './ui';
import AnimatedNumber from './AnimatedNumber';
import { durationMins, fmtDate } from '../utils/format';
import '../pages/company-overview.css';

function VisitorIdentity({ item }) {
  const name = item.visitorId?.fullName || 'Visitor';
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return <div className="ov-identity">
    <span className="ov-avatar" aria-hidden="true">
      {item.visitorId?.photograph ? <img src={item.visitorId.photograph} alt="" width={36} height={36} loading="lazy" decoding="async" /> : initials}
    </span>
    <span className="ov-person"><strong>{name}</strong><small>{item.visitorId?.organization || item.referenceId || '—'}</small></span>
  </div>;
}

export default function CompanyOverview({
  user, company, data, date, setDate, error, canManage, isAdmin, isManager,
  quickApprove, approvalBusyId, onReject, onExit, onPass, clearStale, clearingStale,
}) {
  const [tab, setTab] = useState('recent');
  const groups = companyDestinations(user, data?.pendingApprovals);
  const pending = data?.pendingApprovals ?? 0;
  const inside = data?.currentlyInside ?? 0;
  const metrics = [
    { label: date ? 'Visitors on date' : 'Total visitors', value: data?.visitorsToday, icon: Users },
    { label: 'Approved visits', value: data?.expectedVisitors, icon: UserCheck },
    { label: 'Currently inside', value: inside, icon: DoorOpen, to: '/app/visitors?status=checked_in', tone: 'live' },
    { label: 'Pending approvals', value: pending, icon: Hourglass, to: '/app/approvals', tone: pending ? 'attention' : '' },
  ];
  const rows = tab === 'recent' ? data?.recentActivity : data?.expectedTodayList;

  return <>
    <header className="ov-header">
      <div>
        <p className="ov-kicker">{company?.companyName || 'Company workspace'}</p>
        <h1>Dashboard</h1>
        <p className="ov-subtitle">{canManage ? 'Company activity and visitor operations' : 'Your visitor activity and requests'}</p>
      </div>
      <div className="ov-header-actions">
        <label className="ov-date"><CalendarDays size={16} aria-hidden="true" /><span className="sr-only">Activity date</span>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>
    </header>
    <nav className="ov-navigation" aria-label="Dashboard shortcuts">
      {groups.map((group) => <div className="ov-nav-group" key={group.title}>
        <h2>{group.title}</h2>
        <div className="ov-nav-buttons">
          {group.items.map(({ to, icon: Icon, title, primary, count }) => (
            <Link key={to} to={to} className={`ov-nav-button ${primary ? 'ov-primary' : ''}`}>
              <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
              {title}
              {count > 0 && <span className="ov-nav-count">{count}</span>}
            </Link>
          ))}
        </div>
      </div>)}
    </nav>
    {error && <p className="ov-error" role="alert">{error}</p>}
    {!data && !error && <Spinner label="Loading activity…" />}
    {data && <>
      <div className="ov-metrics">
        {metrics.map(({ label, value, icon: Icon, to, tone }) => {
          const content = <><span className={`ov-metric-icon ${tone || ''}`}><Icon size={19} strokeWidth={1.8} /></span>
            <span><small>{label}</small><strong><AnimatedNumber value={value ?? 0} /></strong></span></>;
          return to ? <Link className="ov-metric" key={label} to={to}>{content}</Link> : <div className="ov-metric" key={label}>{content}</div>;
        })}
      </div>
      <div className="ov-content">
        <section className="ov-panel ov-activity">
          <div className="ov-panel-heading"><div><h2>Visitor activity</h2><p>Visit details and current status</p></div>
            <Link className="ov-link" to="/app/visitors">All visitors <ArrowRight size={14} /></Link>
          </div>
          <div className="ov-tabs" aria-label="Visitor activity views">
            <button type="button" aria-pressed={tab === 'recent'} onClick={() => setTab('recent')}>Recent activity</button>
            <button type="button" aria-pressed={tab === 'expected'} onClick={() => setTab('expected')}>Expected {date ? 'on date' : 'today'} <span>{data.expectedTodayCount ?? 0}</span></button>
          </div>
          <div className="ov-table-scroll">
            <table className="ov-table">
              <thead><tr><th>Visitor</th><th>Host</th><th>Visit date</th><th>Gate</th><th>Status</th>{tab === 'expected' && <th>Pass</th>}</tr></thead>
              <tbody>{(rows || []).map((inv) => {
                const hostId = inv.hostUserId?._id || inv.hostUserId;
                const canViewPass = isAdmin || (hostId && String(hostId) === String(user?._id)) || (isManager && inv.createdBy && String(inv.createdBy) === String(user?._id));
                return <tr key={inv._id}>
                  <td><VisitorIdentity item={inv} /></td>
                  <td data-label="Host">{inv.hostUserId?.fullName || '—'}</td>
                  <td data-label="Visit date">{fmtDate(inv.visitDate)}<small>{inv.expectedArrival || 'Anytime'}</small></td>
                  <td data-label="Gate">{inv.gateId?.gateName || '—'}</td>
                  <td data-label="Status"><Badge status={inv.approvalStatus} /></td>
                  {tab === 'expected' && <td data-label="Pass">{canViewPass && inv.invitationSource !== 'walk_in' ? <button className="ov-text-button" onClick={() => onPass(inv)}>Pass</button> : '—'}</td>}
                </tr>;
              })}</tbody>
            </table>
            {!rows?.length && <p className="ov-empty">{tab === 'recent' ? 'No recent visitor activity.' : 'No approved visitors expected.'}</p>}
          </div>
        </section>
        <aside className="ov-side">
          <section className="ov-panel">
            <div className="ov-panel-heading"><h2>Approval queue <span className="ov-pill">{pending}</span></h2><Link className="ov-link" to="/app/approvals">View all <ArrowRight size={14} /></Link></div>
            <div className="ov-side-list">
              {(data.pendingApprovalList || []).slice(0, 3).map((inv) => <div className="ov-side-row" key={inv._id}>
                <VisitorIdentity item={inv} />
                <p>Meets {inv.hostUserId?.fullName || '—'} · {fmtDate(inv.visitDate)}</p>
                {inv.canAction && <div className="ov-row-actions">
                  <Button className="ov-mini" disabled={!!approvalBusyId} loading={approvalBusyId === inv._id} onClick={() => quickApprove(inv)}>Approve</Button>
                  <Button className="ov-mini" variant="secondary" disabled={!!approvalBusyId} onClick={() => onReject(inv)}>Reject</Button>
                </div>}
              </div>)}
              {!data.pendingApprovalList?.length && <p className="ov-empty">No pending requests.</p>}
            </div>
          </section>
          <section className="ov-panel">
            <div className="ov-panel-heading"><h2>Inside now <span className="ov-pill">{inside}</span></h2><Link className="ov-link" to="/app/visitors?status=checked_in">View all <ArrowRight size={14} /></Link></div>
            <div className="ov-side-list">
              {(data.insideVisitors || []).slice(0, 3).map((log) => <div className="ov-side-row" key={log._id}>
                <VisitorIdentity item={log} />
                <div className="ov-inside-meta"><span><Clock size={13} /> {durationMins(log.checkInTime)} · {log.entryGateId?.gateName || 'Gate'}</span>
                  {log.canExit && <button className="ov-text-button" onClick={() => onExit(log)}>Exit</button>}
                </div>
                {log.isOverstay && <span className="ov-overdue">Overdue</span>}
              </div>)}
              {!data.insideVisitors?.length && <p className="ov-empty">No visitors inside.</p>}
            </div>
            {isAdmin && data.previousDayInside > 0 && <div className="ov-side-footer"><Button variant="secondary" className="ov-mini" loading={clearingStale} onClick={clearStale}>Clear previous-day visits</Button></div>}
          </section>
        </aside>
      </div>
      {canManage && <section className="ov-office">
        <div><h2>Office &amp; gates</h2><p>{data.locations?.[0]?.locationName || company?.companyName || 'Office'} · {data.activeGates ?? 0} active gates</p></div>
        <div className="ov-gates">{(data.gates || []).slice(0, 5).map((gate) => <span key={gate._id}>{gate.gateName} <Badge status={gate.status} /></span>)}
          {isAdmin && <Link className="ov-link" to="/app/gates">Manage gates <ArrowRight size={14} /></Link>}
        </div>
      </section>}
    </>}
  </>;
}
