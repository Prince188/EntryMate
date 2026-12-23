import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import client from '../../api/client';
import { HomeHeader, HomeFooter } from './HomeChrome';
import { PlanIllustration } from './WorkplaceIllustrations';
import { ScribbleUnderline, HandCircle, Stamp, HandNote, StickyNote } from '../../components/PencilNotes';
import './homepage.css';
import './pricing-plans.css';
import { useAuth } from '../../context/AuthContext';
import AnimatedPrice from './AnimatedPrice';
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
  const [billing, setBilling] = useState('monthly');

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
              <h1>Prices, <ScribbleUnderline>plainly</ScribbleUnderline>.</h1>
              <p className="hero-description">One subscription per company. Locations and gates you activate must fit your plan — enforced by the server. Downgrading never deletes your records.</p>
              <div className="mt-5"><Stamp text="Plain pricing" /></div>
            </div>
            <div className="page-hero-art"><PlanIllustration /></div>
          </div>
        </section>

        <section className="pricing-plans" aria-labelledby="plans-heading">
          <div className="home-width">
            <div className="plans-heading">
              <div>
                <p className="plans-eyebrow">Subscription plans</p>
                <h2 id="plans-heading">Choose <HandCircle>your plan</HandCircle></h2>
                <p>Find the right fit for your locations, gates and team.</p>
                <HandNote text="monthly or yearly — flip the toggle" className="mt-3 -rotate-1" />
              </div>
              <div className="billing-switch" role="group" aria-label="Billing period">
                {['monthly', 'annual'].map((period) => (
                  <button key={period} type="button" aria-pressed={billing === period}
                    onClick={() => setBilling(period)}>
                    {period === 'monthly' ? 'Monthly' : 'Annual'}
                  </button>
                ))}
              </div>
            </div>
            <div className="plan-cards">
              {rows.map((p) => {
                const popular = p.slug === 'growth';
                const yearlyAtMonthlyRate = Number(p.monthlyPrice) * 12;
                const annualSavings = yearlyAtMonthlyRate - Number(p.annualPrice);
                const showAnnualOffer = billing === 'annual' && !p.isCustom && yearlyAtMonthlyRate > 0 && annualSavings > 0;
                const limits = [
                  p.locationLimit >= 100 ? 'Custom locations' : `${p.locationLimit} location${p.locationLimit === 1 ? '' : 's'}`,
                  p.gateLimit >= 500 ? 'Custom gates' : `${p.gateLimit} gates`,
                  p.staffLimit >= 1000 ? 'Custom staff limit' : `${p.staffLimit} staff`,
                  p.guardLimit >= 1000 ? 'Custom security team' : `${p.guardLimit} security staff`,
                ];
                return (
                  <article key={p.planName} className={`plan-card${popular ? ' plan-card--recommended' : ''}`}>
                    <div className="plan-card-title">
                      <h3>{p.planName}</h3>
                      {popular && <span>Recommended</span>}
                    </div>
                    <div className="plan-price">
                      {showAnnualOffer && (
                        <div className="annual-offer">
                          <span className="annual-original"><s>{IN_RUPEE(yearlyAtMonthlyRate)}</s> / year</span>
                          <span className="annual-saving">
                            {Number(p.annualPrice) === Number(p.monthlyPrice) * 10
                              ? '2 months free'
                              : `Save ${Math.round(annualSavings / yearlyAtMonthlyRate * 100)}%`}
                          </span>
                        </div>
                      )}
                      {p.isCustom ? <strong>Custom</strong> : <AnimatedPrice value={billing === 'annual' ? p.annualPrice : p.monthlyPrice} />}
                      {!p.isCustom && <span> / {billing === 'annual' ? 'year' : 'month'}</span>}
                    </div>
                    <p className="plan-billing-note">
                      {p.isCustom ? 'Pricing tailored to your needs' : billing === 'annual' ? 'Billed annually' : 'Billed monthly'}
                    </p>
                    <Link to="/login" className="plan-action">
                      {p.isCustom ? 'Talk to sales' : 'Workspace login'} <ArrowRight size={16} />
                    </Link>
                    <div className="plan-includes">
                      <h4>Plan limits</h4>
                      <ul>{limits.map((limit) => <li key={limit}><Check size={16} />{limit}</li>)}</ul>
                      <h4>Included features</h4>
                      <ul>{(p.features || []).map((feature) => <li key={feature}><Check size={16} />{feature}</li>)}</ul>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <p className="plans-footnote">Every plan includes visitor pre-registration, self-registration links, OTP and QR verification, check-in, check-out and basic reporting.</p>
              <StickyNote text="every plan includes OTP & QR passes" className="shrink-0" />
            </div>
          </div>
        </section>

        {/* Billing FAQ */}
        <section className="border-b border-[#DCE5EE] bg-[#F3F6F9]">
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
              <div key={q} className="border-t border-[#243B5A] pt-5">
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#52647A]">0{i + 1}</p>
                <h3 className="mt-3 text-[15px] font-semibold text-[#243B5A]">{q}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[#52647A]">{a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Final CTA */}
        <section className="home-cta">
            <div className="home-width">
              <div className="max-w-xl">
                <h2>
                  Start with <HandCircle strokeClassName="text-white/85">one location</HandCircle>.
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
