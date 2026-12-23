import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { HomeHeader, HomeFooter } from './HomeChrome';
import { AboutIllustration } from './WorkplaceIllustrations';
import { useAuth } from '../../context/AuthContext';
import './homepage.css';

const SECTORS = [
  ['Offices and IT companies', 'Client visits, interviews and vendor meetings without a queue at reception.'],
  ['Factories and manufacturing', 'Separate visitor and delivery gates with a clear record of each entry.'],
  ['Warehouses and logistics', 'Keep delivery traffic and visitor traffic separate and easy to report on.'],
  ['Educational institutions', 'Parents and guests can be approved in advance by the staff member they are meeting.'],
  ['Business parks and multi-branch organisations', 'Manage multiple premises from one company workspace within your plan limits.'],
];

const PRINCIPLES = [
  ['Separate company workspaces', 'Each company has its own workspace for visitors, employees, locations and reports.'],
  ['Clear plan limits', 'Location and gate limits are enforced by the platform.'],
  ['A dependable record', 'Approvals, verifications, check-ins and check-outs are recorded with the person, gate and time.'],
];

export default function AboutPage() {
  const { user } = useAuth();
  const dashboardDest = user
    ? user.role === 'super_admin' ? '/super'
      : ['security_guard', 'security_supervisor'].includes(user.role) ? '/guard' : '/app'
    : null;

  return <div className="home-design about-design min-h-screen flex flex-col">
    <HomeHeader />
    <main className="flex-1">
      <section className="illustrated-page-hero">
        <div className="home-width">
          <div>
            <p className="intro-label"><span></span> About EntryMate</p>
            <h1>Built around the people at the gate.</h1>
            <p className="hero-description">EntryMate brings visitor approvals, digital passes and gate records together for workplaces across India.</p>
          </div>
          <div className="page-hero-art"><AboutIllustration /></div>
        </div>
      </section>

      <section className="about-story">
        <div className="home-width">
          <p className="intro-label"><span></span> Our purpose</p>
          <h2>A simpler arrival for everyone.</h2>
          <p className="about-lead">A paper register and a round of phone calls can leave visitors waiting and teams without a dependable record. EntryMate helps hosts approve visits in advance and gives guards a straightforward way to verify entry.</p>
        </div>
      </section>

      <section className="about-company">
        <div className="home-width about-company-inner">
          <div>
            <p className="intro-label"><span></span> Our company</p>
            <h2>Inoverse Technologies</h2>
          </div>
          <p>EntryMate is a product of Inoverse Technologies, designed to simplify visitor management for modern workplaces.</p>
        </div>
      </section>

      <section className="about-sectors">
        <div className="home-width about-sector-grid">
          <div>
            <p className="intro-label"><span></span> Who it serves</p>
            <h2>Every kind of gate.</h2>
          </div>
          <div className="about-list">
            {SECTORS.map(([title, description], i) => <article key={title}>
              <span className="about-number">{String(i + 1).padStart(2, '0')}</span>
              <div><h3>{title}</h3><p>{description}</p></div>
            </article>)}
          </div>
        </div>
      </section>

      <section className="about-principles">
        <div className="home-width">
          <p className="intro-label"><span></span> How we build</p>
          <h2>Principles behind EntryMate.</h2>
          <div className="about-principle-grid">
            {PRINCIPLES.map(([title, description], i) => <article key={title}>
              <span className="about-number">{String(i + 1).padStart(2, '0')}</span>
              <h3>{title}</h3><p>{description}</p>
            </article>)}
          </div>
          <Link className="about-link" to="/features">Explore the product <ArrowRight size={16} /></Link>
        </div>
      </section>

      <section className="home-cta">
        <div className="home-width">
          <div className="max-w-xl">
            <h2>Put your gate on EntryMate.</h2>
            <p>Create your workspace, add a location and invite your first visitor.</p>
          </div>
          <Link className="home-cta-button" to={dashboardDest || '/register'}>
            {dashboardDest ? 'Open Dashboard' : 'Get Started'} <ArrowRight size={16} />
          </Link>
        </div>
      </section>
    </main>
    <HomeFooter />
  </div>;
}
