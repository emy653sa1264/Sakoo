# SEKO Plan 2 — Web App, Design System & Shells Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running RTL Persian PWA at `apps/web` with the SEKO design system from board 01, an authenticated API client, role-aware layouts (public, dashboard desktop+mobile, admin) and a living style-guide page at `/design` that visually matches `UXUI Images/01-brand-system.png`.

**Architecture:** Vite + React + TS SPA. Tailwind v4 tokens in CSS `@theme`; shadcn/ui (radix base) components restyled to tokens. Dev server proxies `/api` → `http://localhost:3000` so the refresh cookie is same-origin. Access token held in memory; refresh via httpOnly cookie on boot and on 401 (single-flight). `@seko/shared` imported from source via alias.

**Tech Stack:** vite 8, react 19, react-router 8, tailwindcss 4 + @tailwindcss/vite, shadcn 4 (radix), @tanstack/react-query 5, react-hook-form 7 + zod, lucide-react, sonner, recharts 3, vite-plugin-pwa 2, vazirmatn font (self-hosted), Vitest + Testing Library + jsdom.

**Spec:** `docs/superpowers/specs/2026-11-16-seko-platform-design.md`; visual source of truth `UXUI Images/01–07-*.png`.

## Global Constraints

- `<html lang="fa" dir="rtl">`; every layout RTL; logical CSS properties (`ms-/me-/ps-/pe-`, `start/end`) only — never `left/right` utilities.
- Font Vazirmatn (self-hosted, weights 400/500/600/700/800/900); UI digits Persian via `faNum()`.
- Tokens (exact, board 01): `--color-primary #3A47E8` (لاجوردی), `--color-saffron #E8A317` (زعفرانی, achievements only), `--color-navy #121A4A` (شب). Supporting: `--color-ink #121A4A` (متن), `--color-ink-2 #4B5578` (متن دوم), `--color-line #E3E6EF` (خط), `--color-surface #F4F5FA` (پس‌زمینه), `--color-primary-50 #ECEEFD`, `--color-saffron-50 #FEF6E4`, `--color-success #12A07B`, `--color-success-50 #E3F6EF`, `--color-danger #E5484D`, `--color-danger-50 #FDECEC`, `--color-warning #C77A06`, `--color-warning-50 #FEF3E2`, page bg `#EEF0F7`.
- Type scale (exact): display 52/900, h1 34/800, h2 22/700, body 16/400, caption 13/600.
- Radius: card 20px, control 12px, pill 999px. One primary button per screen.
- Status always icon + color + text (never color alone): pending ⏱ «در انتظار بررسی», approved ✓ «تأیید شد», rejected ✕ «رد شد», correction_required 📄 «نیاز به اصلاح», certificate_issued 🎖 «گواهی صادر شد».
- Mobile-first; tap targets ≥ 44px; layouts at 360px wide with no horizontal scroll.
- Tests: `pnpm --filter web test` (typecheck + vitest).

## Review Focus

1. A 401 while three queries run concurrently → exactly one `/auth/refresh` call, all three retried. (Task 3 test)
2. Refresh fails (cookie expired) → user state cleared and redirected to `/login?next=<path>`, no infinite loop. (Task 3 test)
3. `faNum` on mixed strings (`"۲ از 3"`, negative, decimals `48.6`) → Persian digits and Persian decimal separator `٫`. (Task 2 test)
4. Arc gauge with value <0, >100, NaN → clamped, never renders broken SVG. (Task 4 test)
5. Dashboard at 360px: sidebar collapses into bottom tab bar; no element wider than viewport. (Task 5 Playwright check)

---

## File Structure

```
apps/web/
  index.html  vite.config.ts  components.json  tsconfig*.json  vitest.setup.ts
  public/icons/  (icon-192.png, icon-512.png, maskable-512.png, apple-touch-icon.png, favicon.svg)
  src/main.tsx  src/App.tsx (router)
  src/styles/index.css            tailwind import, @theme tokens, fonts, base
  src/lib/format.ts               faNum, faMoney, faDate, faRelative, faPercent
  src/lib/api.ts                  api(), ApiError, token store, single-flight refresh
  src/lib/auth.tsx                AuthProvider, useAuth
  src/lib/nav.ts                  per-role navigation config
  src/components/ui/*             shadcn generated
  src/components/brand/Logo.tsx, SkillArc.tsx
  src/components/common/StatusBadge.tsx, Stepper.tsx, FileDrop.tsx, EmptyState.tsx, StatCard.tsx, SearchableSelect.tsx, InstallHint.tsx
  src/layouts/PublicLayout.tsx, DashboardLayout.tsx, AdminLayout.tsx
  src/routes/guards.tsx
  src/pages/DesignSystemPage.tsx, NotFoundPage.tsx, placeholders
```

---

### Task 1: Scaffold `apps/web` with Tailwind tokens, shadcn, RTL, Vazirmatn

**Files:** all scaffold files above (except components), `src/App.test.tsx`

**Interfaces:** Produces path alias `@/` → `src/`, `@seko/shared` → `packages/shared/src/index.ts`; Tailwind color utilities `bg-primary`, `text-ink-2`, `bg-saffron-50`, etc. from tokens; text utilities `text-display`, `text-h1`, `text-h2`, `text-body`, `text-caption`; `rounded-card`, `rounded-control`.

- [ ] **Step 1:** `pnpm create vite@latest web --template react-ts` inside `apps/` (no git), add deps at `@latest`, `@tailwindcss/vite`, `vazirmatn`. `pnpm dlx shadcn@latest init -t vite -b radix` then add: button input label textarea checkbox radio-group select dialog sheet tabs badge progress skeleton sonner dropdown-menu avatar tooltip popover command separator.
- [ ] **Step 2:** Failing test `App.test.tsx`: renders `<App/>` at `/design`, expects heading «سِکو؛ جایی که پیشرفت دیده می‌شود» and `document.documentElement.dir === 'rtl'`.
- [ ] **Step 3:** Implement `index.html` (`lang=fa dir=rtl`, theme-color `#121A4A`), `index.css` tokens (exact values in Global Constraints) mapped onto shadcn variables (`--primary` = primary, `--radius` = 12px, `--background` = page bg), router with `/design` placeholder. Vite proxy `/api` → `http://localhost:3000`.
- [ ] **Step 4:** Test PASS; `pnpm --filter web build` succeeds. Commit `feat(web): scaffold rtl vite app with seko tokens and shadcn`.

### Task 2: Persian formatting utilities

**Files:** `src/lib/format.ts`, `src/lib/format.test.ts`

**Interfaces:** Produces `faNum(v: number | string): string`, `faMoney(toman: number): string` (`"۴۸٬۶۰۰٬۰۰۰ تومان"`), `faMillions(toman: number): string` (`"۴۸٫۶ میلیون تومان"`), `faDate(d: Date | string, style?: 'long' | 'short'): string` (Jalali via `Intl.DateTimeFormat('fa-IR-u-ca-persian')`, long → `"۲۵ آبان ۱۴۰۵"`), `faWeekdayDate(d)` → `"دوشنبه ۲۵ آبان ۱۴۰۵"`, `faRelative(d, now?)` (`"۳ روز پیش"`, `"۴۰ دقیقهٔ دیگر"`), `faPercent(n)` → `"۹۲٪"`.

- [ ] Steps: tests with exact strings: `faNum('۲ از 3') === '۲ از ۳'`, `faNum(48.6) === '۴۸٫۶'`, `faNum(-5) === '−۵'`, `faMoney(490000) === '۴۹۰٬۰۰۰ تومان'`, `faDate('2026-11-16') === '۲۵ آبان ۱۴۰۵'`, `faWeekdayDate('2026-11-16') === 'دوشنبه ۲۵ آبان ۱۴۰۵'`, `faPercent(92) === '۹۲٪'` → FAIL → implement → PASS → commit `feat(web): persian formatting utilities`.

### Task 3: API client + AuthProvider

**Files:** `src/lib/api.ts`, `src/lib/auth.tsx`, tests `src/lib/api.test.ts`, `src/lib/auth.test.tsx`

**Interfaces:**
- `class ApiError extends Error { status: number; code: string }` (message = server Persian message; network failure → code `NETWORK`, message «اتصال برقرار نشد. اینترنت را بررسی کنید.»).
- `api<T>(path: string, init?: { method?, body?: unknown, form?: FormData, query?: Record<string, string|number|undefined>, signal? }): Promise<T>` — prefixes `/api/v1`, JSON by default, `credentials: 'include'`, attaches `Authorization` from in-memory token, on 401 (except `/auth/*`) calls `refreshSession()` once (shared promise) then retries once.
- `setAccessToken(t: string | null)`, `refreshSession(): Promise<boolean>`, `onSessionExpired(cb)`.
- `uploadFile(kind: 'photo'|'document', file: File, onProgress?: (pct: number) => void): Promise<{ id, mime, size, originalName }>` (XHR for progress).
- `AuthProvider` / `useAuth(): { user: Me | null; status: 'loading'|'authenticated'|'anonymous'; login(mobile, password); loginWithOtp(mobile, code); logout(); refreshMe(); setActiveRole(role) }`. Boot: `refreshSession()` then `GET /auth/me`.
- `Me` type mirrors API `MeDto`.

- [ ] Steps: tests (mock `fetch`): concurrent 401s → one refresh call, three retries succeed; refresh 401 → `onSessionExpired` fired once, `api` rejects with `ApiError(401)`; error body `{code,message}` surfaces on `ApiError`; `AuthProvider` boot with valid refresh → status `authenticated` → FAIL → implement → PASS → commit `feat(web): api client with single-flight refresh, auth provider`.

### Task 4: Brand & shared components (board 01)

**Files:** `src/components/brand/*`, `src/components/common/*`, tests next to each.

**Interfaces:**
- `<Logo variant="color"|"onDark"|"onPrimary" size="sm"|"md"|"lg" mark-only?/>` — arc mark (navy arc, saffron dot at end) + «سِکو».
- `<SkillArc value={number} size={number} label?: string sublabel?: string tone="primary"|"onDark"/>` — 180° SVG gauge, track `line`, progress `primary`, saffron dot at the progress end; value clamped 0–100, NaN → 0; `aria-valuenow`.
- `<StatusBadge status: RegistrationStatus | 'certificate_issued' | ClubStatus />` — icon + Persian text + tone per Global Constraints.
- `<Stepper steps={string[]} current={number}/>` — board 01 «نقش ✓ — ۲ اطلاعات — ۳ مدارک — ۴ تأیید», done steps green check, `aria-current="step"`; compact bar variant for mobile forms (`variant="bar"`, board 03 four segments + «قدم ۲ از ۴ · اطلاعات»).
- `<FileDrop kind accept hint onUploaded(file) />` — dashed primary-50 drop zone, preview row with name/size/progress (board 01 «عکس-۳x۴.jpg ۱٫۲ مگابایت»), error state.
- `<EmptyState icon title description action?/>`, `<StatCard icon label value unit? delta? tone?/>`.
- `<SearchableSelect options value onChange placeholder searchPlaceholder/>` — popover + command list, board 03 province/city picker.

- [ ] Steps: tests — SkillArc clamps (−10→0, 150→100, NaN→0) and sets `aria-valuenow`; StatusBadge renders text for each status and an svg icon; Stepper marks current with `aria-current`; SearchableSelect filters «شیر» → «شیراز» → FAIL → implement → PASS → commit `feat(web): brand and shared components`.

### Task 5: Layouts, navigation, guards, `/design` style guide

**Files:** `src/layouts/*`, `src/lib/nav.ts`, `src/routes/guards.tsx`, `src/pages/DesignSystemPage.tsx`, `src/App.tsx`, tests `src/routes/guards.test.tsx`

**Interfaces:**
- `NAV: Record<Role, { to: string; label: string; icon: LucideIcon; badgeKey?: string }[]>` — coach per board 04 (خانه، کلاس‌ها، شاگردان، حضور و غیاب، برنامهٔ تمرینی، گزارش پیشرفت، گزارش مالی | سکو: کلوب حرفه‌ای‌ها، فروشگاه), coach mobile tabs per board 05 (خانه، کلاس‌ها، شاگردان، مالی، بیشتر), student tabs (خانه، تمرین، پیشرفت، نشان‌ها، پروفایل), parent tabs (خانه، پیشرفت، پرداخت، پیام‌ها، پروفایل), admin per board 06 (نمای کلی، کاربران، تأیید ثبت‌نام، کلوب‌های حرفه‌ای، گواهی‌ها، فروشگاه، بلاگ، گزارش‌ها | تنظیمات). Club manager & legal entity from Jp.txt module lists. Wallet (کیف پول) entry for every non-admin role.
- `PublicLayout` — header per board 02 (logo, خانه، کلوب حرفه‌ای‌ها، فروشگاه، بلاگ، قوانین سایت، درباره ما | استعلام گواهی، ورود، primary «ثبت‌نام»), mobile sheet menu, footer per board 02.
- `DashboardLayout` — ≥1024px: white right sidebar (board 04) with active pill `bg-primary text-white`, user card at bottom; <1024px: top bar + bottom tab bar (board 05).
- `AdminLayout` — navy sidebar (board 06) with saffron count badges.
- `RequireAuth` → `/login?next=`; `RequireRole role` → if not approved, `/register/status`.
- `/design` page reproduces board 01 sections (logo variants, colors, typography, progress & badges, buttons & fields, stepper & upload, feedback & empty state, four principles).

- [ ] Steps: guard tests (anonymous → redirected with `next`; pending coach on coach route → `/register/status`) → FAIL → implement → PASS. Then run dev server and capture Playwright screenshots of `/design` at 1440px and 390px; compare side by side with board 01 and fix visible deviations (spacing, radius, colors, type). Check 360px: `document.documentElement.scrollWidth <= 360`. Commit `feat(web): layouts, navigation, guards, design system page`.

### Task 6: PWA — manifest, icons, service worker, install hint

**Files:** `vite.config.ts` (VitePWA), `public/icons/*`, `src/components/common/InstallHint.tsx` + test

**Interfaces:** Manifest: name «سِکو», short_name «سکو», `dir: rtl`, `lang: fa`, `display: standalone`, `theme_color #121A4A`, `background_color #EEF0F7`, icons 192/512/maskable. Workbox: precache app shell, `NetworkFirst` for `/api/v1/reference/*`, never cache other `/api`. `InstallHint` shows on iOS Safari when not standalone: «برای نصب: دکمهٔ اشتراک‌گذاری ← Add to Home Screen»; Android uses `beforeinstallprompt` → «نصب اپلیکیشن» button; dismissal remembered in localStorage (try/catch).

- [ ] Steps: InstallHint tests (iOS UA non-standalone → visible; standalone → hidden; dismissed → hidden) → FAIL → implement → PASS; `pnpm --filter web build` produces `dist/manifest.webmanifest` and `dist/sw.js`. Commit `feat(web): pwa manifest, service worker, install hint`.
