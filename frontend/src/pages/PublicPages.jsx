import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ShieldCheck, QrCode, KeyRound, Bell, Clock, MapPin, CheckCircle2, XCircle, ArrowRight, Building2, Phone, Mail, CalendarDays, User, Lock } from 'lucide-react';
import client, { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { PublicHeader } from '../components/Layout';
import { VisitorPass } from './public/PublicLayout';
import { Button, Card, Field, Input, Select, Textarea, Spinner } from '../components/ui';
import { IN_RUPEE, fmtDate } from '../utils/format';
import { ReceptionIllustration } from './public/WorkplaceIllustrations';
import BrandLogo from '../components/BrandLogo';
import './public/login-theme.css';

export function LandingPage() {
  const [plans, setPlans] = useState([]);
  const { user } = useAuth();
  const dest = user ? (user.role === 'super_admin' ? '/super' : ['security_guard', 'security_supervisor'].includes(user.role) ? '/guard' : '/app') : null;
  useEffect(() => {
    client.get('/public/plans').then((r) => setPlans(r.data.data || [])).catch(() => {});
  }, []);
  const features = [
    { icon: User, title: 'Pre-register visitors', text: 'HR, managers and employees invite visitors or share a secure self-registration link. No phone calls to the gate.' },
    { icon: KeyRound, title: 'OTP + QR gate pass', text: 'Approved visitors receive a one-time OTP and a non-guessable QR pass by email. One pass, one entry — no duplicates.' },
    { icon: QrCode, title: 'Guard verifies in seconds', text: 'Mobile-first guard app: enter OTP or scan QR at the assigned gate only. Wrong-gate and expired passes are rejected.' },
    { icon: Bell, title: 'Instant notifications', text: 'Hosts get arrival, check-in and check-out alerts. Approval requests land in the dashboard the moment a visitor registers.' },
    { icon: MapPin, title: 'Multi-location, multi-gate', text: 'Surat Head Office, Ahmedabad Branch, your factory — each location and gate is managed centrally, enforced by your plan.' },
    { icon: ShieldCheck, title: 'Tenant-isolated & audited', text: 'Every company has an isolated workspace. Subscription limits are enforced on the backend; every gate action is audit-logged.' },
  ];
  const steps = [
    ['1', 'Invite or share a link', 'An employee creates an invitation, or generates a registration link to share with the visitor.'],
    ['2', 'Visitor registers', 'The visitor fills a short mobile form — name, phone, purpose, date. No account needed.'],
    ['3', 'Host approves', 'HR / manager / host approves in one click. A digital gate pass with OTP + QR is issued.'],
    ['4', 'Guard verifies & checks in', 'At the gate, the guard scans the QR or enters the OTP, confirms identity, and entry is recorded.'],
  ];
  return (
    <div className="min-h-screen bg-white">
      <PublicHeader />
      <section className="bg-zinc-900 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24 grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-brand-200 ring-1 ring-white/15">
              Visitor Management & Digital Gate Pass SaaS · Made for India
            </span>
            <h1 className="mt-5 text-4xl sm:text-5xl font-bold leading-[1.08] tracking-tight">
              Pre-approved visitors.<br />Faster entry.<br /><span className="text-zinc-500">Complete gate visibility.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base sm:text-lg leading-relaxed text-zinc-600">
              EntryMate replaces the manual register and the guard’s phone calls. Visitors pre-register, hosts approve,
              guards verify an OTP or QR in seconds — and you always know who is inside, where, and since when.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              {dest ? (
                <Link to={dest} className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-6 py-3.5 font-semibold hover:bg-brand-600">Open my dashboard <ArrowRight className="h-4 w-4" /></Link>
              ) : (
                <>
                  <Link to="/register" className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-6 py-3.5 font-semibold hover:bg-brand-600">Register your company <ArrowRight className="h-4 w-4" /></Link>
                  <Link to="/login" className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 font-semibold ring-1 ring-white/20 text-white">Log in</Link>
                </>
              )}
            </div>
            <div className="mt-8 grid grid-cols-3 max-w-md gap-4 text-center sm:text-left">
              {[['OTP + QR', 'one-time gate pass'], ['Multi-location', 'gates & guards'], ['₹999/mo', 'Starter plan']].map(([a, b]) => (
                <div key={a}><p className="font-bold text-zinc-900">{a}</p><p className="text-xs text-zinc-500">{b}</p></div>
              ))}
            </div>
          </div>
          <div className="relative hidden lg:block">
            <Card className="p-2 shadow-2xl rotate-1">
              <img src="https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1100&q=80" alt="Modern office building" className="rounded-xl h-72 w-full object-cover" />
            </Card>
            <Card className="absolute -bottom-8 -left-6 w-72 p-4 shadow-xl -rotate-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-500/10 text-zinc-900"><CheckCircle2 className="h-5 w-5" /></span>
                <div>
                  <p className="text-sm font-bold text-zinc-900">Visitor checked in</p>
                  <p className="text-xs text-zinc-500">Neha Sharma · Visitor Gate · just now</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 text-xs">
                <span className="text-zinc-500">OTP verified</span><span className="font-mono font-bold tracking-widest text-zinc-900">●●●●●●</span>
              </div>
            </Card>
          </div>
        </div>
      </section>

      <section id="features" className="mx-auto max-w-7xl px-4 sm:px-6 py-16">
        <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 text-center">Everything between “visitor arrives” and “welcome in”</h2>
        <p className="mt-2 text-center text-zinc-500">Built for offices, factories, warehouses, campuses and business parks.</p>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f) => (
            <Card key={f.title} className="p-6 hover:shadow-lg transition">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-500/10 text-zinc-900"><f.icon className="h-5 w-5" /></span>
              <h3 className="mt-4 font-bold text-zinc-900">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">{f.text}</p>
            </Card>
          ))}
        </div>
      </section>

      <section id="how" className="bg-zinc-50 border-y border-zinc-200">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-16">
          <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 text-center">How EntryMate works</h2>
          <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {steps.map(([n, t, d]) => (
              <div key={n} className="rounded-xl bg-white border border-zinc-200 p-6">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-900 text-white text-sm font-bold">{n}</span>
                <h3 className="mt-4 font-bold text-zinc-900">{t}</h3>
                <p className="mt-1.5 text-sm text-zinc-500 leading-relaxed">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="mx-auto max-w-7xl px-4 sm:px-6 py-16">
        <h2 className="text-2xl sm:text-3xl font-bold text-zinc-900 text-center">Simple, plan-based pricing</h2>
        <p className="mt-2 text-center text-zinc-500">Limits are enforced by your subscription — locations and gates you activate must fit your plan.</p>
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
          {plans.map((p) => (
            <Card key={p._id} className={`p-6 flex flex-col ${p.slug === 'growth' ? 'ring-2 ring-zinc-900 shadow-lg relative' : ''}`}>
              {p.slug === 'growth' && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-600 px-3 py-1 text-[11px] font-bold text-white">MOST POPULAR</span>}
              <h3 className="font-bold text-zinc-900">{p.planName}</h3>
              <p className="mt-2 text-3xl font-bold text-zinc-900">{p.isCustom ? 'Custom' : `${IN_RUPEE(p.monthlyPrice)}`}<span className="text-sm font-medium text-zinc-500">{p.isCustom ? '' : '/month'}</span></p>
              <ul className="mt-4 space-y-2 text-sm text-zinc-600 flex-1">
                <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-zinc-900 shrink-0 mt-0.5" />{p.locationLimit >= 100 ? 'Custom locations' : `${p.locationLimit} location${p.locationLimit > 1 ? 's' : ''}`}</li>
                <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-zinc-900 shrink-0 mt-0.5" />{p.gateLimit >= 500 ? 'Custom gates' : `${p.gateLimit} gates`}</li>
                {(p.features || []).slice(0, 4).map((f) => (
                  <li key={f} className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-zinc-900 shrink-0 mt-0.5" />{f}</li>
                ))}
              </ul>
              <Link to="/register" className={`mt-5 rounded-xl px-4 py-2.5 text-center text-sm font-semibold ${p.slug === 'growth' ? 'bg-brand-600 text-white hover:bg-brand-700' : 'bg-zinc-100 text-zinc-900 hover:bg-zinc-200'}`}>
                {p.isCustom ? 'Talk to sales' : 'Start free trial'}
              </Link>
            </Card>
          ))}
          {!plans.length && <p className="col-span-full text-center text-sm text-zinc-500">Loading plans…</p>}
        </div>
      </section>

      <footer className="bg-zinc-900 text-zinc-500">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-sm"><span className="font-bold text-zinc-900">EntryMate</span> — Smart Visitor Management. Faster, Safer Entry.</p>
          <p className="text-xs">Multi-tenant SaaS for offices, factories, warehouses & campuses across India.</p>
        </div>
      </footer>
    </div>
  );
}

export function AuthShell({ title, subtitle, children, variant }) {
  return (
    <div className={variant === 'login' ? 'auth-shell login-theme grid min-h-screen bg-white lg:grid-cols-2' : 'auth-shell grid min-h-screen bg-white lg:grid-cols-2'}>
      <div className="flex flex-col">
        <div className="px-6 py-6 sm:px-10">
          <BrandLogo />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16 pt-4 sm:px-10">
          <div className="w-full max-w-sm">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-[#111111]">{title}</h1>
            {subtitle && <p className="mt-2 text-[14px] leading-relaxed text-[#6E6E73]">{subtitle}</p>}
            <div className="mt-8">{children}</div>
            {variant !== 'login' && <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.12em] text-[#86868B]">
              Tenant-isolated workspace · Hashed credentials · Rate-limited sign-in
            </p>}
          </div>
        </div>
      </div>

      {variant === 'login' ? <aside className="login-art-panel">
        <div className="login-art-content">
          <p className="login-art-label"><span></span> Visitor management</p>
          <ReceptionIllustration />
          <h2>Every visitor, accounted for.</h2>
          <p>Manage invitations, arrivals and gate records in one workspace.</p>
        </div>
      </aside> : <aside className="hidden flex-col justify-between overflow-hidden bg-[#111111] px-12 py-10 lg:flex">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#86868B]">Visitor management · India</p>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#86868B]">Since 2026</span>
        </div>

        <div className="flex items-center gap-12 py-10">
          <div className="min-w-0">
            <h2 className="max-w-md text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] text-white">
              The gate register,
              <br />
              <span className="text-[#86868B]">digitised.</span>
            </h2>
            <p className="mt-4 max-w-sm text-[14px] leading-relaxed text-[#A1A1AA]">
              Every visitor pre-approved, every entry verified by OTP or QR, every gate visible in one place.
            </p>
            <div className="mt-8 border-t border-white/15">
              {[
                ['Neha Sharma', 'Approved · 10:30 AM'],
                ['Sunita Verma', 'Checked in · 09:12 AM'],
                ['Arjun Nair', 'Pending approval'],
              ].map(([n, s]) => (
                <div key={n} className="flex items-center justify-between border-b border-white/15 py-3">
                  <span className="text-[13px] text-white">{n}</span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#86868B]">{s}</span>
                </div>
              ))}
            </div>
          </div>
          <VisitorPass className="hidden shrink-0 xl:block" />
        </div>

        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#86868B]">
          Surat HO · Ahmedabad Branch · Factories · Campuses
        </p>
      </aside>}
    </div>
  );
}

export function LoginPage() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const data = await login(form.email.trim(), form.password);
      const role = data.user.role;
      navigate(role === 'super_admin' ? '/super' : ['security_guard', 'security_supervisor'].includes(role) ? '/guard' : '/app', { replace: true });
    } catch (err) { setError(apiErrorMessage(err, 'Invalid email or password')); }
    finally { setBusy(false); }
  };
  return (
    <AuthShell variant="login" title="Welcome back" subtitle="Log in to your EntryMate workspace.">
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded-xl bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 ring-1 ring-rose-500/30">{error}</div>}
        <Field label="Email" required><Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@company.in" autoComplete="username" /></Field>
        <Field label="Password" required><Input type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" autoComplete="current-password" /></Field>
        <div className="flex justify-end"><Link to="/forgot-password" className="text-sm font-semibold text-zinc-900 hover:underline">Forgot password?</Link></div>
        <Button className="w-full" loading={busy} type="submit">Log in</Button>
      </form>
      <div className="mt-6 rounded-md bg-[#F5F5F7] border border-[#E5E5E7] p-4 text-[12px] leading-relaxed text-[#6E6E73]">
        <p className="font-semibold text-[#111111] flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Demo accounts (after first seed)</p>
        <p className="mt-1.5">Super Admin: <span className="font-mono text-[#111111]">super@entrymate.in / Admin@123</span><br />Company Admin: <span className="font-mono text-[#111111]">admin@abctech.in / Demo@123</span><br />HR: <span className="font-mono text-[#111111]">hr@abctech.in</span> · Employee: <span className="font-mono text-[#111111]">rohan@abctech.in</span> · Guard: <span className="font-mono text-[#111111]">guard1@abctech.in</span> (all <span className="font-mono text-[#111111]">Demo@123</span>)</p>
      </div>
    </AuthShell>
  );
}

export function RegisterCompanyPage() {
  return (
    <AuthShell title="Company onboarding" subtitle="Company workspaces are created and provisioned by EntryMate Super Admin.">
      <div className="space-y-4">
        <div className="rounded-md border border-[#E5E5E7] bg-[#F5F5F7] p-4 text-[13px] leading-relaxed text-[#6E6E73]">
          Public self-registration is disabled. If your organization is onboarding onto EntryMate, please contact your EntryMate account administrator to provision your company workspace and owner invitation.
        </div>
        <Link to="/login" className="block">
          <Button className="w-full">Go to Login</Button>
        </Link>
        <p className="text-center text-[12px] text-[#6E6E73]">
          Need assistance? Contact <a href="mailto:support@entrymate.in" className="font-medium text-[#111111] hover:underline">support@entrymate.in</a>
        </p>
      </div>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg('');
    try { const { data } = await client.post('/auth/forgot-password', { email }); setMsg(data.message); }
    catch (err) { setMsg(apiErrorMessage(err)); }
    finally { setBusy(false); }
  };
  return (
    <AuthShell title="Forgot password" subtitle="We’ll email you a reset link (valid 1 hour).">
      <form onSubmit={submit} className="space-y-4">
        {msg && <div className="rounded-xl bg-zinc-500/10 px-4 py-3 text-sm font-medium text-zinc-900 ring-1 ring-zinc-400/30">{msg}</div>}
        <Field label="Email" required><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.in" /></Field>
        <Button className="w-full" type="submit" loading={busy}>Send reset link</Button>
      </form>
      <p className="mt-5 text-center text-sm"><Link to="/login" className="font-semibold text-zinc-900 hover:underline">Back to login</Link></p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const isActivate = params.get('mode') === 'activate' || window.location.pathname.includes('activate');
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState('');
  const [inviteInfo, setInviteInfo] = useState(null);
  const [error, setError] = useState(''); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (!isActivate) return;
    const email = params.get('email') || '';
    const token = params.get('token') || '';
    if (!email || !token) return;
    client.get('/auth/activate-account', { params: { email, token } })
      .then((r) => setInviteInfo(r.data.data))
      .catch(() => {});
  }, [isActivate, params]);

  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (password !== confirm) return setError('Passwords do not match');
    setBusy(true);
    try {
      const endpoint = isActivate ? '/auth/activate-account' : '/auth/reset-password';
      await client.post(endpoint, { email: params.get('email') || '', token: params.get('token') || '', password });
      setDone(true); setTimeout(() => navigate('/login'), 1200);
    } catch (err) { setError(apiErrorMessage(err, 'Link is invalid or expired')); }
    finally { setBusy(false); }
  };
  return (
    <AuthShell
      title={isActivate ? 'Activate your account' : 'Reset password'}
      subtitle={isActivate ? 'Set your password to activate your EntryMate account.' : 'Choose a new password for your account.'}
    >
      {done ? (
        <div className="text-center py-4"><CheckCircle2 className="mx-auto h-10 w-10 text-zinc-900" /><p className="mt-3 font-semibold text-zinc-900">{isActivate ? 'Account activated.' : 'Password updated.'} Redirecting to login…</p></div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {inviteInfo && (
            <div className="rounded-md border border-[#E5E5E7] bg-[#F5F5F7] p-3 text-[12px] text-[#111111]">
              <p className="font-semibold">{inviteInfo.fullName} · <span className="capitalize">{inviteInfo.role?.replace(/_/g, ' ')}</span></p>
              <p className="text-[#6E6E73]">{inviteInfo.companyName}{inviteInfo.branchName ? ` — ${inviteInfo.branchName}` : ''}</p>
            </div>
          )}
          {error && <div className="rounded-xl bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 ring-1 ring-rose-500/30">{error}</div>}
          <Field label="New password" required><Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          <Field label="Confirm password" required><Input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
          <Button className="w-full" type="submit" loading={busy}>{isActivate ? 'Activate account' : 'Update password'}</Button>
        </form>
      )}
    </AuthShell>
  );
}

// ---------------- Visitor portal (public, token-based) ----------------
export function VisitorRegistrationPage() {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const token = params.token || searchParams.get('token') || '';
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitted, setSubmitted] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ visitorName: '', visitorPhone: '', visitorEmail: '', visitorOrganization: '', purpose: '', visitDate: new Date().toISOString().slice(0, 10), expectedArrival: '', expectedDeparture: '', vehicleNumber: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  useEffect(() => {
    client.get(`/public/registration/${token}`)
      .then((r) => setInfo(r.data.data))
      .catch((err) => setLoadError(apiErrorMessage(err, 'This link is invalid, expired, or no longer active.')))
      .finally(() => setLoading(false));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const { data } = await client.post(`/public/registration/${token}/submit`, form);
      setSubmitted(data.data);
    } catch (err) { setError(apiErrorMessage(err, 'Could not submit your registration')); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="min-h-screen bg-[#F5F5F7] flex items-center justify-center"><Spinner label="Checking your registration link…" /></div>;

  return (
    <div className="visitor-registration-theme min-h-screen bg-[#F3F6F9]">
      <header className="border-b border-[#E5E5E7] bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#111111] text-white"><ShieldCheck className="h-4 w-4" /></span>
          <div>
            <p className="text-[14px] font-semibold text-[#111111]">EntryMate Visitor Registration</p>
            <p className="text-[12px] text-[#6E6E73]">No account needed · Your details go only to the company you’re visiting</p>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:py-10">
        {loadError ? (
          <Card className="p-8 text-center">
            <XCircle className="mx-auto h-10 w-10 text-[#991B1B]" />
            <h2 className="mt-3 text-[18px] font-semibold text-[#111111]">This link isn’t valid</h2>
            <p className="mx-auto mt-2 max-w-md text-[13px] text-[#6E6E73]">{loadError}</p>
            <p className="mt-3 text-[12px] text-[#6E6E73]">Registration links expire and can be single-use. Please ask your host for a fresh link.</p>
          </Card>
        ) : submitted ? (
          <Card className="p-6 sm:p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#111111]" />
            <h2 className="mt-4 text-[20px] font-semibold text-[#111111]">Registration submitted</h2>
            <p className="mt-2 text-[13px] text-[#6E6E73]">Your request is awaiting approval from your host at <b className="text-[#111111]">{info?.companyName}</b>.</p>
            <div className="mx-auto mt-6 max-w-sm rounded-md bg-[#F5F5F7] border border-[#E5E5E7] p-4 text-left text-[13px] space-y-2">
              <p className="flex justify-between"><span className="text-[#6E6E73]">Reference</span><b className="font-mono text-[#111111]">{submitted.referenceId}</b></p>
              <p className="flex justify-between"><span className="text-[#6E6E73]">Visit date</span><b className="text-[#111111]">{fmtDate(submitted.visitDate)}</b></p>
              <p className="flex justify-between"><span className="text-[#6E6E73]">Status</span><b className="text-[#111111]">Pending approval</b></p>
            </div>
            <p className="mt-4 flex items-start justify-center gap-2 text-[13px] text-[#6E6E73]"><Mail className="mt-0.5 h-4 w-4 shrink-0" />Once approved, your OTP &amp; QR gate pass will be emailed to you. Please keep your phone handy at the gate.</p>
          </Card>
        ) : (
          <>
            <Card className="p-5 sm:p-6 mb-4">
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-md border border-[#E5E5E7] bg-[#F5F5F7] text-[#111111]"><Building2 className="h-5 w-5" /></span>
                <div className="flex-1 min-w-[180px]">
                  <h2 className="font-semibold text-[#111111] text-[16px]">{info?.companyName}</h2>
                  <p className="text-[13px] text-[#6E6E73] flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{info?.locationName}{info?.city ? `, ${info.city}` : ''}</p>
                </div>
                <div className="text-[13px] text-[#6E6E73]">
                  <p className="flex items-center gap-1.5"><User className="h-3.5 w-3.5 text-[#6E6E73]" />Meeting: <b className="text-[#111111]">{info?.hostName || '—'}</b></p>
                  {info?.department && <p className="flex items-center gap-1.5 mt-0.5"><Building2 className="h-3.5 w-3.5 text-[#6E6E73]" />{info.department}</p>}
                </div>
              </div>
              <p className="mt-3 text-[12px] text-[#6E6E73] flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 shrink-0" />This link is valid until {fmtDate(info?.expiresAt)}. Submitting does not guarantee entry — your host must approve, after which you’ll receive an OTP &amp; QR pass.</p>
            </Card>

            <Card className="p-5 sm:p-6">
              <h3 className="text-[15px] font-semibold text-[#111111]">Your details</h3>
              <form onSubmit={submit} className="mt-4 space-y-4">
                {error && <div className="rounded-md bg-red-50 px-4 py-3 text-[13px] font-medium text-[#991B1B] border border-red-200">{error}</div>}
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Full name" required><Input required value={form.visitorName} onChange={set('visitorName')} placeholder="e.g. Neha Sharma" /></Field>
                  <Field label="Mobile number" required><Input required value={form.visitorPhone} onChange={set('visitorPhone')} placeholder="+91 …" inputMode="tel" /></Field>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Email" hint="Your gate pass will be emailed here"><Input type="email" value={form.visitorEmail} onChange={set('visitorEmail')} placeholder="you@example.com" /></Field>
                  <Field label="Organization"><Input value={form.visitorOrganization} onChange={set('visitorOrganization')} placeholder="Company you’re coming from" /></Field>
                </div>
                <Field label="Purpose of visit" required><Textarea required value={form.purpose} onChange={set('purpose')} placeholder="e.g. Meeting with Rohan Patel about the project" /></Field>
                <div className="grid sm:grid-cols-3 gap-4">
                  <Field label="Visit date" required><Input type="date" required value={form.visitDate} onChange={set('visitDate')} /></Field>
                  <Field label="Expected arrival"><Input value={form.expectedArrival} onChange={set('expectedArrival')} placeholder="10:30 AM" /></Field>
                  <Field label="Expected departure"><Input value={form.expectedDeparture} onChange={set('expectedDeparture')} placeholder="12:00 PM" /></Field>
                </div>
                <Field label="Vehicle number (if arriving by vehicle)"><Input value={form.vehicleNumber} onChange={set('vehicleNumber')} placeholder="GJ 05 AB 1234" /></Field>
                <Button type="submit" className="w-full sm:w-auto" loading={busy}>Submit registration</Button>
                <p className="text-xs text-zinc-500 flex items-center gap-1"><Phone className="h-3.5 w-3.5" />We’ll only use this information to manage your visit.</p>
              </form>
            </Card>
          </>
        )}
      </main>
    </div>
  );
}
