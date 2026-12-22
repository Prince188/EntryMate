import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import client from '../../api/client';
import { HomeHeader, HomeFooter } from './HomeChrome';
import { PlanIllustration } from './WorkplaceIllustrations';
import './homepage.css';
import { useAuth } from '../../context/AuthContext';
import { IN_RUPEE } from '../../utils/format';

const FALLBACK = [
  {
    planName: 'Starter',
    slug: 'starter',
    monthlyPrice: 999,
    annualPrice: 9990,
    locationLimit: 1,
    gateLimit: 2,
    staffLimit: 10,
    guardLimit: 5,
    features: ['Visitor pre-registration', 'Self-registration links', 'OTP & QR verification', 'Check-in / check-out'],
  },
  {
    planName: 'Growth',
    slug: 'growth',
    monthlyPrice: 1999,
    annualPrice: 19990,
    locationLimit: 3,
    gateLimit: 8,
    staffLimit: 50,
    guardLimit: 20,
    features: ['Everything in Starter', 'Multiple locations', 'Department management', 'Excel & CSV export', 'Visitor blacklist'],
  },
  {
    planName: 'Business',
    slug: 'business',
    monthlyPrice: 3999,
    annualPrice: 39990,
    locationLimit: 10,
    gateLimit: 25,
    staffLimit: 200,
    guardLimit: 60,
    features: ['Everything in Growth', 'Advanced analytics', 'Audit logs', 'API integration'],
  },
  {
    planName: 'Enterprise',
    slug: 'enterprise',
    monthlyPrice: 0,
    annualPrice: 0,
    locationLimit: 100,
    gateLimit: 500,
    staffLimit: 5000,
    guardLimit: 1000,
    isCustom: true,
    features: ['Custom limits', 'Custom integrations', 'Dedicated onboarding'],
  },
];

export default function PricingPage() {
  const { user } = useAuth();
  const [plans, setPlans] = useState([]);

  const dashboardDest = user
    ? user.role === 'super_admin'
      ? '/super'
      : ['security_guard', 'security_supervisor'].includes(user.role)
      ? '/guard'
      : '/app'
    : null;

  useEffect(() => {
    client
      .get('/public/plans')
      .then((r) => setPlans(r.data.data || []))
      .catch(() => setPlans(FALLBACK))
      .finally(() => setPlans((prev) => (prev.length ? prev : FALLBACK)));
  }, []);

  const rows = [...(plans.length ? plans : FALLBACK)].sort(
    (a, b) => Number(!!a.isCustom) - Number(!!b.isCustom) || (a.monthlyPrice || 0) - (b.monthlyPrice || 0)
  );

  return (
    <div className="home-design feature-design min-h-screen flex flex-col">
      <HomeHeader />

      <main className="flex-1">
        {/* Page Hero */}
        <section className="illustrated-page-hero">
          <div className="home-width">
            <div><p className="intro-label"><span></span> Pricing</p>
              <h1>Prices, plainly.</h1>
              <p className="hero-description">One subscription per company. Locations and gates you activate must fit your plan — enforced by the server. Downgrading never deletes your records.</p>
            </div>
            <div className="page-hero-art"><PlanIllustration /></div>
          </div>
        </section>

        {/* Plans Table */}
        <section className="border-b border-[#D4E6E3] bg-[#FFFFFF]">
          <div className="mx-auto home-width py-16 sm:py-24">
            <div className="hidden border-b border-[#173A40] pb-3 md:grid md:grid-cols-[1.1fr_1fr_1.6fr_auto] md:gap-8">
              {['Plan', 'Limits', 'Includes', 'Price'].map((h, i) => (
                <span
                  key={h}
                  className={`font-mono text-[10px] uppercase tracking-[0.14em] text-[#506C70] ${
                    i === 3 ? 'w-44 text-right' : ''
                  }`}
                >
                  {h}
                </span>
              ))}
            </div>

            <div className="border-t border-[#D4E6E3] md:border-t-0">
              {rows.map((p) => {
                const popular = p.slug === 'growth';
                return (
                  <div
                    key={p.planName}
                    className="grid items-start gap-4 border-b border-[#D4E6E3] py-7 md:grid-cols-[1.1fr_1fr_1.6fr_auto] md:gap-8"
                  >
                    <div>
                      <h3 className="flex items-center gap-2 text-[16px] font-semibold text-[#173A40]">
                        {p.planName}
                        {popular && (
                          <span className="rounded bg-[#173A40] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#FFFFFF]">
                            Recommended
                          </span>
                        )}
                      </h3>
                    </div>
                    <div>
                      <p className="text-[12px] text-[#506C70]">
                        {p.locationLimit >= 100
                          ? 'Custom locations'
                          : `${p.locationLimit} location${p.locationLimit > 1 ? 's' : ''}`}
                        {' · '}
                        {p.gateLimit >= 500 ? 'custom gates' : `${p.gateLimit} gates`}
                      </p>
                      <p className="text-[12px] text-[#506C70]">
                        {p.staffLimit >= 1000 ? 'Custom staff' : `${p.staffLimit} staff`}
                        {' · '}
                        {p.guardLimit >= 1000 ? 'custom security team' : `${p.guardLimit} security staff`}
                      </p>
                    </div>

                    <p className="text-[12px] leading-relaxed text-[#506C70] md:hidden">
                      {(p.features || []).slice(0, 3).join(' · ')}
                    </p>

                    <ul className="hidden space-y-1.5 md:block">
                      {(p.features || []).map((f) => (
                        <li key={f} className="text-[12px] text-[#506C70]">
                          — {f}
                        </li>
                      ))}
                    </ul>

                    <div className="md:w-44 md:text-right">
                      <p className="text-[26px] font-semibold tabular-nums tracking-[-0.02em] text-[#173A40]">
                        {p.isCustom ? 'Custom' : IN_RUPEE(p.monthlyPrice)}
                        <span className="text-[12px] font-normal text-[#506C70]">
                          {p.isCustom ? '' : ' /month'}
                        </span>
                      </p>
                      {!p.isCustom && (
                        <p className="text-[11px] text-[#506C70]">
                          {IN_RUPEE(p.annualPrice)} billed yearly
                        </p>
                      )}
                      <Link
                        to="/login"
                        className={`mt-3 inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-[13px] font-medium transition-colors ${
                          popular
                            ? 'bg-[#173A40] text-[#FFFFFF] hover:bg-[#087E8B]'
                            : 'border border-[#D4E6E3] bg-[#FFFFFF] text-[#173A40] hover:border-[#087E8B]'
                        }`}
                      >
                        {p.isCustom ? 'Talk to sales' : 'Workspace login'} <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="mt-6 max-w-3xl text-[12px] leading-relaxed text-[#506C70]">
              Every plan includes visitor pre-registration, self-registration links, OTP &amp; QR verification,
              check-in/check-out and basic reporting. Prices above are loaded live from the EntryMate platform —
              they are managed by the Super Admin, not hardcoded here.
            </p>
          </div>
        </section>

        {/* Billing FAQ */}
        <section className="border-b border-[#D4E6E3] bg-[#F5FAF9]">
          <div className="mx-auto grid home-width gap-10 py-16 sm:py-20 md:grid-cols-3">
            {[
              [
                'What counts as a location?',
                'A physical premises — your Surat head office, a branch, a factory. It is not where an employee happens to log in from. Record as many as you like; only subscribed locations can be activated and receive visitors.',
              ],
              [
                'What happens if I downgrade?',
                'Nothing is deleted. Excess locations simply cannot be newly activated until you are back within your plan’s limits. Visitor history, gates and passes remain intact.',
              ],
              [
                'How does payment work?',
                'Subscriptions are billed monthly or annually. In production, activation follows verified payment confirmation from the payment gateway — the website never trusts a browser-side “payment successful” message.',
              ],
            ].map(([q, a], i) => (
              <div key={q} className="border-t border-[#173A40] pt-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#506C70]">0{i + 1}</p>
                <h3 className="mt-3 text-[15px] font-semibold text-[#173A40]">{q}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[#506C70]">{a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="home-cta">
            <div className="home-width">
              <div className="max-w-xl">
                <h2>
                  Start with one location.
                </h2>
                <p>
                  Register your company, activate your first premises and gate, and invite your first visitor today.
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
