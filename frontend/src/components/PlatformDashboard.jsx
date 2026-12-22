import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CreditCard, IndianRupee, CalendarClock, RefreshCw, Users, DoorOpen, ArrowUpRight } from 'lucide-react';
import { fmtDate, fmtDateTime, statusLabel } from '../utils/format';
import AnimatedNumber from './AnimatedNumber';
import './platform-dashboard.css';

function Panel({ title, subtitle, action, children, className = '' }) {
  return <section className={'pd-panel ' + className}>
    <div className="pd-panel-head"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
    {children}
  </section>;
}

function Metric({ icon: Icon, label, value, detail, to, currency }) {
  return <Link className="pd-metric" to={to}>
    <div className="pd-metric-top"><span className="pd-icon"><Icon size={19} /></span><ArrowUpRight size={16} /></div>
    <p className="pd-metric-label">{label}</p><strong><AnimatedNumber value={value} currency={currency} /></strong><p className="pd-muted">{detail}</p>
  </Link>;
}

function ActivityChart({ daily }) {
  const [metric, setMetric] = useState('companies');
  const max = Math.max(1, ...daily.map((d) => d[metric]));
  const total = daily.reduce((n, d) => n + d[metric], 0);
  return <Panel title="Platform activity" subtitle="Daily totals over the last 30 days · UTC" className="pd-chart-panel">
    <div className="pd-chart-controls">
      <strong><AnimatedNumber value={total} /> <span>{metric === 'companies' ? 'new companies' : 'paid invoices'}</span></strong>
      <div className="pd-tabs" aria-label="Chart metric">
        {[['companies', 'Companies'], ['paidInvoices', 'Paid invoices']].map(([key, label]) =>
          <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>{label}</button>)}
      </div>
    </div>
    <div className="pd-chart" role="img" aria-label={`30-day chart, ${total} ${metric === 'companies' ? 'new companies' : 'paid invoices'}`}>
      <div className="pd-chart-grid"><span>{max}</span><span>{Math.round(max / 2)}</span><span>0</span></div>
      <div className="pd-bars">{daily.map((d) => <div key={d.day} className="pd-bar-slot" title={d.day + ' · ' + d[metric]}>
        <span key={metric} style={{ height: (d[metric] / max * 100) + '%' }} />
      </div>)}</div>
    </div>
    <div className="pd-chart-dates"><span>{daily[0]?.day}</span><span>{daily[daily.length - 1]?.day}</span></div>
  </Panel>;
}

function Distribution({ title, subtitle, rows, labelKey }) {
  const total = rows.reduce((n, r) => n + r.count, 0);
  return <Panel title={title} subtitle={subtitle}>
    {rows.length ? <div className="pd-distribution">{rows.map((r, i) => {
      const label = labelKey === 'status' ? statusLabel(r.status) : r.name;
      return <div key={label + i}><div className="pd-row"><span>{label}</span><b><AnimatedNumber value={r.count} /></b></div>
        <div className="pd-track"><span style={{ width: (total ? r.count / total * 100 : 0) + '%' }} /></div>
      </div>;
    })}</div> : <p className="pd-empty">No subscription data yet.</p>}
  </Panel>;
}

export default function PlatformDashboard({ data, loading, error, onRefresh }) {
  const o = data?.overview;
  return <div className="platform-dashboard">
    <div className="pd-heading">
      <div><p className="pd-eyebrow">EntryMate platform</p><h1>Platform overview</h1>
        <p className="pd-muted">Company growth, subscription performance and work requiring attention.</p></div>
      <button className="pd-refresh" onClick={onRefresh} disabled={loading}><RefreshCw size={16} /> {loading ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {error && <div className="pd-error" role="alert">{error} <button onClick={onRefresh}>Retry</button></div>}
    {!data && !error && <p className="pd-empty">Loading platform overview…</p>}
    {data && o && <>
      <p className="pd-timestamp">Updated {fmtDateTime(o.asOf)}</p>
      <div className="pd-metrics">
        <Metric icon={Building2} label="Companies" value={data.totalCompanies} detail={data.activeCompanies + ' active · ' + data.suspendedCompanies + ' suspended'} to="/super/companies" />
        <Metric icon={IndianRupee} label="Estimated MRR" value={o.estimatedMrr} currency detail="Active paid monthly and annual plans" to="/super/subscriptions" />
        <Metric icon={CreditCard} label="Paid active subscriptions" value={o.paidActiveSubscriptions} detail="Monthly and annual recurring plans" to="/super/subscriptions" />
        <Metric icon={CalendarClock} label="Ending in 30 days" value={o.upcomingCount} detail="Active and trial subscriptions" to="/super/subscriptions" />
      </div>
      <section className="pd-action-section">
        <div className="pd-panel-head"><div><p className="pd-eyebrow">Operations</p><h2>Action queue</h2></div></div>
        <div className="pd-queue-grid">
          {[
            ['Renewal requests', o.pendingRequests, 'Pending review', '/super/subscriptions'],
            ['Overdue subscriptions', o.overdueCount, 'Past due or ended', '/super/subscriptions'],
            ['Trial endings', o.trialEnding, 'Within 7 days', '/super/subscriptions'],
            ['Invoice follow-up', o.invoiceQueue.pending + o.invoiceQueue.failed, o.invoiceQueue.pending + ' pending · ' + o.invoiceQueue.failed + ' failed', '/super/transactions'],
          ].map(([title, count, detail, to]) => <Link key={title} to={to} className="pd-queue-item">
            <span><b>{title}</b><small>{detail}</small></span><strong><AnimatedNumber value={count} /></strong><ArrowUpRight size={15} />
          </Link>)}
        </div>
      </section>
      <div className="pd-main-grid">
        <ActivityChart daily={o.daily} />
        <Distribution title="Plan distribution" subtitle="Active and trial subscriptions with time remaining" rows={o.planDistribution} />
      </div>
      <div className="pd-main-grid">
        <Panel title="Upcoming subscription end dates" subtitle="Next 30 days · earliest first" action={<Link to="/super/subscriptions">View subscriptions</Link>}>
          {o.upcoming.length ? <div className="pd-list">{o.upcoming.map((s) => <div className="pd-list-row" key={s._id}>
            <div><b>{s.companyId?.companyName || 'Company unavailable'}</b><p>{s.planId?.planName || 'Unknown plan'} · {statusLabel(s.subscriptionStatus)}</p></div>
            <span>{fmtDate(s.endDate)}</span>
          </div>)}</div> : <p className="pd-empty">No subscriptions end in the next 30 days.</p>}
        </Panel>
        <Distribution title="Subscription statuses" subtitle="Recorded status across all subscriptions" rows={o.subscriptionStatuses} labelKey="status" />
      </div>
      <Panel title="Billing activity" subtitle="Recorded payments with a paid date in the last 30 UTC calendar days" action={<Link to="/super/transactions">View transactions</Link>}>
        <div className="pd-billing-total"><strong><AnimatedNumber value={o.paidInvoiceAmount30d} currency /></strong><span>Paid invoice value · excludes records without a payment date</span></div>
      </Panel>
      <Panel title="Recent companies" subtitle="Latest platform registrations" action={<Link to="/super/companies">View companies</Link>}>
        <div className="pd-table-wrap"><table className="pd-table"><thead><tr><th>Company</th><th>Plan</th><th>Registered</th><th>Status</th></tr></thead>
          <tbody>{data.recentCompanies.map((c) => <tr key={c._id}><td><b>{c.companyName}</b><small>{c.companyCode}</small></td>
            <td>{c.subscription?.planId?.planName || '—'}</td><td>{fmtDate(c.createdAt)}</td><td><span className="pd-status">{statusLabel(c.status)}</span></td></tr>)}</tbody>
        </table></div>
        {!data.recentCompanies.length && <p className="pd-empty">No companies registered yet.</p>}
      </Panel>
      <div className="pd-footprint"><span><Users size={16} /> <AnimatedNumber value={data.totalUsers} /> registered users</span>
        <span><DoorOpen size={16} /> <AnimatedNumber value={data.activeGates} /> active gates</span>
        <span><Building2 size={16} /> <AnimatedNumber value={data.activeLocations} /> active locations</span></div>
    </>}
  </div>;
}
