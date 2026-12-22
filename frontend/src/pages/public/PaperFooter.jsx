import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowUpRight } from 'lucide-react';

export default function PaperFooter() {
  return (
    <footer className="border-t border-[#DED8CC] bg-[#F5F1E8] text-[#77736B]">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid gap-10 py-14 lg:grid-cols-12">
          {/* Brand & Positioning */}
          <div className="lg:col-span-5">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#242424] text-[#FFFEFA]">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
              </span>
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#242424]">
                EntryMate
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-[#77736B]">
              Enterprise visitor management and digital gate pass platform for offices, factories, warehouses, and multi-location organisations.
            </p>
            <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#A89F90]">
              Tenant-isolated · Single-use OTP &amp; QR · Audit-logged
            </p>
          </div>

          {/* Navigation Columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#242424]">
                Product
              </p>
              <ul className="mt-4 space-y-2.5 text-[13px]">
                <li>
                  <Link to="/features" className="transition-colors hover:text-[#242424]">
                    Features
                  </Link>
                </li>
                <li>
                  <Link to="/how-it-works" className="transition-colors hover:text-[#242424]">
                    Solutions
                  </Link>
                </li>
                <li>
                  <Link to="/pricing" className="transition-colors hover:text-[#242424]">
                    Pricing
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#242424]">
                Company
              </p>
              <ul className="mt-4 space-y-2.5 text-[13px]">
                <li>
                  <Link to="/about" className="transition-colors hover:text-[#242424]">
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="transition-colors hover:text-[#242424]">
                    Login
                  </Link>
                </li>
                <li>
                  <a
                    href="mailto:support@entrymate.in"
                    className="inline-flex items-center gap-1 font-medium text-[#242424] transition-colors hover:underline"
                  >
                    Contact Sales <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#242424]">
                Contact
              </p>
              <ul className="mt-4 space-y-2.5 text-[13px]">
                <li>
                  <a
                    href="mailto:support@entrymate.in"
                    className="transition-colors hover:text-[#242424]"
                  >
                    support@entrymate.in
                  </a>
                </li>
                <li>Surat, Gujarat, India</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom Legal Bar */}
        <div className="flex flex-col gap-3 border-t border-[#DED8CC] py-6 text-[11px] text-[#77736B] sm:flex-row sm:items-center sm:justify-between">
          <p>Copyright © 2026 EntryMate. All rights reserved.</p>
          <div className="flex flex-wrap gap-6">
            <span>Privacy Policy</span>
            <span>Terms of Service</span>
            <span>Security</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
