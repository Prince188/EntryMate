import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { COMPANY_STAFF_ROLES } from './utils/format';
import { AppLayout, ProtectedRoute } from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import { PageSkeleton } from './components/ui';

// Route-level code splitting for fast initial page loads
const HomePage = lazy(() => import('./pages/public/HomePage'));
const FeaturesPage = lazy(() => import('./pages/public/FeaturesPage'));
const HowItWorksPage = lazy(() => import('./pages/public/HowItWorksPage'));
const PricingPage = lazy(() => import('./pages/public/PricingPage'));
const AboutPage = lazy(() => import('./pages/public/AboutPage'));

const LoginPage = lazy(() => import('./pages/PublicPages').then((m) => ({ default: m.LoginPage })));
const RegisterCompanyPage = lazy(() => import('./pages/PublicPages').then((m) => ({ default: m.RegisterCompanyPage })));
const ForgotPasswordPage = lazy(() => import('./pages/PublicPages').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/PublicPages').then((m) => ({ default: m.ResetPasswordPage })));
const VisitorRegistrationPage = lazy(() => import('./pages/PublicPages').then((m) => ({ default: m.VisitorRegistrationPage })));

const CompanyDashboard = lazy(() => import('./pages/CompanyPages').then((m) => ({ default: m.CompanyDashboard })));
const VisitorsPage = lazy(() => import('./pages/CompanyPages').then((m) => ({ default: m.VisitorsPage })));
const CreateInvitationPage = lazy(() => import('./pages/CompanyPages').then((m) => ({ default: m.CreateInvitationPage })));
const RegistrationLinksPage = lazy(() => import('./pages/CompanyPages').then((m) => ({ default: m.RegistrationLinksPage })));
const ApprovalsPage = lazy(() => import('./pages/CompanyPages').then((m) => ({ default: m.ApprovalsPage })));

const GatesPage = lazy(() => import('./pages/CompanyAdminPages').then((m) => ({ default: m.GatesPage })));
const PeoplePage = lazy(() => import('./pages/CompanyAdminPages').then((m) => ({ default: m.PeoplePage })));
const ReportsPage = lazy(() => import('./pages/CompanyAdminPages').then((m) => ({ default: m.ReportsPage })));
const SubscriptionPage = lazy(() => import('./pages/CompanyAdminPages').then((m) => ({ default: m.SubscriptionPage })));
const CompanySettingsPage = lazy(() => import('./pages/CompanyAdminPages').then((m) => ({ default: m.CompanySettingsPage })));
const CompanyAuditLogsPage = lazy(() => import('./pages/CompanyAdminPages').then((m) => ({ default: m.CompanyAuditLogsPage })));

const GuardDashboard = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardDashboard })));
const GuardVerifyPage = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardVerifyPage })));
const GuardExpectedPage = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardExpectedPage })));
const GuardInsidePage = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardInsidePage })));
const GuardHistoryPage = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardHistoryPage })));
const GuardWalkInPage = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardWalkInPage })));
const GuardProfilePage = lazy(() => import('./pages/GuardPages').then((m) => ({ default: m.GuardProfilePage })));

const SuperDashboard = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperDashboard })));
const SuperCompaniesPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperCompaniesPage })));
const SuperPlansPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperPlansPage })));
const SuperSubscriptionsPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperSubscriptionsPage })));
const SuperLocationsPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperLocationsPage })));
const SuperTransactionsPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperTransactionsPage })));
const SuperAuditPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperAuditPage })));
const SuperSettingsPage = lazy(() => import('./pages/SuperAdminPages').then((m) => ({ default: m.SuperSettingsPage })));

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <PageSkeleton />;
  if (!user) return <HomePage />;
  if (user.role === 'super_admin') return <Navigate to="/super" replace />;
  if (['security_guard', 'security_supervisor'].includes(user.role)) return <Navigate to="/guard" replace />;
  return <Navigate to="/app" replace />;
}

const companyRoles = COMPANY_STAFF_ROLES;
const guardRoles = ['security_guard', 'security_supervisor'];
const adminRoles = ['company_admin'];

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
    <ErrorBoundary name="root">
      <AuthProvider>
        <SocketProvider>
          <BrowserRouter>
            <ScrollToTop />
            <Suspense fallback={<PageSkeleton />}>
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
                <Route element={<ProtectedRoute roles={companyRoles}><ErrorBoundary name="company-shell"><AppLayout variant="company" /></ErrorBoundary></ProtectedRoute>}>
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

                {/* Guard workspace (mobile-first PWA) */}
                <Route element={<ProtectedRoute roles={guardRoles}><ErrorBoundary name="guard-shell"><AppLayout variant="guard" /></ErrorBoundary></ProtectedRoute>}>
                  <Route path="/guard" element={<GuardDashboard />} />
                  <Route path="/guard/verify" element={<GuardVerifyPage />} />
                  <Route path="/guard/expected" element={<GuardExpectedPage />} />
                  <Route path="/guard/inside" element={<GuardInsidePage />} />
                  <Route path="/guard/history" element={<GuardHistoryPage />} />
                  <Route path="/guard/walk-in" element={<GuardWalkInPage />} />
                  <Route path="/guard/profile" element={<GuardProfilePage />} />
                </Route>

                {/* Super Admin */}
                <Route element={<ProtectedRoute roles={['super_admin']}><ErrorBoundary name="super-shell"><AppLayout variant="super" /></ErrorBoundary></ProtectedRoute>}>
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
            </Suspense>
          </BrowserRouter>
        </SocketProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
