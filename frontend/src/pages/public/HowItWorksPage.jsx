import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { HomeHeader, HomeFooter } from './HomeChrome';
import { JourneyIllustration } from './WorkplaceIllustrations';
import { ScribbleUnderline, HandCircle, HandTick, HandNote, StickyNote } from '../../components/PencilNotes';
import './homepage.css';
import { useAuth } from '../../context/AuthContext';

const STEPS = [
  [
    'Send an invitation, or share a link',
    'An employee creates the invitation in the dashboard — visitor, host, location, gate, date and purpose. Or they generate a registration link and share it; the visitor fills the same details in themselves.',
  ],
  [
    'The visitor registers',
    'A short mobile form: name, phone, organisation, purpose and expected arrival. No account, no app download. The request lands in the host’s approval queue.',
  ],
  [
    'The host approves',
    'HR, a manager, or the meeting host approves or rejects in one click. On approval, a digital gate pass — one-time OTP plus QR code — is emailed to the visitor.',
  ],
  [
    'The guard verifies at the gate',
    'The guard scans the QR or types the OTP, sees the visitor’s details and who they are meeting, and confirms entry. The pass is consumed on the server, so it cannot be reused, and the host is notified.',
  ],
  [
    'Check-out closes the visit',
    'When the visitor leaves, the guard checks them out from the “Currently inside” list. Entry and exit times, gates and guards form the permanent record.',
  ],
];

const AUDIENCES = [
  [
    'Hosts and HR',
    'Create invitations with visitor, location, gate and time — or approve them immediately as HR/Admin. Approval requests, arrivals and check-outs arrive by email and in the dashboard.',
  ],
  [
    'Visitors',
    'Open the link your host shared, fill a short form, and wait for approval. Your OTP and QR pass arrive by email; show either one at the gate you were approved for.',
  ],
  [
    'Security guards',
    'Select your gate, scan the QR or type the OTP, confirm the visitor, and they’re checked in. No invitation? Register the walk-in and request host approval from the same screen.',
  ],
];

export default function HowItWorksPage() {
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
            <div><p className="intro-label"><span></span> Solutions</p>
              <h1>From invitation to entry in <ScribbleUnderline>five steps</ScribbleUnderline>.</h1>
              <p className="hero-description">No phone calls to the gate, no paper register, no visitor waiting around while security hunts for the host.</p>
            </div>
            <div className="page-hero-art"><JourneyIllustration /></div>
          </div>
        </section>

        {/* End-to-End Flow */}
        <section className="border-b border-[#DCE5EE] bg-[#FFFFFF]">
          <div className="mx-auto grid home-width gap-12 py-16 sm:py-24 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-4">
              <div className="lg:sticky lg:top-24">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#52647A]">
                  End-to-end flow
                </p>
                <h2 className="mt-3 text-[28px] sm:text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-[#243B5A]">
                  Most visits take <span className="text-[#52647A]"><HandCircle>under a minute</HandCircle> at the gate.</span>
                </h2>
                <Link
                  to="/login"
                  className="mt-6 inline-flex items-center gap-1.5 border-b border-[#DCE5EE] pb-1 text-[13px] font-medium text-[#243B5A] hover:border-[#243B5A] transition-colors"
                >
                  Log in to your workspace <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <HandNote text="no app download needed for visitors" className="mt-5 -rotate-1" />
              </div>
            </div>

            <div className="self-start border-t border-[#DCE5EE] lg:col-span-8">
              {STEPS.map(([title, text], i) => (
                <div
                  key={title}
                  className="grid gap-1 border-b border-[#DCE5EE] py-6 sm:grid-cols-[56px_1fr] sm:gap-6"
                >
                  <span className="font-mono text-[11px] text-[#52647A]">0{i + 1}</span>
                  <div>
                    <h3 className="text-[16px] font-semibold text-[#243B5A]">{title}</h3>
                    <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-[#52647A]">
                      {text}
                    </p>
                    {i === 1 && <StickyNote text="no account, no app download" className="mt-4" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Roles */}
        <section className="border-b border-[#DCE5EE] bg-[#F3F6F9]">
          <div className="mx-auto home-width py-16 sm:py-24">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#52647A]">
              Roles
            </p>
            <h2 className="mt-3 text-[28px] sm:text-[32px] font-semibold leading-[1.1] tracking-[-0.025em] text-[#243B5A]">
              Who does what
            </h2>

            <div className="mt-10 grid border-t border-[#DCE5EE] md:grid-cols-3">
              {AUDIENCES.map(([title, text], i) => (
                <div
                  key={title}
                  className="border-b border-[#DCE5EE] py-6 md:border-b-0 md:border-r md:pr-8 md:last:border-r-0 md:[&:not(:first-child)]:pl-8"
                >
                  <p className="font-mono text-[11px] text-[#52647A]">0{i + 1}</p>
                  <h3 className="mt-4 flex items-center gap-2 text-[15px] font-semibold text-[#243B5A]"><HandTick className="h-[16px] w-[19px]" />{title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-[#52647A]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="home-cta">
            <div className="home-width">
              <div className="max-w-xl">
                <h2>
                  Ready to <HandCircle strokeClassName="text-white/85">modernize your gate</HandCircle>?
                </h2>
                <p>
                  Register your company, add your first location and gate, and invite your first visitor — all in minutes.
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
