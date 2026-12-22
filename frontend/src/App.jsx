import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { COMPANY_STAFF_ROLES } from './utils/format';
import { AppLayout, ProtectedRoute } from './components/Layout';
import { LoginPage, RegisterCompanyPage, ForgotPasswordPage, ResetPasswordPage, VisitorRegistrationPage } from './pages/PublicPages';
import HomePage from './pages/public/HomePage';
import FeaturesPage from './pages/public/FeaturesPage';
import HowItWorksPage from './pages/public/HowItWorksPage';
import PricingPage from './pages/public/PricingPage';
import AboutPage from './pages/public/AboutPage';
import { CompanyDashboard, VisitorsPage, CreateInvitationPage, RegistrationLinksPage, ApprovalsPage } from './pages/CompanyPages';
import { GatesPage, PeoplePage, ReportsPage, SubscriptionPage, CompanySettingsPage, CompanyAuditLogsPage } from './pages/CompanyAdminPages';
import { GuardDashboard, GuardVerifyPage, GuardExpectedPage, GuardInsidePage, GuardHistoryPage, GuardWalkInPage, GuardProfilePage } from './pages/GuardPages';
import { SuperDashboard, SuperCompaniesPage, SuperPlansPage, SuperSubscriptionsPage, SuperLocationsPage, SuperTransactionsPage, SuperAuditPage, SuperSettingsPage } from './pages/SuperAdminPages';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">Loading EntryMate…</div>;
  if (!user) return <HomePage />;
  if (user.role === 'super_admin') return <Navigate to="/super" replace />;
  if (['security_guard', 'security_supervisor'].includes(user.role)) return <Navigate to="/guard" replace />;
  return <Navigate to="/app" replace />;
}

const companyRoles = COMPANY_STAFF_ROLES;
const guardRoles = ['security_guard', 'security_supervisor'];
const adminRoles = ['company_admin'];

// Every page visit starts at the top of the page (unless a #hash anchor is used)
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  React.useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1));
      if (el) { el.scrollIntoView(); return; }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          {/* Multi-page public website — each page has its own URL */}
          <Route path="/features" element={<FeaturesPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterCompanyPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/activate-account" element={<ResetPasswordPage />} />
          <Route path="/register-visitor/:token" element={<VisitorRegistrationPage />} />
          <Route path="/register-visitor" element={<VisitorRegistrationPage />} />

          {/* Company workspace */}
          <Route element={<ProtectedRoute roles={companyRoles}><AppLayout variant="company" /></ProtectedRoute>}>
            <Route path="/app" element={<CompanyDashboard />} />
            <Route path="/app/visitors" element={<VisitorsPage />} />
            <Route path="/app/invitations/new" element={<CreateInvitationPage />} />
            <Route path="/app/registration-links" element={<RegistrationLinksPage />} />
            <Route path="/app/approvals" element={<ApprovalsPage />} />
            <Route path="/app/locations" element={<Navigate to="/app/settings" replace />} />
            <Route path="/app/gates" element={<ProtectedRoute roles={adminRoles}><GatesPage /></ProtectedRoute>} />
            <Route path="/app/employees" element={<ProtectedRoute roles={adminRoles}><PeoplePage security={false} /></ProtectedRoute>} />
            <Route path="/app/security" element={<ProtectedRoute roles={adminRoles}><PeoplePage security /></ProtectedRoute>} />
            <Route path="/app/reports" element={<ProtectedRoute roles={companyRoles}><ReportsPage /></ProtectedRoute>} />
            <Route path="/app/audit" element={<ProtectedRoute roles={adminRoles}><CompanyAuditLogsPage /></ProtectedRoute>} />
            <Route path="/app/subscription" element={<ProtectedRoute roles={adminRoles}><SubscriptionPage /></ProtectedRoute>} />
            <Route path="/app/settings" element={<ProtectedRoute roles={adminRoles}><CompanySettingsPage /></ProtectedRoute>} />
          </Route>

          {/* Guard workspace (mobile-first) */}
          <Route element={<ProtectedRoute roles={guardRoles}><AppLayout variant="guard" /></ProtectedRoute>}>
            <Route path="/guard" element={<GuardDashboard />} />
            <Route path="/guard/verify" element={<GuardVerifyPage />} />
            <Route path="/guard/expected" element={<GuardExpectedPage />} />
            <Route path="/guard/inside" element={<GuardInsidePage />} />
            <Route path="/guard/history" element={<GuardHistoryPage />} />
            <Route path="/guard/walk-in" element={<GuardWalkInPage />} />
            <Route path="/guard/profile" element={<GuardProfilePage />} />
          </Route>

          {/* Super Admin */}
          <Route element={<ProtectedRoute roles={['super_admin']}><AppLayout variant="super" /></ProtectedRoute>}>
            <Route path="/super" element={<SuperDashboard />} />
            <Route path="/super/companies" element={<SuperCompaniesPage />} />
            <Route path="/super/plans" element={<SuperPlansPage />} />
            <Route path="/super/subscriptions" element={<SuperSubscriptionsPage />} />
            <Route path="/super/locations" element={<SuperLocationsPage />} />
            <Route path="/super/transactions" element={<SuperTransactionsPage />} />
            <Route path="/super/audit" element={<SuperAuditPage />} />
            <Route path="/super/settings" element={<SuperSettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </BrowserRouter>
      </SocketProvider>
    </AuthProvider>
  );
}
