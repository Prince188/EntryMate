import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ShieldCheck, Menu, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const NAV_LINKS = [
  { to: '/features', label: 'Product' },
  { to: '/how-it-works', label: 'Solutions' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/about', label: 'About' },
];

export default function PaperNavbar() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const dashboardDest = user
    ? user.role === 'super_admin'
      ? '/super'
      : ['security_guard', 'security_supervisor'].includes(user.role)
      ? '/guard'
      : '/app'
    : null;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <header
        className={`sticky top-0 z-40 border-b transition-all duration-300 ease-out ${
          scrolled
            ? 'border-[#DED8CC] bg-[#FFFEFA] shadow-[0_2px_12px_rgba(36,36,36,0.06)]'
            : 'border-[#DED8CC]/80 bg-[#F5F1E8]'
        }`}
      >
        <div
          className={`mx-auto flex max-w-6xl items-center justify-between px-5 sm:px-8 transition-all duration-300 ease-out ${
            scrolled ? 'h-14' : 'h-16'
          }`}
        >
          <Link to="/" className="inline-flex items-center gap-2.5 group">
            <span
              className={`flex items-center justify-center rounded-[5px] bg-[#242424] text-[#FFFEFA] transition-all duration-300 ease-out ${
                scrolled ? 'h-5 w-5' : 'h-6 w-6'
              }`}
            >
              <ShieldCheck
                className={`transition-all duration-300 ease-out ${
                  scrolled ? 'h-3 w-3' : 'h-3.5 w-3.5'
                }`}
                strokeWidth={2.2}
              />
            </span>
            <span
              className={`font-semibold tracking-[-0.02em] text-[#242424] transition-all duration-300 ease-out ${
                scrolled ? 'text-[14px]' : 'text-[15px]'
              }`}
            >
              EntryMate
            </span>
          </Link>

          <nav className="hidden items-center gap-8 text-[13px] md:flex">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.to;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`relative py-1 font-medium transition-colors duration-200 ${
                    active ? 'text-[#242424]' : 'text-[#77736B] hover:text-[#242424]'
                  }`}
                >
                  {item.label}
                  <span
                    className={`absolute inset-x-0 -bottom-0.5 h-[1.5px] bg-[#242424] transition-transform duration-200 origin-left ${
                      active ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-4 md:flex">
            <Link
              to={dashboardDest || '/login'}
              className="text-[13px] font-medium text-[#77736B] transition-colors duration-200 hover:text-[#242424]"
            >
              {dashboardDest ? 'Dashboard' : 'Login'}
            </Link>
            <Link
              to={dashboardDest || '/login'}
              className={`rounded-md bg-[#242424] font-medium text-[#FFFEFA] transition-all duration-200 hover:bg-[#3A3A3A] ${
                scrolled ? 'px-3.5 py-1.5 text-[12px]' : 'px-4 py-2 text-[13px]'
              }`}
            >
              {dashboardDest ? 'Open Dashboard' : 'Login'}
            </Link>
          </div>

          <button
            onClick={() => setMobileMenuOpen(true)}
            className="-mr-2 rounded-md p-2 text-[#242424] hover:bg-[#DED8CC]/40 md:hidden transition-colors"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#F5F1E8] text-[#242424] md:hidden animate-fade-up">
          <div className="flex h-16 items-center justify-between border-b border-[#DED8CC] px-5">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="inline-flex items-center gap-2.5"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#242424] text-[#FFFEFA]">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
              </span>
              <span className="text-[15px] font-semibold tracking-[-0.02em]">EntryMate</span>
            </Link>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="-mr-2 rounded-md p-2 text-[#242424] hover:bg-[#DED8CC]/40"
              aria-label="Close navigation menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex-1 px-5 py-4">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`block border-b border-[#DED8CC] py-4 text-[16px] font-medium ${
                  pathname === item.to ? 'text-[#242424]' : 'text-[#77736B]'
                }`}
              >
                {item.label}
              </Link>
            ))}
            <div className="mt-6 grid gap-2.5">
              <Link
                to={dashboardDest || '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md bg-[#242424] px-4 py-3 text-center text-[13px] font-medium text-[#FFFEFA]"
              >
                {dashboardDest ? 'Dashboard' : 'Login'}
              </Link>
              <Link
                to={dashboardDest || '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-md border border-[#DED8CC] bg-[#FFFEFA] px-4 py-3 text-center text-[13px] font-medium text-[#242424]"
              >
                {dashboardDest ? 'Dashboard' : 'Login'}
              </Link>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
