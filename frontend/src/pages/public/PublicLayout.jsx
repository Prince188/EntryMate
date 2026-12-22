import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { PublicHeader, Logo } from '../../components/Layout';

export const FEATURES = [
  ['01', 'Pre-register visitors', 'HR, managers and employees invite visitors or share a secure self-registration link. No phone calls to the gate, no paper register to maintain.'],
  ['02', 'OTP + QR gate pass', 'Approved visitors receive a one-time OTP and a non-guessable QR pass by email. One pass, one entry — duplicate entry is prevented on the server.'],
  ['03', 'Verified at the assigned gate only', 'Guards verify in seconds on a mobile-first screen. Wrong-gate, expired, cancelled and already-used passes are rejected.'],
  ['04', 'Hosts notified at every step', 'Approval requests, arrivals, check-ins and check-outs reach the host by email and in the dashboard, immediately.'],
  ['05', 'Every location, every gate', 'Head office, branch, factory, warehouse — each premises and gate is managed centrally and counted against your subscription plan.'],
  ['06', 'Isolated data, full audit trail', 'Each company has its own workspace. Limits are enforced on the backend, and every important action is recorded.'],
];

export const STEPS = [
  ['1', 'Invite or share a link', 'An employee creates an invitation, or generates a registration link to share with the visitor.'],
  ['2', 'Visitor registers', 'The visitor fills a short mobile form — name, phone, purpose, date. No account needed.'],
  ['3', 'Host approves', 'HR, a manager, or the host approves in one click. A digital gate pass with OTP + QR is issued.'],
  ['4', 'Guard verifies & checks in', 'At the gate, the guard scans the QR or enters the OTP, confirms identity, and entry is recorded.'],
];

const QR_ROWS = [
  '11101011101',
  '10101000101',
  '11101110111',
  '00001010000',
  '11010101110',
  '01000100001',
  '11101011111',
  '10001000000',
  '11101110101',
  '00000010100',
  '10111011111',
];

export function QrBlock({ size = 'md' }) {
  const box = size === 'sm' ? 'h-16 w-16' : 'h-20 w-20';
  return (
    <div className={`grid grid-cols-11 gap-[1px] bg-white p-[3px] border border-[#E5E5E7] ${box}`} aria-hidden="true">
      {QR_ROWS.flatMap((row, y) =>
        row.split('').map((cell, x) => (
          <span key={`${x}-${y}`} className={cell === '1' ? 'bg-[#111111]' : 'bg-white'} />
        ))
      )}
    </div>
  );
}

export function VisitorPass({ className = '' }) {
  return (
    <div className={`w-full max-w-[360px] rounded-lg border border-[#E5E5E7] bg-white text-[#111111] overflow-hidden ${className}`}>
      <div className="flex items-center justify-between bg-[#111111] px-5 py-3 text-white">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em]">Visitor pass</span>
        <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
      </div>

      <div className="px-5 pb-5 pt-5">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#6E6E73]">Visitor</p>
        <p className="mt-1 text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#111111]">Neha Sharma</p>
        <p className="mt-0.5 text-[13px] text-[#6E6E73]">ClientCorp Solutions</p>

        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3.5 border-t border-[#E5E5E7] pt-4">
          {[
            ['Host', 'Rohan Patel'],
            ['Gate', 'Visitor Gate'],
            ['Date', '20 Dec 2026'],
            ['Arrival', '10:30 AM'],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#6E6E73]">{k}</dt>
              <dd className="mt-0.5 text-[13px] font-medium text-[#111111]">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-5 flex items-end justify-between border-t border-dashed border-[#D1D1D6] pt-4">
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#6E6E73]">One-time code</p>
            <p className="mt-1 font-mono text-[24px] font-semibold leading-none tracking-[0.2em] text-[#111111]">482916</p>
          </div>
          <QrBlock />
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-[#E5E5E7] bg-[#F5F5F7] px-5 py-2.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#6E6E73]">
        <span>Single use</span>
        <span>Valid today only</span>
      </div>
    </div>
  );
}

const FOOTER_GROUPS = [
  { title: 'Product', links: [['Features', '/features'], ['How it works', '/how-it-works'], ['Pricing', '/pricing']] },
  { title: 'Company', links: [['About', '/about'], ['Home', '/']] },
  { title: 'Account', links: [['Log in', '/login'], ['Pricing', '/pricing']] },
];

export function MarketingLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-white text-[#111111]">
      <PublicHeader />
      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#E5E5E7] bg-[#F5F5F7] text-[#6E6E73]">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <p className="border-b border-[#E5E5E7] py-6 text-[11px] leading-relaxed text-[#6E6E73]">
            EntryMate is a visitor management and digital gate pass platform for companies in India. Availability of features may vary by subscription plan. OTP and QR passes are single-use and valid only at the assigned gate on the approved date. Prices shown exclude any applicable taxes and may change when plans are updated by the platform administrator.
          </p>

          <div className="grid grid-cols-2 gap-8 py-10 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <Logo />
              <p className="mt-3 max-w-xs text-[12px] leading-relaxed text-[#6E6E73]">
                The visitor register, approval inbox and gate pass — in one place.
              </p>
            </div>
            {FOOTER_GROUPS.map((group) => (
              <nav key={group.title}>
                <p className="text-[12px] font-semibold text-[#111111]">{group.title}</p>
                <ul className="mt-3 space-y-2 text-[12px]">
                  {group.links.map(([label, to]) => (
                    <li key={to}>
                      <Link to={to} className="text-[#6E6E73] transition-colors hover:text-[#111111] hover:underline">
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>

          <div className="flex flex-col gap-3 border-t border-[#E5E5E7] py-6 text-[11px] text-[#6E6E73] sm:flex-row sm:items-center sm:justify-between">
            <p>Copyright © 2026 EntryMate. All rights reserved.</p>
            <p className="flex gap-5">
              <span>Privacy</span>
              <span>Terms</span>
              <span>India</span>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PageHero({ eyebrow, title, subtitle }) {
  return (
    <section className="border-b border-[#E5E5E7] bg-white text-[#111111]">
      <div className="mx-auto max-w-6xl px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
        {eyebrow && (
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#6E6E73]">
            {eyebrow}
          </p>
        )}
        <div className="mt-3 grid items-end gap-8 lg:grid-cols-12">
          <h1 className="text-[32px] sm:text-[42px] font-semibold leading-[1.08] tracking-[-0.03em] text-[#111111] lg:col-span-8">
            {title}
          </h1>
          {subtitle && (
            <p className="max-w-md text-[15px] leading-relaxed text-[#6E6E73] lg:col-span-4 lg:pb-0.5">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

export function CTASection({
  title = 'Ready to modernize your gate?',
  text = 'Register your company, add your first location and gate, and invite your first visitor — all in minutes.',
}) {
  return (
    <section className="bg-[#111111] text-white border-t border-[#111111]">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-20">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-[28px] sm:text-[34px] font-semibold leading-[1.1] tracking-[-0.025em] text-white">
              {title}
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1AA]">{text}</p>
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-[13px] font-medium text-[#111111] transition-colors hover:bg-[#F5F5F7]"
            >
              Log in to Workspace <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/pricing"
              className="rounded-md border border-white/25 px-5 py-2.5 text-[13px] font-medium text-white transition-colors hover:border-white/50"
            >
              View pricing
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
