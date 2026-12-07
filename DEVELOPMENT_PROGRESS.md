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
