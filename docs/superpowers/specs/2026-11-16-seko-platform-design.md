# SEKO (سِکو) — Platform Design

Date: 2026-11-16
Sources: `UXUI Images/Jp.txt` (full product spec) and `UXUI Images/01–07-*.png` (visual reference — match exactly).

## 1. Intent

SEKO is a Persian (RTL) sports-management and achievement platform connecting coaches, students,
club managers, parents and legal entities, administered by a Super Admin. It also runs paid
"professional clubs" (first: کلوب ۱۸۰ درجه‌ای‌ها) where a member submits a video, gets reviewed, and
receives a publicly verifiable certificate.

The product is a **website only** (PWA). No App Store / Google Play. Users open the site in any
browser; optionally they "Add to Home Screen" to get the SEKO icon and a full-screen, app-like
experience. Same code, same site.

## 2. Goals / Non-goals / Anti-goals

Goals
- Pixel-faithful implementation of the 7 design boards (colors, type scale, components, layouts).
- All flows in Jp.txt working end-to-end against a real backend: role registration → admin approval →
  role dashboards → classes / attendance / training programs / progress / badges → professional club
  membership → payment → video → review → certificate → public verification.
- Wallet (کیف پول) for every user (added by the owner, not in Jp.txt — see §7).
- Installable PWA: manifest, icons, service worker, offline shell, iOS "add to home screen" guide.

Non-goals (for now)
- Native apps, Flutter, store publishing.
- Real Zibal (payment) and Kavenegar (SMS) integration — built behind adapters with mock
  implementations; the owner plugs real keys in at the end.
- Production hosting / CI.

Anti-goals (failure even if it "works")
- Generic template look, crowded dashboards, English UI, decorative charts with no question behind them.
- Showing every feature at once (spec demands progressive disclosure).
- Payment implying achievement approval; skill badge confused with official certificate.

## 3. Constraints

- Language fa-IR, RTL everywhere, font Vazirmatn, Persian digits in UI, Jalali calendar, currency Toman.
- Brand tokens (board 01): indigo `#3A47E8` (primary actions), saffron `#E8A317` (achievement only),
  navy `#121A4A` (dark surfaces/text). Status badges always icon + color + text.
- Type scale (board 01): Display 52/900, H1 34/800, H2 22/700, Body 16/400, Caption 13/600.
- Stack fixed by owner: React + TypeScript + Vite (latest) + Tailwind + shadcn/ui; NestJS + MongoDB + Redis.
- Dev machine: Windows, Node 24, pnpm 11, Docker (Mongo + Redis run via docker compose).

## 4. Approaches considered

1. **One PWA with role-gated areas incl. `/admin`** — chosen. One codebase, one login, one deploy;
   admin code is lazy-loaded so normal users never download it.
2. Separate admin SPA — rejected: duplicate auth/design system/deploy, no benefit.
3. Flutter mobile + React web — rejected by owner: product is a PWA; would build every screen twice.

## 5. Architecture

pnpm monorepo:

```
apps/api         NestJS (REST, /api/v1), Mongoose, Redis (ioredis), BullMQ queues
apps/web         Vite + React + TS, Tailwind v4, shadcn/ui, React Router, TanStack Query,
                 react-hook-form + zod, Recharts, vite-plugin-pwa
packages/shared  zod schemas, enums (roles, statuses), DTO types shared by api and web
docker-compose.yml  mongo + redis
```

Backend modules: auth, users, registrations (approval workflow), files (upload storage adapter,
local disk now / S3-compatible later), sports & locations (disciplines, provinces, cities),
classes, students (coach↔student links), attendance, training-programs (+ templates), progress
(skills, history, auto-badge at 100%), badges, finance (tuition invoices, reports), wallet,
payments (Zibal adapter), sms (Kavenegar adapter), notifications (in-app + web push), clubs
(professional clubs, memberships, video submissions, reviews), certificates (unique number
`SK-180-0427` style, QR, public verify), shop (products, cart, orders), blog, reports.

Redis: refresh-token/session store, OTP codes + rate limit, cache for dashboards/public pages,
BullMQ for notifications/SMS.

Auth: mobile number + password, or mobile + OTP (board 03). JWT access + rotating refresh (httpOnly
cookie). RBAC guard by role; relationship guards (coach sees own students, parent own children,
club manager own club, legal entity own org). A user may hold multiple approved roles and switch.

## 6. Frontend surfaces (match boards)

- Public (board 02): header, landing sections, shop, professional clubs, blog, about, terms,
  `/verify-certificate`.
- Auth/registration (board 03): login (password / OTP), role selection, 4-step role forms with
  progress bar, searchable province/city, document upload with preview/progress, review screen,
  status timeline, correction flow, student "find your coach".
- Dashboards: desktop sidebar layout (board 04), mobile bottom-tab layout (board 05).
  Coach, Student, Parent, Club Manager, Legal Entity — modules per Jp.txt.
- Super Admin (board 06): dark sidebar, registration queue + detail drawer with document viewer,
  checklist, approve / reject / request-correction (with mandatory reason), club video review,
  certificates, users, clubs, shop, blog, reports, wallet/withdrawals.
- Club 180 (board 07): club page with membership timeline, video capture/upload with guidance,
  10 statuses, digital certificate with QR, public verification.

## 7. Wallet (کیف پول) — builder's call, owner may revise

- Every user has one wallet in Toman; balance derived from an append-only transaction ledger
  (never mutated directly; Mongo transactions).
- Top-up via payment gateway (Zibal adapter, mock for now).
- Pay from wallet: tuition invoices, professional-club fees, shop orders (or pay direct by gateway).
- Coaches / club managers receive tuition into their wallet.
- Withdrawal: user requests payout to a Sheba (IBAN) number; Super Admin approves/rejects.
- Super Admin sees all wallets, transactions, pending withdrawals.

## 8. Decided by the owner

- PWA only, no stores, no Flutter.
- Zibal and Kavenegar added at the end.
- Wallet added.
- Super Admin placement delegated to builder (→ `/admin` in same app).

## 9. Left to the builder

Exact Mongo schemas, API shapes, seed data (realistic Persian sample data as on the boards),
training-template content (based on recognized standards for Taekwondo, Wushu, Kung Fu),
test strategy (API e2e on key flows, component tests on critical UI), phase ordering:

1. Monorepo + docker + shared package
2. Backend core: auth, users, registrations, files, locations
3. Design system (board 01) + app shells
4. Public site + auth/registration
5. Super Admin
6. Coach → Student & Parent → Club Manager & Legal Entity
7. Professional clubs + certificates + verification
8. Wallet, shop, payments
9. PWA polish (offline, push, install guide)
