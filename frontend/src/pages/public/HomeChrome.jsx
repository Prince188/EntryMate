import React, { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowRight, ArrowUp, ArrowUpRight, Mail, Menu, X } from 'lucide-react';
import BrandLogo from '../../components/BrandLogo';
import './public-navbar.css';
import './public-footer.css';
import './public-theme.css';

const links = [['Product', '/features'], ['Solutions', '/how-it-works'], ['Pricing', '/pricing'], ['About', '/about']];

function Brand() {
  return <div className="public-brand-stack">
    <BrandLogo className="home-brand" />
    <span className="public-brand-byline">by Inoverse Technologies</span>
  </div>;
}

export function HomeHeader() {
  const [menu, setMenu] = useState(false);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      const scrollY = window.scrollY;
      setCompact(previous => scrollY > 48 ? true : scrollY < 12 ? false : previous);
      frame = 0;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  return <header className={compact ? 'home-header is-compact' : 'home-header'}><div className="home-width home-nav">
    <Brand />
    <nav className={menu ? 'home-nav-links open' : 'home-nav-links'} aria-label="Main navigation">
      {links.map(([label, to]) => <NavLink to={to} key={to} end className={({ isActive }) => isActive ? 'nav-active' : undefined} onClick={() => setMenu(false)}>{label}</NavLink>)}
      <div className="home-mobile-actions"><Link to="/login" onClick={() => setMenu(false)}>Login</Link><Link className="home-primary" to="/register" onClick={() => setMenu(false)}>Get Started <ArrowRight size={16} /></Link></div>
    </nav>
    <div className="home-nav-actions"><Link to="/login">Login</Link><Link className="home-primary" to="/register">Get Started <ArrowRight size={16} /></Link></div>
    <button className="home-menu" type="button" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X /> : <Menu />}</button>
  </div></header>;
}

export function HomeFooter() {
  return <footer className="home-footer"><div className="home-width">
    <div className="footer-columns"><div className="footer-brand-block"><BrandLogo surface="dark" format="lockup" />
      <p className="footer-parent-brand">A product by <strong>Inoverse Technologies</strong></p>
      <p>Visitor management and digital gate passes for modern workplaces.</p>
      <a className="footer-contact" href="mailto:support@entrymate.in"><Mail size={16} /> Contact support <ArrowUpRight size={14} /></a></div>
      <nav aria-label="Footer product"><h3>Product</h3><Link to="/features">Features</Link><Link to="/pricing">Pricing</Link></nav>
      <nav aria-label="Footer solutions"><h3>Solutions</h3><Link to="/how-it-works">How it works</Link></nav>
      <nav aria-label="Footer company"><h3>Company</h3><Link to="/about">About</Link></nav>
    </div>
    <div className="footer-end"><span>© {new Date().getFullYear()} EntryMate. All rights reserved.</span><div><Link to="/about">Privacy Policy</Link><Link to="/about">Terms and Conditions</Link></div>
      <button type="button" className="footer-top" onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>Back to top <ArrowUp size={15} /></button>
    </div>
  </div></footer>;
}
