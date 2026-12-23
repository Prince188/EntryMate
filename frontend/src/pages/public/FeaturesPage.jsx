import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
} from 'lucide-react';
import { HomeHeader, HomeFooter } from './HomeChrome';
import { ProductIllustration } from './WorkplaceIllustrations';
import { ScribbleUnderline, HandCircle, HandTick, HandNote, StickyNote } from '../../components/PencilNotes';
import './homepage.css';
import { useAuth } from '../../context/AuthContext';

const FEATURES = [
  [
    'Invitations and registration links',
    'HR, managers and authorised employees invite visitors directly, or share a secure link for visitors to register themselves. Both end up in the same approval queue.',
  ],
  [
    'Approval before entry',
    'The host approves or rejects in one click, with an optional reason. A rejected visitor never receives a valid pass.',
  ],
  [
    'One-time OTP and QR passes',
    'Each approved visit gets a single-use OTP and QR code — valid only on its date, at its assigned gate, and only once.',
  ],
  [
    'Verification at the assigned gate',
    'Guards verify on a phone-first screen: scan the QR or type the OTP, see the visitor and host, confirm entry. Wrong gate, expired and reused passes are refused.',
  ],
  [
    'Locations and gates under your plan',
    'Every active premises and gate counts against your subscription. That limit is enforced by the server, so it cannot be bypassed from the browser.',
  ],
  [
    'A record you can export',
    'Who came, who they met, which gate, which guard, when they left — filterable by location, department, host and guard, exportable to Excel and CSV.',
  ],
];

const COMPANY_POINTS = [
  'Invitation permissions per employee, controlled by the Company Admin',
  'Shareable registration links with expiry dates and submission limits',
  'Walk-in requests routed to the host for approval at the gate',
  'Visitor blacklist for repeat no-shows or barred visitors',
  'Audit log of logins, approvals, gate actions and settings changes',
];

const SECURITY_POINTS = [
  'A phone-first guard app — OTP entry or live camera QR scan',
  'Guards operate only at their assigned gates',
  'Expected-today and currently-inside lists, updated live',
  'Walk-in registration with one-tap host approval requests',
  'Every verification recorded against the guard’s identity',
];

export default function FeaturesPage() {
  const { user } = useAuth();

  const dashboardDest = user
    ? user.role === 'super_admin'
      ? '/super'
      : ['security_guard', 'security_supervisor'].includes(user.role)
      ? '/guard'
      : '/app'
    : null;

  return (
    <div className="home-design feature-design min-h-screen flex flex-col">
      <HomeHeader />

      <main className="flex-1">
        {/* Page Hero */}
        <section className="illustrated-page-hero">
          <div className="home-width">
            <div><p className="intro-label"><span></span> Product</p>
              <h1>Built for the gate, the desk, and <ScribbleUnderline>the dashboard</ScribbleUnderline>.</h1>
              <p className="hero-description">One system for HR, employees, security guards and visitors — across every location and gate your company operates.</p>
            </div>
            <div className="page-hero-art"><ProductIllustration /></div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section className="border-b border-[#DCE5EE] bg-[#FFFFFF]">
          <div className="mx-auto home-width py-16 sm:py-24">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#52647A]">
              Core capabilities
            </p>
            <h2 className="mt-3 text-[28px] sm:text-[34px] font-semibold leading-[1.1] tracking-[-0.025em] text-[#243B5A]">
              Six things, <span className="text-[#52647A]"><HandCircle>done properly.</HandCircle></span>
            </h2>

            <div className="mt-10 grid gap-x-14 sm:grid-cols-2">
              {FEATURES.map(([title, text], i) => (
                <div key={title} className="flex gap-5 border-t border-[#DCE5EE] py-6">
                  <span className="pt-0.5 font-mono text-[11px] text-[#52647A]">0{i + 1}</span>
                  <div>
                    <h3 className="text-[15px] font-semibold text-[#243B5A]">{title}</h3>
                    <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-[#52647A]">
                      {text}
                    </p>
                    {i === 3 && <StickyNote text="wrong gate? expired? reused? all refused." className="mt-5" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Role Breakdown */}
        <section className="border-b border-[#DCE5EE] bg-[#F3F6F9]">
          <div className="mx-auto grid home-width gap-12 py-16 sm:py-24 md:grid-cols-2 md:gap-16">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#52647A]">
                For companies
              </p>
              <h2 className="mt-3 text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#243B5A]">
                Companies and hosts
              </h2>
              <div className="mt-6 border-t border-[#DCE5EE]">
                {COMPANY_POINTS.map((x) => (
                  <p
                    key={x}
                    className="flex items-start gap-2.5 border-b border-[#DCE5EE] py-3.5 text-[13px] leading-relaxed text-[#52647A]"
                  >
                    <HandTick className="mt-0.5 h-[15px] w-[18px]" />
                    <span>{x}</span>
                  </p>
                ))}
              </div>
              <HandNote text="one workspace per company" className="mt-5 -rotate-1" />
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#52647A]">
                For security
              </p>
              <h2 className="mt-3 text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] text-[#243B5A]">
                Security teams
              </h2>
              <div className="mt-6 border-t border-[#DCE5EE]">
                {SECURITY_POINTS.map((x) => (
                  <p
                    key={x}
                    className="flex items-start gap-2.5 border-b border-[#DCE5EE] py-3.5 text-[13px] leading-relaxed text-[#52647A]"
                  >
                    <HandTick className="mt-0.5 h-[15px] w-[18px]" />
                    <span>{x}</span>
                  </p>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Next link */}
        <section className="bg-[#FFFFFF] border-b border-[#DCE5EE]">
          <div className="mx-auto home-width py-10">
            <div className="flex flex-wrap items-center gap-5">
              <Link
                to="/how-it-works"
                className="inline-flex items-center gap-1.5 border-b border-[#DCE5EE] pb-1 text-[13px] font-medium text-[#243B5A] hover:border-[#243B5A] transition-colors"
              >
                See how a visit moves through it <ArrowUpRight className="h-4 w-4" />
              </Link>
              <HandNote text="follow one visitor, step by step" className="-rotate-1" />
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="home-cta">
            <div className="home-width">
              <div className="max-w-xl">
                <h2>
                  See it on <HandCircle strokeClassName="text-white/85">your own gates</HandCircle>.
                </h2>
                <p>
                  Create your workspace, add a location and gate, and run your first verification in minutes.
                </p>
              </div>
              <div className="shrink-0">
                <Link
                  to={dashboardDest || '/login'}
                  className="home-cta-button"
                >
                  {dashboardDest ? 'Open Dashboard' : 'Log in to EntryMate'}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
        </section>
      </main>

      <HomeFooter />
    </div>
  );
}
