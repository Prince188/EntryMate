import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, MapPin, ClipboardList, CreditCard, Settings, Menu, X, LogOut, Building2,
  ScrollText, Wallet, ChevronDown, Bell, WifiOff, RefreshCw,
} from 'lucide-react';
import client from '../api/client';
import { flushOfflineQueue, listOfflineQueue } from '../utils/offlineDb';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import BrandLogo from './BrandLogo';
import './workspace-theme.css';

export function Logo({ light }) {
  return <BrandLogo surface={light ? 'dark' : 'light'} />;
}

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  company_admin: 'Company Admin',
  hr_manager: 'HR / Manager',
  hr: 'HR',
  manager: 'Manager',
  employee: 'Employee',
  security_supervisor: 'Security Supervisor',
  security_guard: 'Security Guard',
};

function NavItem({ to, icon: Icon, label, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `workspace-nav-item flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
          isActive
            ? 'workspace-nav-active bg-[#243B5A] text-white'
            : 'text-[#52647A] hover:bg-[#F3F6F9] hover:text-[#243B5A]'
        }`
      }
    >
      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

function LiveActivityControl() {
  const { connected, notifications, unreadCount, markAllRead, clearNotifications } = useSocket();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const toggle = () => {
    setOpen((v) => {
      const next = !v;
      if (next) markAllRead();
      return next;
    });
  };

  return (
    <div className="relative flex items-center gap-2.5">
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE5EE] bg-[#F3F6F9] px-2.5 py-1 text-[11px] font-medium text-[#243B5A]"
        title={connected ? 'Real-time updates connected' : 'Reconnecting real-time updates…'}
      >
        <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-zinc-400'}`} />
        <span className="hidden sm:inline">{connected ? 'Live' : 'Syncing'}</span>
      </span>

      <button
        type="button"
        onClick={toggle}
        aria-label="Live activity notifications"
        className="relative rounded-md border border-[#DCE5EE] bg-white p-1.5 text-[#243B5A] hover:bg-[#F3F6F9] transition-colors"
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#243B5A] px-1 text-[10px] font-semibold text-white">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-[#DCE5EE] bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-[#DCE5EE] px-3.5 py-2.5">
              <span className="text-[12px] font-semibold text-[#243B5A]">Live activity</span>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="text-[11px] font-medium text-[#416B95] hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#DCE5EE]">
              {notifications.length === 0 ? (
                <p className="px-3.5 py-6 text-center text-[12px] text-[#52647A]">
                  No live updates yet. Arrivals, approvals and check-outs will appear here automatically.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      if (n.to) navigate(n.to);
                    }}
                    className="block w-full px-3.5 py-2.5 text-left hover:bg-[#F3F6F9] transition-colors"
                  >
                    <p className="text-[12px] font-semibold text-[#243B5A]">{n.title}</p>
                    {n.message && <p className="mt-0.5 text-[12px] text-[#52647A]">{n.message}</p>}
                    <p className="mt-1 text-[10px] font-mono text-[#52647A]">
                      {new Date(n.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LiveToastBanner() {
  const { liveBanner, dismissBanner } = useSocket();
  const navigate = useNavigate();
  if (!liveBanner) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-[#DCE5EE] bg-white p-3.5 shadow-lg">
      <div className="flex items-start gap-2.5">
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
        <button
          type="button"
          onClick={() => {
            const dest = liveBanner.to;
            dismissBanner();
            if (dest) navigate(dest);
          }}
          className="min-w-0 flex-1 text-left"
        >
          <p className="text-[12px] font-semibold text-[#243B5A] truncate">{liveBanner.title}</p>
          {liveBanner.message && <p className="mt-0.5 text-[12px] text-[#52647A] line-clamp-2">{liveBanner.message}</p>}
        </button>
        <button
          type="button"
          onClick={dismissBanner}
          aria-label="Dismiss notification"
          className="rounded p-0.5 text-[#52647A] hover:bg-[#F3F6F9] hover:text-[#243B5A]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function OfflineSyncPill() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshCount = useCallback(() => {
    listOfflineQueue().then((items) => setPendingCount(items.length)).catch(() => {});
  }, []);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      await flushOfflineQueue(client);
      refreshCount();
    } finally {
      setSyncing(false);
    }
  }, [refreshCount]);

  useEffect(() => {
    refreshCount();
    const onOnline = () => { setOnline(true); syncNow(); };
    const onOffline = () => { setOnline(false); refreshCount(); };
    const onQueue = () => refreshCount();
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('entrymate:offline-queue', onQueue);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('entrymate:offline-queue', onQueue);
    };
  }, [refreshCount, syncNow]);

  if (online && pendingCount === 0) return null;
  return (
    <button
      type="button"
      onClick={online ? syncNow : undefined}
      title={online ? 'Sync queued offline actions' : 'Offline — gate actions will queue and auto-sync'}
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900"
    >
      {online ? <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} /> : <WifiOff className="h-3 w-3" />}
      <span>{online ? `Sync ${pendingCount}` : `Offline${pendingCount ? ` (${pendingCount})` : ''}`}</span>
    </button>
  );
}

export function AppLayout({ variant }) {
  const { user, company, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const isSuper = variant === 'super';
  const isGuard = variant === 'guard';

  const superNav = [
    { to: '/super', icon: LayoutDashboard, label: 'Dashboard', end: true },
    { to: '/super/companies', icon: Building2, label: 'Companies' },
    { to: '/super/plans', icon: CreditCard, label: 'Plans & Pricing' },
    { to: '/super/subscriptions', icon: ScrollText, label: 'Subscriptions' },
    { to: '/super/locations', icon: MapPin, label: 'Offices' },
    { to: '/super/transactions', icon: Wallet, label: 'Transactions' },
    { to: '/super/audit', icon: ClipboardList, label: 'Audit Logs' },
    { to: '/super/settings', icon: Settings, label: 'Settings' },
  ];

  const visibleNav = superNav;

  const activeItem =
    visibleNav.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to))) ||
    visibleNav[0];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  if (!isSuper) {
    const homePath = isGuard ? '/guard' : '/app';
    const atHome = pathname === homePath;
    return (
      <div className="workspace-shell company-workspace min-h-screen">
        <header className="company-hub-header">
          <div className="company-hub-header-inner">
            <div className="company-hub-brand">
              <Logo />
              <span className="company-hub-company">{company?.companyName || (isGuard ? 'Security workspace' : 'Company workspace')}</span>
            </div>
            <div className="company-hub-account">
              <OfflineSyncPill />
              <LiveActivityControl />
              <span className="company-hub-user">{user?.fullName} · {ROLE_LABELS[user?.role] || user?.role}</span>
              <button type="button" onClick={handleLogout} className="company-hub-logout">
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </div>
          </div>
        </header>
        <main className="company-hub-main">
          {!atHome && (
            <Link to={homePath} className="company-hub-back">
              <span aria-hidden="true">←</span> Back to dashboard
            </Link>
          )}
          <Outlet />
        </main>
        <LiveToastBanner />
      </div>
    );
  }

  return (
    <div className="workspace-shell min-h-screen lg:flex">
      {/* Mobile top bar */}
      <header className="workspace-mobile-bar lg:hidden sticky top-0 z-40 flex h-14 items-center justify-between border-b border-[#DCE5EE] bg-white px-4">
        <Logo />
        <div className="flex items-center gap-2">
          <LiveActivityControl />
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-[#243B5A] hover:bg-[#F3F6F9]"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Sidebar */}
      <aside
        className={`workspace-sidebar fixed inset-y-0 left-0 z-50 w-64 transform bg-white border-r border-[#DCE5EE] flex flex-col transition-transform duration-150 lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-14 items-center justify-between px-5 border-b border-[#DCE5EE]">
          <Logo />
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-md p-1 text-[#52647A] hover:bg-[#F3F6F9] hover:text-[#243B5A]"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {company && !isSuper && (
          <div className="px-5 py-3.5 border-b border-[#DCE5EE]">
            <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#52647A]">
              Workspace
            </p>
            <p className="mt-0.5 truncate text-[13px] font-semibold text-[#243B5A]">
              {company.companyName}
            </p>
            <p className="text-[11px] font-mono text-[#52647A]">
              {company.companyCode} · {company.city || 'India'}
            </p>
          </div>
        )}

        {isSuper && (
          <div className="px-5 py-3.5 border-b border-[#DCE5EE]">
            <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-[#52647A]">
              Platform
            </p>
            <p className="mt-0.5 text-[13px] font-semibold text-[#243B5A]">
              EntryMate Super Admin
            </p>
          </div>
        )}

        <nav
          className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5"
          onClick={() => setMobileOpen(false)}
        >
          {visibleNav.map((item) => <NavItem key={item.to + item.label} {...item} />)}
        </nav>

        <div className="border-t border-[#DCE5EE] p-3 relative">
          <button
            onClick={() => setProfileOpen((v) => !v)}
            className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 hover:bg-[#F3F6F9] text-left transition-colors"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#243B5A] text-[11px] font-medium text-white">
              {(user?.fullName || 'U')
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-[#243B5A]">
                {user?.fullName}
              </span>
              <span className="block truncate text-[11px] text-[#52647A]">
                {ROLE_LABELS[user?.role] || user?.role}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#52647A]" />
          </button>

          {profileOpen && (
            <div className="absolute bottom-full left-3 right-3 mb-1.5 rounded-md border border-[#DCE5EE] bg-white p-1.5 z-20">
              <p className="px-2.5 py-2 text-[11px] text-[#52647A] border-b border-[#DCE5EE]">
                Signed in as
                <br />
                <span className="font-medium text-[#243B5A] break-all">{user?.email}</span>
              </p>
              <button
                onClick={handleLogout}
                className="mt-1 flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium text-[#991B1B] hover:bg-[#F3F6F9] transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" /> Log out
              </button>
            </div>
          )}
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#243B5A]/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main workspace column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Minimal desktop top bar */}
        <header className="workspace-topbar hidden lg:flex h-14 shrink-0 items-center justify-between border-b border-[#DCE5EE] bg-white px-8">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="text-[#52647A]">Platform</span>
            <span className="workspace-breadcrumb-divider" aria-hidden="true">/</span>
            <span className="font-medium text-[#243B5A]">{activeItem?.label || 'Overview'}</span>
          </div>
          <div className="workspace-topbar-actions flex items-center gap-4 text-[12px] text-[#52647A]">
            <LiveActivityControl />
            <span className="workspace-role-label">{ROLE_LABELS[user?.role] || user?.role}</span>
            <button
              onClick={handleLogout}
              className="workspace-logout inline-flex items-center gap-1.5 text-[#52647A] hover:text-[#243B5A] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" /> Log out
            </button>
          </div>
        </header>

        <main className="flex-1">
          <div className="workspace-content mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
            <Outlet />
          </div>
        </main>
      </div>

      <LiveToastBanner />
    </div>
  );
}

const PUBLIC_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
];

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#DCE5EE] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Logo />
          <nav className="hidden items-center gap-8 text-[13px] md:flex">
            {PUBLIC_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className={`transition-colors ${
                  pathname === l.to ? 'font-medium text-[#243B5A]' : 'text-[#52647A] hover:text-[#243B5A]'
                }`}
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="hidden items-center gap-5 md:flex">
            <Link
              to="/pricing"
              className="text-[13px] font-medium text-[#52647A] transition-colors hover:text-[#243B5A]"
            >
              Pricing
            </Link>
            <Link
              to="/login"
              className="rounded-md bg-[#243B5A] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#304B69]"
            >
              Log in
            </Link>
          </div>
          <button
            onClick={() => setOpen(true)}
            className="-mr-2 rounded-md p-2 text-[#243B5A] hover:bg-[#F3F6F9] md:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white text-[#243B5A] md:hidden">
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-[#DCE5EE] px-5">
            <Logo />
            <button
              onClick={() => setOpen(false)}
              className="-mr-2 rounded-md p-2 hover:bg-[#F3F6F9]"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex-1 overflow-y-auto px-5 py-4">
            {PUBLIC_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setOpen(false)}
                className={`block border-b border-[#DCE5EE] py-4 text-[16px] font-medium ${
                  pathname === l.to ? 'text-[#243B5A]' : 'text-[#52647A]'
                }`}
              >
                {l.label}
              </Link>
            ))}
            <div className="mt-6 grid gap-2.5">
              <Link
                to="/login"
                onClick={() => setOpen(false)}
                className="rounded-md bg-[#243B5A] px-5 py-3 text-center text-[13px] font-medium text-white"
              >
                Log in
              </Link>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}

export function ProtectedRoute({ children, roles, fallback = '/login' }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-[13px] text-[#52647A]">
        Loading EntryMate…
      </div>
    );
  }
  if (!user) return <NavigateTo to={fallback} />;
  if (roles && !roles.includes(user.role)) {
    const dest =
      user.role === 'super_admin'
        ? '/super'
        : ['security_guard', 'security_supervisor'].includes(user.role)
        ? '/guard'
        : '/app';
    return <NavigateTo to={dest} />;
  }
  return children;
}

function NavigateTo({ to }) {
  React.useEffect(() => {
    window.location.href = to;
  }, [to]);
  return (
    <div className="flex min-h-screen items-center justify-center text-[13px] text-[#52647A]">
      Redirecting…
    </div>
  );
}

export { ROLE_LABELS };
