import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Activity, Check, ClipboardList, Clock, FileText, MapPin, QrCode, ScanLine, ShieldCheck, UserCheck } from 'lucide-react';
import { ReceptionIllustration, InvitationIllustration, PassIllustration, RecordsIllustration } from './WorkplaceIllustrations';
import { HomeHeader, HomeFooter } from './HomeChrome';
import { ScribbleUnderline, HandCircle, HandNote, StickyNote } from '../../components/PencilNotes';
import './homepage.css';

const benefits = [
  [UserCheck, 'Faster visitor approvals', 'Review requests before guests arrive and keep reception moving.'],
  [ShieldCheck, 'Controlled gate access', 'Verify approved visitors with a digital pass at the assigned gate.'],
  [FileText, 'Complete visitor records', 'Keep invitations, approvals and visit timestamps together.'],
];
const features = [
  [ClipboardList, 'Visitor Pre-Registration', 'Invite guests ahead of time or share a registration link to collect their details.'],
  [QrCode, 'Digital QR and OTP Passes', 'Issue digital passes for approved visits.'],
  [ScanLine, 'Fast Gate Verification', 'Scan a QR code or enter an OTP to record arrival.'],
  [MapPin, 'Multi-Location Management', 'Manage locations, gates and assigned staff in one workspace.'],
  [Activity, 'Real-Time Visitor Tracking', 'See expected arrivals and who is currently inside.'],
  [Clock, 'Entry and Exit History', 'Review timestamped records of past visits.'],
];
const steps = [
  ['Invite', 'An employee or HR creates a visitor invitation.'],
  ['Register', 'The visitor submits their details and visit purpose.'],
  ['Approve', 'An authorized person reviews and approves the visit.'],
  ['Verify', 'Security checks the digital pass and records entry.'],
];
export default function HomePage() {
  return <div className="home-design">
    <HomeHeader />
    <main>
      <section className="home-intro"><div className="home-width intro-grid">
        <div className="intro-copy"><p className="intro-label"><span></span> Visitor management</p><h1><span>Every visitor.</span> <span>Expected. Approved.</span> <span><ScribbleUnderline>Accounted for.</ScribbleUnderline></span></h1>
          <div className="intro-aside"><p>Manage visitor invitations, approvals and gate entries from one simple platform. Make every workplace entry faster, smarter and more secure.</p>
            <div className="intro-actions"><Link className="home-primary" to="/register">Get Started <ArrowRight size={17} /></Link><Link className="home-secondary" to="/features">Explore Features <ArrowUpRight size={16} /></Link></div>
            <HandNote text="no more phone calls to the gate" className="mt-5 -rotate-1" />
          </div>
        </div>
        <div className="reception-art"><ReceptionIllustration /></div>
      </div></section>
      <section className="home-value home-section"><div className="home-width">
        <div className="value-heading"><span className="section-label">The visitor journey</span><div><h2>Complete visibility.<br />From invitation to exit.</h2><p>Bring the entire visitor journey into one digital workspace, from the first invitation to the final check-out.</p></div></div>
        <div className="value-list">{benefits.map(([Icon, title, description]) => <article key={title}><Icon size={23} /><h3>{title}</h3><p>{description}</p></article>)}</div>
      </div></section>
      <section className="home-comparison home-section"><div className="home-width comparison-grid">
        <div><span className="section-label">The process</span><h2>Stop managing visitors through phone calls and <ScribbleUnderline>paper registers</ScribbleUnderline>.</h2><HandNote text="sound familiar?" className="mt-4 -rotate-2" /></div>
        <div className="comparison-table">
          <div className="comparison-head"><strong>Traditional process</strong><strong>With EntryMate</strong></div>
          {[
            ['Manual visitor registration', 'Digital invitations'],
            ['Phone calls for approvals', 'Pre-arrival approvals'],
            ['Paper-based entry records', 'QR and OTP verification'],
            ['Limited visitor visibility', 'Real-time entry and exit records'],
          ].map(([a, b]) => <div className="comparison-row" key={a}><span>{a}</span><span><Check size={15} />{b}</span></div>)}
        </div>
      </div></section>
      <section className="home-section home-features"><div className="home-width">
        <div className="feature-heading"><div><span className="section-label">Platform features</span><h2>Everything your workplace needs to manage visitors.</h2></div><Link className="home-text-link" to="/features">View all features <ArrowUpRight size={17} /></Link></div>
        <div className="illustrated-features">
          {[
            [InvitationIllustration, 'Invite before arrival', [features[0], features[1]]],
            [PassIllustration, 'A smoother gate check-in', [features[2], features[3]]],
            [RecordsIllustration, 'Every visit accounted for', [features[4], features[5]]],
          ].map(([Art, title, items]) => <article className="illustrated-feature" key={title}>
            <div className="feature-art"><Art /></div>
            <div className="feature-story"><h3>{title}</h3>
              {items.map(([Icon, name, description]) => <div className="story-detail" key={name}><Icon size={19} /><div><h4>{name}</h4><p>{description}</p></div></div>)}
              {title === 'Invite before arrival' && <StickyNote text="approval before they reach the gate" className="mt-6" />}
            </div>
          </article>)}
        </div>
      </div></section>
      <section className="home-section home-workflow"><div className="home-width">
        <span className="section-label">How it works</span><h2>Four steps. A <ScribbleUnderline>smarter</ScribbleUnderline> entry process.</h2>
        <HandNote text="most visits clear the gate in under a minute" className="mt-4 -rotate-1" />
        <div className="workflow-list">{steps.map(([title, description], i) => <article key={title}><span>0{i + 1}</span><h3>{title}</h3><p>{description}</p></article>)}</div>
      </div></section>
      <section className="home-cta"><div className="home-width"><div><h2>Bring <HandCircle strokeClassName="text-white/85">smarter</HandCircle> visitor management to your workplace.</h2><p>Make every entry faster, simpler and more secure with EntryMate.</p></div><Link to="/register" className="home-cta-button">Get Started with EntryMate <ArrowRight size={17} /></Link></div></section>
    </main>
    <HomeFooter />
  </div>;
}
