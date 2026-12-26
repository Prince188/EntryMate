import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ShieldCheck, QrCode, KeyRound, Bell, Clock, MapPin, CheckCircle2, XCircle, ArrowRight, Building2, Phone, Mail, CalendarDays, User, Lock, Camera, Trash2 } from 'lucide-react';
import client, { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { PublicHeader } from '../components/Layout';
import { VisitorPass } from './public/PublicLayout';
import { Button, Card, Field, Input, PhoneInput, Select, Textarea, Spinner, isValidEmail, isValidIndianPhone, phoneDigits } from '../components/ui';
import { IN_RUPEE, fmtDate, todayISO, ID_PROOF_LABELS } from '../utils/format';
import { optimizeImageUrl } from '../utils/image';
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
              <img
                src={optimizeImageUrl('https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1100&q=80', { width: 1100 })}
                alt="Modern office building"
                width={1100}
                height={288}
                loading="lazy"
                decoding="async"
                className="rounded-xl h-72 w-full object-cover"
              />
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
          {['login', 'register'].includes(variant) && <p className="auth-parent-brand">by Inoverse Technologies</p>}
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-16 pt-4 sm:px-10">
          <div className="w-full max-w-sm">
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.025em] text-[#243B5A]">{title}</h1>
            {subtitle && <p className="mt-2 text-[14px] leading-relaxed text-[#52647A]">{subtitle}</p>}
            <div className="mt-8">{children}</div>
            {variant !== 'login' && <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.12em] text-[#61758A]">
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
      </aside> : <aside className="hidden flex-col justify-between overflow-hidden bg-[#243B5A] px-12 py-10 lg:flex">
        <div className="flex items-center justify-between">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#61758A]">Visitor management · India</p>
          <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#61758A]">Since 2026</span>
        </div>

        <div className="flex items-center gap-12 py-10">
          <div className="min-w-0">
            <h2 className="max-w-md text-[34px] font-semibold leading-[1.08] tracking-[-0.03em] text-white">
              The gate register,
              <br />
              <span className="text-[#61758A]">digitised.</span>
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
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#61758A]">{s}</span>
                </div>
              ))}
            </div>
          </div>
          <VisitorPass className="hidden shrink-0 xl:block" />
        </div>

        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#61758A]">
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
      <div className="mt-6 rounded-md bg-[#F3F6F9] border border-[#DCE5EE] p-4 text-[12px] leading-relaxed text-[#52647A]">
        <p className="font-semibold text-[#243B5A] flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Demo accounts (after first seed)</p>
        <p className="mt-1.5">Super Admin: <span className="font-mono text-[#243B5A]">super@entrymate.in / Admin@123</span><br />Company Admin: <span className="font-mono text-[#243B5A]">admin@abctech.in / Demo@123</span><br />HR: <span className="font-mono text-[#243B5A]">hr@abctech.in</span> · Employee: <span className="font-mono text-[#243B5A]">rohan@abctech.in</span> · Guard: <span className="font-mono text-[#243B5A]">guard1@abctech.in</span> (all <span className="font-mono text-[#243B5A]">Demo@123</span>)</p>
      </div>
    </AuthShell>
  );
}

export function RegisterCompanyPage() {
  return (
    <AuthShell variant="register" title="Company onboarding" subtitle="Company workspaces are created and provisioned by EntryMate Super Admin.">
      <div className="space-y-4">
        <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-4 text-[13px] leading-relaxed text-[#52647A]">
          Public self-registration is disabled. If your organization is onboarding onto EntryMate, please contact your EntryMate account administrator to provision your company workspace and owner invitation.
        </div>
        <Link to="/login" className="block">
          <Button className="w-full">Go to Login</Button>
        </Link>
        <p className="text-center text-[12px] text-[#52647A]">
          Need assistance? Contact <a href="mailto:support@entrymate.in" className="font-medium text-[#243B5A] hover:underline">support@entrymate.in</a>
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
    if (!password) return setError('Please enter a new password');
    if (password.length < 8) return setError('Password must be at least 8 characters');
    if (!confirm) return setError('Please confirm your new password');
    if (password !== confirm) return setError('Passwords do not match. Please re-enter both fields.');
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
        <form onSubmit={submit} noValidate className="space-y-4">
          {inviteInfo && (
            <div className="rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-3 text-[12px] text-[#243B5A]">
              <p className="font-semibold">{inviteInfo.fullName} · <span className="capitalize">{inviteInfo.role?.replace(/_/g, ' ')}</span></p>
              <p className="text-[#52647A]">{inviteInfo.companyName}{inviteInfo.branchName ? ` — ${inviteInfo.branchName}` : ''}</p>
            </div>
          )}
          {error && <div className="rounded-xl bg-rose-500/10 px-4 py-3 text-sm font-medium text-rose-600 ring-1 ring-rose-500/30">{error}</div>}
          <Field label="New password" required hint="At least 8 characters">
            <Input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
            {password && password.length < 8 && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Password must be at least 8 characters</span>}
          </Field>
          <Field label="Confirm password" required>
            <Input type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {confirm && password !== confirm && <span className="mt-1 block text-[11px] font-medium text-[#991B1B]">Passwords do not match</span>}
          </Field>
          <Button className="w-full" type="submit" loading={busy}>{isActivate ? 'Activate account' : 'Update password'}</Button>
        </form>
      )}
    </AuthShell>
  );
}

// Compress/resize uploaded selfie so payload stays compact and fast on mobile
function resizeVisitorPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Please select an image file.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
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
  const minDate = todayISO();
  const [form, setForm] = useState({
    visitorName: '', visitorPhone: '', visitorEmail: '', visitorOrganization: '',
    accompanyingCount: 0, accompanyingNames: [],
    idProofType: '', idProofLast4: '', assetsCarried: '', photograph: '',
    purpose: '', visitDate: minDate, expectedArrival: '', expectedDeparture: '',
    vehicleNumber: '', policyAccepted: false,
  });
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

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await resizeVisitorPhoto(file);
      setForm((f) => ({ ...f, photograph: dataUrl }));
    } catch (err) {
      setError(err.message || 'Could not process photo');
    }
  };

  useEffect(() => {
    client.get(`/public/registration/${token}`)
      .then((r) => setInfo(r.data.data))
      .catch((err) => setLoadError(apiErrorMessage(err, 'This link is invalid, expired, or no longer active.')))
      .finally(() => setLoading(false));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!form.visitorName.trim()) { setError('Please enter your full name'); return; }
    if (form.visitorName.trim().length < 2) { setError('Visitor name must be at least 2 characters'); return; }
    if (!form.visitorEmail.trim()) { setError('Please enter your email address'); return; }
    if (!isValidEmail(form.visitorEmail)) { setError('Enter a valid email address'); return; }
    if (!form.purpose.trim()) { setError('Please enter the purpose of your visit'); return; }
    if (!isValidIndianPhone(form.visitorPhone)) {
      setError('Enter a valid 10-digit mobile number'); return;
    }
    if (!form.visitDate) { setError('Please select a visit date'); return; }
    if (form.visitDate < minDate) { setError('Visit date cannot be in the past'); return; }
    if (form.expectedArrival && form.expectedDeparture && form.expectedDeparture <= form.expectedArrival) {
      setError('Expected departure time must be after expected arrival time'); return;
    }
    if (!form.policyAccepted) {
      setError('Please confirm the visitor & safety guidelines checkbox before submitting.');
      return;
    }
    if (form.idProofType && form.idProofLast4.trim().length !== 4) {
      setError('Please enter the last 4 characters of your selected ID, or clear the ID type.');
      return;
    }
    const guestNames = form.accompanyingNames.slice(0, form.accompanyingCount).map((n) => n.trim());
    if (form.accompanyingCount > 0 && guestNames.some((n) => !n)) {
      setError('Please enter the full name of each accompanying guest.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await client.post(`/public/registration/${token}/submit`, {
        ...form, visitorPhone: `+91${phoneDigits(form.visitorPhone)}`,
        accompanyingCount: form.accompanyingCount,
        accompanyingNames: guestNames,
        idProofLast4: form.idProofLast4.trim().toUpperCase(),
      });
      setSubmitted(data.data);
    } catch (err) { setError(apiErrorMessage(err, 'Could not submit your registration')); }
    finally { setBusy(false); }
  };

  if (loading) return <div className="min-h-screen bg-[#F3F6F9] flex items-center justify-center"><Spinner label="Checking your registration link…" /></div>;

  return (
    <div className="visitor-registration-theme min-h-screen bg-[#F3F6F9]">
      <header className="border-b border-[#DCE5EE] bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-[#243B5A] text-white"><ShieldCheck className="h-4 w-4" /></span>
          <div>
            <p className="text-[14px] font-semibold text-[#243B5A]">EntryMate Visitor Registration</p>
            <p className="text-[12px] text-[#52647A]">No account needed · Your details go only to the company you’re visiting</p>
          </div>
        </div>
      </header>
      <main className="visitor-registration-main mx-auto max-w-3xl px-4 py-6 sm:py-10">
        {loadError ? (
          <Card className="p-8 text-center">
            <XCircle className="mx-auto h-10 w-10 text-[#991B1B]" />
            <h2 className="mt-3 text-[18px] font-semibold text-[#243B5A]">This link isn’t valid</h2>
            <p className="mx-auto mt-2 max-w-md text-[13px] text-[#52647A]">{loadError}</p>
            <p className="mt-3 text-[12px] text-[#52647A]">Registration links expire and can be single-use. Please ask your host for a fresh link.</p>
          </Card>
        ) : submitted ? (
          <Card className="p-6 sm:p-8 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-[#243B5A]" />
            <h2 className="mt-4 text-[20px] font-semibold text-[#243B5A]">Registration submitted</h2>
            <p className="mt-2 text-[13px] text-[#52647A]">Your request is awaiting approval from your host at <b className="text-[#243B5A]">{info?.companyName}</b>.</p>
            <div className="mx-auto mt-6 max-w-sm rounded-md bg-[#F3F6F9] border border-[#DCE5EE] p-4 text-left text-[13px] space-y-2">
              <p className="flex justify-between"><span className="text-[#52647A]">Reference</span><b className="font-mono text-[#243B5A]">{submitted.referenceId}</b></p>
              <p className="flex justify-between"><span className="text-[#52647A]">Visit date</span><b className="text-[#243B5A]">{fmtDate(submitted.visitDate)}</b></p>
              <p className="flex justify-between"><span className="text-[#52647A]">Status</span><b className="text-[#243B5A]">Pending approval</b></p>
            </div>
            <p className="mt-4 flex items-start justify-center gap-2 text-[13px] text-[#52647A]"><Mail className="mt-0.5 h-4 w-4 shrink-0" />Once approved, your OTP &amp; QR gate pass will be emailed to you. Please keep your phone handy at the gate.</p>
          </Card>
        ) : (
          <>
            <div className="visitor-registration-intro">
              <p className="visitor-registration-eyebrow">Visitor invitation</p>
              <h1>Register for your visit</h1>
              <p>Share your details with your host before you arrive.</p>
            </div>
            <Card className="p-5 sm:p-6 mb-4">
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-md border border-[#DCE5EE] bg-[#F3F6F9] text-[#243B5A]"><Building2 className="h-5 w-5" /></span>
                <div className="flex-1 min-w-[180px]">
                  <h2 className="font-semibold text-[#243B5A] text-[16px]">{info?.companyName}</h2>
                  <p className="text-[13px] text-[#52647A] flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{info?.locationName}{info?.city ? `, ${info.city}` : ''}{info?.gateName ? ` · ${info.gateName}` : ''}</p>
                </div>
                <div className="text-[13px] text-[#52647A]">
                  <p className="flex items-center gap-1.5"><User className="h-3.5 w-3.5 text-[#52647A]" />Meeting: <b className="text-[#243B5A]">{info?.hostName || '—'}</b></p>
                  {info?.department && <p className="flex items-center gap-1.5 mt-0.5"><Building2 className="h-3.5 w-3.5 text-[#52647A]" />{info.department}</p>}
                </div>
              </div>
              <p className="mt-3 text-[12px] text-[#52647A] flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 shrink-0" />This link is valid until {fmtDate(info?.expiresAt)}. Submitting does not guarantee entry — your host must approve, after which you’ll receive an OTP &amp; QR pass.</p>
            </Card>

            <Card className="visitor-registration-form p-5 sm:p-6">
              <form onSubmit={submit} noValidate className="mt-4 space-y-4">
                {error && <div className="rounded-md bg-red-50 px-4 py-3 text-[13px] font-medium text-[#991B1B] border border-red-200">{error}</div>}
                <section className="visitor-registration-section">
                <h2>Your details</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Full name" required><Input required value={form.visitorName} onChange={set('visitorName')} placeholder="e.g. Neha Sharma" /></Field>
                  <Field label="Mobile number" required><PhoneInput required value={form.visitorPhone} onChange={set('visitorPhone')} /></Field>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Email" required hint="Your OTP & QR gate pass will be emailed here"><Input type="email" required value={form.visitorEmail} onChange={set('visitorEmail')} placeholder="you@example.com" /></Field>
                  <Field label="Organization"><Input value={form.visitorOrganization} onChange={set('visitorOrganization')} placeholder="Company you’re coming from" /></Field>
                </div>
                <Field label="Photo / selfie (recommended)" hint="Helps security verify you faster at the gate">
                  <div className="flex items-center gap-3">
                    {form.photograph ? (
                      <>
                        <img src={form.photograph} alt="Visitor preview" width={48} height={48} loading="lazy" decoding="async" className="h-12 w-12 rounded-md object-cover border border-[#DCE5EE]" />
                        <Button type="button" variant="secondary" onClick={() => setForm((f) => ({ ...f, photograph: '' }))}><Trash2 className="h-3.5 w-3.5" /> Remove</Button>
                      </>
                    ) : (
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#DCE5EE] bg-[#F3F6F9] px-3.5 py-2 text-[13px] font-medium text-[#243B5A] hover:bg-[#E7EEF5] transition-colors">
                        <Camera className="h-4 w-4" /> Take selfie / upload photo
                        <input type="file" accept="image/*" capture="user" onChange={handlePhoto} className="hidden" />
                      </label>
                    )}
                  </div>
                </Field>
                </section>
                <section className="visitor-registration-section">
                <h2>Visit details</h2>
                <Field label="Purpose of visit" required><Textarea required value={form.purpose} onChange={set('purpose')} placeholder="e.g. Meeting with Rohan Patel about the project" /></Field>
                <div className="grid sm:grid-cols-3 gap-4">
                  <Field label="Visit date" required><Input type="date" required min={minDate} value={form.visitDate} onChange={set('visitDate')} /></Field>
                  <Field label="Expected arrival"><Input type="time" value={form.expectedArrival} onChange={set('expectedArrival')} /></Field>
                  <Field label="Expected departure"><Input type="time" value={form.expectedDeparture} onChange={set('expectedDeparture')} /></Field>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Accompanying guests" hint="Additional people arriving with you (0 if alone)">
                    <div className="inline-flex items-center rounded-md border border-[#DCE5EE] bg-white overflow-hidden">
                      <button
                        type="button"
                        aria-label="Decrease accompanying guests"
                        disabled={form.accompanyingCount <= 0}
                        onClick={() => setAccompanyingCount(form.accompanyingCount - 1)}
                        className="px-3.5 py-2 text-[15px] font-semibold text-[#243B5A] hover:bg-[#F3F6F9] disabled:opacity-40"
                      >−</button>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Accompanying guests count"
                        value={form.accompanyingCount}
                        onChange={(e) => setAccompanyingCount(e.target.value.replace(/[^\d]/g, ''))}
                        className="w-14 border-x border-[#DCE5EE] py-2 text-center text-[13px] font-semibold tabular-nums text-[#243B5A] focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase accompanying guests"
                        disabled={form.accompanyingCount >= 20}
                        onClick={() => setAccompanyingCount(form.accompanyingCount + 1)}
                        className="px-3.5 py-2 text-[15px] font-semibold text-[#243B5A] hover:bg-[#F3F6F9] disabled:opacity-40"
                      >+</button>
                    </div>
                  </Field>
                  <Field label="Vehicle number (if arriving by vehicle)"><Input value={form.vehicleNumber} onChange={set('vehicleNumber')} placeholder="GJ 05 AB 1234" /></Field>
                </div>
                {form.accompanyingCount > 0 && (
                  <div className="grid sm:grid-cols-2 gap-3 rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-3.5">
                    {Array.from({ length: form.accompanyingCount }).map((_, idx) => (
                      <Field key={idx} label={`Guest ${idx + 1} full name`} required>
                        <Input
                          required
                          maxLength={100}
                          value={form.accompanyingNames[idx] || ''}
                          onChange={(e) => setGuestName(idx, e.target.value)}
                          placeholder={`Full name of guest ${idx + 1}`}
                        />
                      </Field>
                    ))}
                  </div>
                )}
                </section>
                <section className="visitor-registration-section">
                <h2>Security &amp; gate check-in (optional)</h2>
                <div className="grid sm:grid-cols-2 gap-4">
                  <Field label="Govt / Company ID type" hint="Used to cross-check physical ID at the gate">
                    <Select value={form.idProofType} onChange={(e) => setForm({ ...form, idProofType: e.target.value, ...(e.target.value ? {} : { idProofLast4: '' }) })}>
                      <option value="">None / Not provided</option>
                      {Object.entries(ID_PROOF_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                    </Select>
                  </Field>
                  <Field label="Last 4 digits / characters of ID" hint="Only last 4 — never enter your full ID number">
                    <Input
                      maxLength={4}
                      disabled={!form.idProofType}
                      value={form.idProofLast4}
                      onChange={(e) => setForm({ ...form, idProofLast4: e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toUpperCase() })}
                      placeholder={form.idProofType ? 'e.g. 1234' : 'Select ID type first'}
                      className="font-mono uppercase tracking-widest"
                    />
                  </Field>
                </div>
                <Field label="Items / equipment carried in" hint="Declare laptops, cameras, tools, or samples for smooth gate check-out">
                  <Input maxLength={200} value={form.assetsCarried} onChange={set('assetsCarried')} placeholder="e.g. 1 Dell laptop, product samples" />
                </Field>
                <label className="mt-3 flex items-start gap-2.5 rounded-md border border-[#DCE5EE] bg-[#F3F6F9] p-3.5 text-[13px] text-[#243B5A] cursor-pointer">
                  <input
                    type="checkbox"
                    required
                    checked={form.policyAccepted}
                    onChange={(e) => setForm({ ...form, policyAccepted: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-[#DCE5EE] text-[#243B5A]"
                  />
                  <span>I confirm that the details provided are accurate and agree to follow {info?.companyName || 'the host company'}’s visitor, confidentiality, and campus safety guidelines.</span>
                </label>
                </section>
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
