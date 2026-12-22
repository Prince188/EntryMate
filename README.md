# EntryMate — Visitor Management & Digital Gate Pass SaaS

**“Pre-approved visitors. Faster entry. Complete gate visibility.”**

Multi-tenant B2B SaaS for India: companies manage physical **locations → gates → guards**, employees/HR pre-register visitors or share self-registration links, hosts approve, visitors receive a one-time **OTP + QR digital gate pass**, and security guards verify & check visitors in/out at their assigned gate only.

## Design
Apple-style minimal black-and-white theme, applied structurally (not just recolored): flat `#f5f5f7` canvas, zinc neutrals, black primary actions, hairline borders, Inter throughout with semibold tight headings, and generous whitespace. **Navbar** is a slim 44px black translucent bar with small 12px links and a narrow container; **footer** is Apple's light-grey style with fine-print legal text, four small link columns, and a copyright/country bottom bar. Homepage follows Apple's product-page placement — centered massive headline, large rounded product visual (working Today/Inside/Expected tabs), big-number stat strip, plain-icon feature grid separated by top hairlines, ghost-number steps, black inverted pricing card, and a full-black rounded CTA panel. Subpages use centered heroes; dashboards use white surfaces, soft-grey active nav, and black primary buttons. Status is conveyed by a small colored dot on a monochrome chip. No pulse-dot badges, glow orbs, or buzzword headlines.

> Previous theme (Minimal/Scandinavian) is preserved in `backups/scandinavian-minimal/` with restore instructions in its README.

## Stack
- **Frontend:** React + Vite, React Router, Axios, Tailwind CSS, Lucide icons, `react-qr-code` (pass display), `html5-qrcode` (live camera scanning)
- **Backend:** Node/Express, MongoDB + Mongoose, JWT (15-min access + rotating 7-day refresh cookie), bcrypt, Zod validation, Helmet, CORS, express-rate-limit
- **Email:** Resend when `RESEND_API_KEY` is set; otherwise emails are logged to console and stored as `Notification` records (local dev works with zero config)
- **Payments:** Razorpay-ready (webhook-verified activation in production; see *Subscription & billing* below)

## Quick start

### 1. MongoDB Atlas (required)
The backend requires a real `MONGODB_URI` (it exits with instructions if missing/placeholder):
1. Create a free cluster at [cloud.mongodb.com](https://cloud.mongodb.com)
2. Database → “Connect” → copy the connection string; under **Network Access**, allow your IP (or `0.0.0.0/0` for dev)
3. Create a DB user; the URI looks like:
   `mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/entrymate?retryWrites=true&w=majority`

### 2. Configure & install
```bash
cp backend/.env.example backend/.env   # then edit: MONGODB_URI, JWT secrets, OTP_PEPPER
npm run install:all                    # installs backend, frontend and root helpers
```

`.env` essentials: `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_PEPPER`, `FRONTEND_URL=http://localhost:5173`, optional `RESEND_API_KEY` / `RESEND_FROM`.

### 3. Run
```bash
npm run dev          # backend :5000 + frontend :5173 (Vite proxies /api → :5000)
```
On first boot the backend seeds plans + a demo company (see below). Open http://localhost:5173

### Demo accounts (seeded on first run)
| Role | Email | Password |
|---|---|---|
| Super Admin | `super@entrymate.in` | `Admin@123` |
| Company Admin (ABC Technologies) | `admin@abctech.in` | `Demo@123` |
| HR / Manager | `hr@abctech.in` | `Demo@123` |
| Employee | `rohan@abctech.in` / `kavya@abctech.in` | `Demo@123` |
| Security Supervisor | `supervisor@abctech.in` | `Demo@123` |
| Security Guard | `guard1@abctech.in` / `guard2@abctech.in` | `Demo@123` |

Seed includes: Surat Head Office (active; Main + Visitor gates active, Delivery inactive), Ahmedabad Branch (inactive), Growth plan subscription (3 locations / 8 gates), and sample visitors for today (one approved with pass, one pending, one currently inside, one checked out from yesterday). The seeded visitor’s OTP expires 30 minutes after seeding — reissue a fresh pass from **Visitors → ⟳** if needed.

### Verify locally without Atlas
`cd backend && npm run test:e2e` — spins up a throwaway in-memory MongoDB (test harness only; the app itself always requires `MONGODB_URI`), seeds, and runs **43 end-to-end assertions**: logins/refresh, wrong-gate rejection, OTP+QR verify, atomic single-use check-in/out, registration-link lifecycle, walk-ins, backend subscription limits, tenant isolation, reports/CSV export, cancellation invalidation.

## What’s implemented (by PRD module)
1. **Auth** — company registration (+ trial subscription), login/logout, forgot/reset password (hashed tokens, enumeration-safe), email-ready invitations, JWT + refresh rotation, rate-limited auth endpoints, suspended-user/company blocking.
2. **Super Admin** — platform dashboard (companies, MRR, locations/gates/users/visitors), company suspend/reactivate + detail view, plan CRUD (DB-driven pricing/limits), manual subscription assign/extend, all-locations review, invoices, audit logs, platform settings status.
3. **Company** — dashboard (today/expected/inside/out/pending with date+location filters), quick actions, recent activity.
4. **Locations** — create/edit, unique `LOC-…` IDs, activate/deactivate gated by **backend-enforced plan limits** (403 `LOCATION_LIMIT`); historical data retained on deactivation.
5. **Gates** — unique `GATE-…` IDs, types, guard/supervisor assignment, activation blocked under inactive locations and by gate limits.
6. **Employees & security team** — create with auto-generated (shown once + emailed) or set passwords, role/department/designation, location & gate assignment with tenant-ownership validation, invite-permission flags, suspend = immediate access revocation.
7. **Visitors** — Method A manual/employee invitations; Method B shareable registration links (random token, only SHA-256 hash stored, expiry, single/multi-use, revocation, rate-limited public endpoints).
8. **Approvals** — pending queue scoped to host/HR/admin, approve (issues pass) / reject with reason; every decision records `approvedBy`.
9. **Digital gate pass** — 6-digit OTP + 32-byte QR token; only peppered hashes stored; OTP expiry configurable; pass modal with QR, printable; host can reissue (old secrets invalidated).
10. **Guard operations** — mobile-first app: OTP entry or live camera QR scan (paste-token fallback), full server-side checks (company, gate assignment, location/gate active, approved, visit-date-today, not cancelled/used/expired), confirm-then-check-in, **atomic** pass claim preventing duplicate entry, check-out (any assigned gate), currently-inside list, expected list, history, guard profile.
11. **Walk-ins** — guard registers → host approval request (email + Approvals queue) → guard checks in; auto-approve only if company policy enables it.
12. **Notifications** — Resend or console/`logged` records; registration, approval, rejection, pass, cancellation, arrival, check-out, walk-in and pending-request emails; failures logged with retry counts.
13. **Reports** — visitors (by status + daily chart), locations, gates, departments, guard activity, entry/exit; filters (date range, location, gate, department, host, status); **CSV + Excel (.xls/TSV) export**, printable.
14. **Subscription & settings** — plan usage bars, billing history, plan switching, company profile, OTP/pass validity, strict-gate/alternate-gate/supervisor-override toggles (enforced in gate verification), employee-invite policy, walk-in auto-approve policy, audit-log viewer. Manual check-out correction with audit trail for admins.

## Key security rules enforced
- **Tenant isolation everywhere:** queries are scoped by the authenticated user’s `companyId`; client-supplied company IDs are never trusted; location/gate/host ownership is validated on creation & assignment; super-admin routes are role-locked.
- **Subscription limits are server-side only** (location/gate/staff/guard snapshots on the Subscription document). Downgrades never delete data.
- **One pass = one entry:** OTP and QR verify the same pass; check-in atomically flips `active → used` + `approved → checked_in`, so concurrent/duplicate attempts fail.
- Passwords bcrypt-hashed; OTPs, QR tokens, registration tokens & reset tokens stored as hashes; refresh tokens stored hashed & rotated; login/OTP/public endpoints rate-limited; Helmet + CORS; secrets only in `.env`.

## Project structure
```
backend/src/
  models/        Company, User, Subscription(+Plan, Invoice), LocationGate, Visitor(+Invitation, Link, Pass, Log), AuditNotification
  controllers/   auth, admin, company (locations/gates/users), visitor (invitations/links/approvals), gate (verification/walk-in), reports
  services/      subscriptionService (entitlements), gatePassService (OTP/QR issue+email), notificationService (Resend/console)
  middleware/    auth (JWT + role guards), error (consistent {success,code,message})
  routes/        /api/v1 … (see PRD §23)
  seed/seed.js   plans + demo company (idempotent: skips if data exists)
  scripts/e2e-test.js  local verification harness (43 checks, in-memory Mongo)
frontend/          Multi-page build (Vite MPA): index.html, features.html, how-it-works.html, pricing.html, about.html,
                 login.html, register.html, forgot-password.html, reset-password.html, register-visitor.html, app.html, guard.html, super.html
frontend/src/
  pages/         PublicPages (auth/visitor portal), public/ (Home, Features, HowItWorks, Pricing, About + layout), CompanyPages, CompanyAdminPages, GuardPages, SuperAdminPages
                 Every route change scrolls to the top of the new page (ScrollToTop in App.jsx).
  components/    Layout (3 app shells), ui primitives
  context/       AuthContext (token + silent refresh)
```

## API base
`/api/v1` — auth (`register-company`, `login`, `refresh`, `logout`, `forgot/reset-password`), super-admin (`/admin/*`), company (`/companies/me|dashboard|subscription`), `/locations`, `/gates`, `/users`, `/visitors/invitations`, `/registration-links`, public `/public/registration/:token`, `/approvals/*`, gate (`verify-otp`, `verify-qr`, `check-in`, `check-out`, `current-visitors`, `expected`, `history`, `walk-in`), `/reports/*`. All responses use `{ success, data, meta? }` / `{ success:false, code, message }`.

## Subscription & billing note

Company admins can submit a renewal request from Subscription. Platform admins can review or decline requests under Subscriptions and record a note. A request does not collect payment or extend the subscription. The platform team must update the subscription separately after confirming the arrangement.

The API exposes `/api/v1/health` for process liveness and `/api/v1/ready` for database readiness. A hosting monitor can poll these endpoints once deployed.
Plans are DB-configured (Starter ₹999/1 loc/2 gates · Growth ₹1,999/3/8 · Business ₹3,999/10/25 · Enterprise custom). In development, plan changes activate immediately. **In production with `RAZORPAY_KEY_SECRET` set**, the plan-change endpoint refuses to self-activate — activation must happen after Razorpay payment verification/webhook (never trust a frontend “payment success”). Invoice records are created for every change.

## Production deployment
- Frontend → Vercel (`npm run build` in `frontend/`; set `VITE_API_URL` if API is on another origin, and allow that origin in backend `FRONTEND_URL` — comma-separated for multiple)
- Backend → Render/Railway (`npm start` in `backend/`; set all `.env` values with `NODE_ENV=production`)
- Database → MongoDB Atlas (above)

## Not in MVP (per PRD §28)
Face/biometric, vehicle/material passes, attendance, hardware access control, WhatsApp/SMS/push, native mobile apps, offline verification — none are included.
