# Subah — Development Progress

## Task 01: Repository Initialization & Complete Project Scaffolding
- **Status:** Completed
- **Summary:**
  - Initialized Git repository and configured remote `https://github.com/anushkagupta65/subah-dairy-delivery.git`.
  - Created monorepo structure (`mobile_app/`, `web_panel/`, `backend/`, `docs/`, `scripts/`, `.github/workflows/`).
  - Initialized Flutter application (`subah`) with GetX, Dio, SQLite (`sqflite`), assets/fonts directories, and feature-first `lib/app/` architecture.
  - Initialized React + TypeScript Admin Web Panel with Vite, Tailwind CSS, React Router, TanStack Query, Axios, Recharts, and Lucide React.
  - Initialized Node.js + Express + TypeScript backend with Prisma ORM, PostgreSQL config, Zod validation, CORS, dotenv, error-handling middleware, and `GET /api/health`.
  - Added root `.gitignore`, `.env.example` files, `docker-compose.yml`, `README.md`, and `docs/architecture.md`.

## Task 02: Project Audit, Design System & Database Architecture

### Phase 1 — Audit (Completed)
Baseline: `flutter analyze` clean, web `npm run build` + `eslint` clean, backend `tsc --noEmit` clean, Prisma schema valid (empty). No build artifacts, IDE files or secrets are tracked by Git.

Findings and fixes:
| # | Finding | Fix |
|---|---------|-----|
| 1 | Flutter native targets still used template identifiers (`com.example.assessment`, binary/window titles "assessment") | Renamed to `com.subah.app` / "Subah" across Android (namespace, applicationId, `MainActivity` package path), iOS, macOS, Linux, Windows and Web |
| 2 | Vite template leftovers (`App.css`, `react.svg`) unused | Removed |
| 3 | `prisma db seed` not wired; no validate/deploy scripts | Added `prisma.seed` config and `prisma:validate`, `prisma:deploy` scripts; `engines.node >= 20` |
| 4 | Business timezone not part of configuration | Added `APP_TIMEZONE=Asia/Kolkata` to `.env.example` and the Zod env schema (locked to `Asia/Kolkata`) |
| 5 | Postgres container timezone implicit | Pinned container `TZ`/`PGTZ` to UTC; instants are stored as `timestamptz` (UTC), business dates as `DATE` computed in IST |
| 6 | Docs named in lowercase vs. requested convention | Renamed to `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, etc. (docs phase) |

Not changed (judged sound): monorepo layout, GetX feature-first Flutter structure, Express app/env/error-handler setup, Tailwind v4 via `@tailwindcss/vite`.

### Phase 2 — Design System (Completed)
- Flutter: `lib/app/core/theme/` (colors, typography, spacing/radius/sizes, Material 3 `AppTheme.light`) and `lib/app/core/widgets/` (`AppButton`, `AppTextField`, `AppCard`, `AppStatusBadge`, `AppLoadingView`, `AppMessageView.empty/.error`, `AppSectionHeader`). `main.dart` now uses `AppTheme.light`. Widget tests added in `test/design_system_test.dart`.
- Web: tokens in `src/styles/tokens.css` exposed to Tailwind v4 via `@theme`; UI kit in `src/components/ui/` (`Button`, `Input`, `Card`, `Badge`, `Table`, `Spinner`, `EmptyState`, `PageHeader`); responsive `src/layouts/AdminLayout.tsx`; `cn` helper.
- No feature screens built.

### Phase 3 — Database Architecture (Completed)
- `backend/prisma/schema.prisma`: 36 models across identity/auth, customers/riders/addresses, catalogue, subscriptions, add-on orders, wallet & payments, routes, deliveries, offline sync, offers/streaks/rewards and administration. See `docs/DATABASE_SCHEMA.md`.
- Migration `20261207190851_init_domain_schema` adds hand-written CHECK constraints (positive quantities/amounts, ledger balance arithmetic, single item source, IST-only config), partial unique indexes (one default address, one open pause) and append-only triggers on the wallet and reward ledgers.
- Applied to a local PostgreSQL 16 database (Homebrew, not Docker). Smoke-tested: bad ledger maths, duplicate payment credit, ledger UPDATE and duplicate webhook are all rejected by the database.

### Phase 4 — Documentation (Completed)
- Added `docs/DESIGN_SYSTEM.md` and `docs/DEVELOPMENT_SETUP.md`; rewrote `docs/ARCHITECTURE.md` and `docs/DATABASE_SCHEMA.md`; renamed `api_documentation.md` / `deployment.md` to uppercase; updated `README.md` links and setup steps.

### Phase 5 — Validation
| Command | Result |
|---|---|
| `flutter pub get` / `flutter analyze` | No issues |
| `flutter test` | 3 tests passed |
| `web_panel: npm run lint` / `npm run build` | Clean / built |
| `backend: npm run typecheck` | Passed |
| `npx prisma validate` / `prisma generate` | Valid / generated (v6.19.3) |
| `npx prisma migrate dev` + `migrate status` | Applied to local PostgreSQL; schema up to date |

### Open items
- Docker is not installed on the development machine; the database was provisioned with local PostgreSQL using the same credentials as `docker-compose.yml`.
- `prisma/seed.ts` is still a placeholder. Seed data (admin user, products, default `DeliveryConfiguration`) is planned for the auth/catalogue phase.
- `package.json#prisma` seed config is deprecated in Prisma 7; move it to `prisma.config.ts` when upgrading.
- No brand font is bundled yet (platform font on mobile, Inter → system fallback on web).

## Task 03: Assessment implementation (backend, admin panel, mobile)

Commits: `ee39edc` (backend), `263ca34` (web panel), `a1afaa5` (mobile + seed fixes), followed by the docs/deployment commit.

### Backend
- **Auth:** mock-OTP auth (`123456`), JWT access tokens plus hashed rotating refresh sessions, logout, and role guards.
- **Subscriptions:** daily / alternate days / chosen weekdays, change quantity, skip and unskip, skip a whole day, vacation pause, cancel, one-time add-ons.
- **8 PM cutoff:** configurable. Returns a 409 `CUTOFF_PASSED` with an effective date that the client must confirm.
- **Delivery manifest:** materialised and frozen at cutoff. The rider route, the demand sheet and the consumer calendar all read from it.
- **Wallet:** append-only ledger with row locks and idempotency keys. Deliveries are charged only when Delivered.
- **7 AM lockout:** enforced on the server. Open stops become `MISSED_DELIVERY_WINDOW` and are not charged. Runs from a scheduler and is also applied lazily on reads.
- **Offline rider sync:** signed shift token, server-anchored time estimate, grace window, replay protection. A verified late sync can overturn a missed-window failure.
- **Razorpay:** order created by the server, HMAC verification, webhook, exactly-once credit.
- **Offers:** `RECHARGE_BONUS`, `WALLET_CASHBACK` and `INTRO_PRICE` (new customers only).
- **Streaks and milestones:** 7, 30 and 90 days, awarded once each.
- **Admin APIs** for all panel pages.
- **Seed:** 6 products, 20 customers, 2 riders and routes, 8 days of history through the real ledger, and a fresh consumer.

### Admin panel
Login, Dashboard, Tomorrow's demand (locked state), Delivery status (with proof), Products, Customers (detail and wallet adjustment with a reason), Riders & routes (stops, dated assignments), Offers with statistics, and Settings.

### Mobile
- **Consumer:** onboarding, OTP, home, catalogue, subscribe, subscription detail, add-on, wallet, recharge, statement, calendar, offers and rewards, profile. Every cutoff-sensitive action shows a confirmation.
- **Rider:** dark high-contrast UI, route and load summary, lockout countdown, stop detail, GPS/photo proof, SQLite offline queue with automatic sync, sync status screen.

### Validation (run on 2026-12-08)
| Command | Result |
|---|---|
| `backend: npm test` | 60/60 passed (9 files) |
| `backend: npm run typecheck` / `npm run build` | Clean |
| `web_panel: npm run lint` / `npm run build` | Clean |
| `mobile_app: flutter analyze` / `flutter test` | No issues / 8 passed |
| Manual, on an Android emulator against the local API | Consumer skips tomorrow → rider route 10→9 stops with load recalculated → admin demand reduced. Post-cutoff confirmation, online and offline Delivered, and the lockout were all verified. |

### Deployment and blocked items
- `backend/Dockerfile`, `render.yaml`, `.github/workflows/ci.yml` and `docs/DEPLOYMENT.md` were added. **Nothing has been deployed.** There's no hosting-account access, and the Docker image wasn't built locally because the daemon wasn't running. CI hasn't run yet because the changes haven't been pushed.
- Razorpay end-to-end is blocked on test-mode keys. The payment logic is covered by integration tests that use a test secret.
- The APK download link and the screen recording depend on the hosted backend.

## Task 04: Final completion, test accounts and submission readiness (2026-12-08)

### Changes
- **Admin email/password login:** `POST /api/auth/admin/login`.
  - Nullable `User.passwordHash` (migration `admin_password_login`), scrypt with a timing-safe compare.
  - ADMIN accounts only; the same error for every failure; an in-memory limit on failed attempts.
  - Seeded as `admin@subah.test` / `SubahDemo@2026`, overridable with `SEED_ADMIN_PASSWORD`.
  - The admin panel signs in with email/password by default, with phone OTP still available.
- **Bug fix, cutoff:** if an admin moved the cutoff later after tomorrow's manifest had frozen, a consumer skip returned 200 but the stop stayed on the route (and would have been charged). Cutoff status now treats frozen manifest dates as locked (`liveCutoffStatus`). Unit and integration regression tests added; the integration test was confirmed to fail without the fix.
- **Razorpay:**
  - New `CANCELLED` payment status (migration `payment_cancelled_status`). Closing checkout no longer counts as a failed payment, so it no longer breaks the streak.
  - Live keys (anything not `rzp_test_`) are refused at startup.
  - New tests for cancelled, failed-then-captured, a `payment.failed` webhook after success, and a foreign customer's order.
- **Production URLs:** the admin panel only falls back to `localhost` in the dev server. Flutter release builds require `--dart-define=API_BASE_URL` and show a configuration error otherwise; the dev fallbacks are compiled out.
- **Demo seed:** `seed:demo` now also sets the cutoff to 23:30, so the skip flow can be demonstrated in the evening. Added `scripts/verify_demo_flow.py` (live end-to-end check).
- **Docs:** `docs/TEST_CREDENTIALS.md`, `docs/FINAL_COMPLETION_CHECKLIST.md`, `docs/SUBMISSION_CHECKLIST.md`; rewrote `docs/DEPLOYMENT.md`. Fixed README/API doc mismatches (error format, offer thresholds, payment config fields).

### Validation (run 2026-12-08)
| Check | Result |
|---|---|
| `backend: npm test` | 70/70 passed (10 files) |
| `backend: npm run typecheck` / `npm run build` | exit 0 / exit 0 |
| `web_panel: npm run lint` / `npm run build` | exit 0 / built |
| `mobile_app: flutter analyze` / `flutter test` | No issues / 8 passed |
| `flutter build apk --release` (placeholder API URL) | Built, 20.0 MB; binary contains only the given URL |
| `docker build` + run against a fresh `postgres:16` | Migrations applied, production start, health OK, seed OK, admin login OK, CORS allow/deny OK |
| `scripts/verify_demo_flow.py` vs local API | Steps 1–4 and 6–9 pass before cutoff; 5a–5c pass after cutoff |
| Demo accounts (admin password + OTP, consumer, rider), role guards | Verified over HTTP after re-seeding |
| Secret scan of the full git history | No keys or private keys; only documented dev placeholders |

### Still blocked
Hosting (Render/Vercel accounts), the APK link (needs the hosted API), the Razorpay end-to-end recharge (needs test keys), the screen recording, and the first CI run (needs a push).
