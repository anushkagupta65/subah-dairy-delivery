# Final completion checklist

Audit of the implementation against the take-home assignment, made on 2026-12-08 against the local stack (API :5001, admin :5173, Android emulator).

Legend: ✅ implemented and verified · 🟡 implemented, not fully tested · ❌ not implemented · ⛔ blocked on credentials or external services.

"Verified" means at least one of these, as noted:
- **(T)**: an automated test that was run.
- **(E2E)**: `scripts/verify_demo_flow.py` run against the live local API.
- **(M)**: a manual run on the Android emulator.
- **(API)**: a manual HTTP check.

## Backend

| Requirement | Status | Evidence |
| --- | --- | --- |
| One shared backend and one PostgreSQL database for all roles | ✅ | All three apps use `/api` on :5001 (E2E, M) |
| Modular routes and services, Zod validation, central error handler, consistent response format | ✅ | `src/modules/*`, `middleware/errorHandler.ts` |
| Phone + mock OTP auth, JWT, refresh, logout, role guards | ✅ | `tests/integration/auth.test.ts` (T), API |
| Admin email/password login | ✅ | Added in this pass. scrypt hash, timing-safe compare, generic error, 10 failures per 15 min → 429 (T, API, Docker) |
| Subscriptions: daily / alternate / weekdays, quantity, skip tomorrow, pause range, one-time add-on | ✅ | `planner.test.ts`, `cutoff-flow.test.ts` (T), M |
| 8 PM cutoff, configurable; the effective date is explained and confirmed, never silently applied | ✅ | `cutoff.test.ts`, `cutoff-flow.test.ts` (T), E2E 5a–5c, M |
| A frozen manifest stays locked even if the admin moves the cutoff later | ✅ | **Bug found and fixed in this pass** (before, a skip returned 200 but the stop was still delivered). Regression test confirmed to fail without the fix (T, E2E) |
| Consumer skip → rider route and load → admin demand | ✅ | E2E 1–4: 10→9 stops, 16→13 units, demand 27→24. `cutoff-flow.test.ts`, M |
| 7 AM rider lockout, server-side; open stops → Not Delivered "missed delivery window"; not charged | ✅ | `lockout-time.test.ts`, `wallet-delivery.test.ts` (T), E2E 7–8: 409 LOCKOUT, 18 missed, balances unchanged |
| Offline rider queue with server-verifiable time (6:55 action synced at 7:20) | ✅ | `offline-evidence.test.ts`, `offline-sync.test.ts` (T), E2E 6, M |
| Wallet ledger: append-only, idempotent, charged only on Delivered | ✅ | `wallet-delivery.test.ts` (T) |
| Razorpay: server order, signature verify, credit once, duplicates, webhook idempotency | 🟡 | Tests with a test secret (T). Never run against Razorpay itself (⛔ no keys) |
| Razorpay failed / cancelled handling | ✅ (logic) | Added `CANCELLED` status in this pass, so closing checkout no longer breaks the streak (T) |
| Live Razorpay keys refused | ✅ | Added in this pass. Startup fails for a key id that isn't `rzp_test_` (API) |
| Offers: recharge bonus, wallet cashback, intro price (new customers) | ✅ | `offers.test.ts`, `payments-offers.test.ts` (T) |
| Streaks and one-time milestones (7/30/90) | ✅ | `lockout-time.test.ts` streak cases (T), seed shows an 8-day streak (API) |
| Seed: 6 products, 20 customers, 2 riders, today's routes, 7+ days of history; stable credentials | ✅ | Re-seeded several times; the same logins worked every time (API) |
| Docker image, migrations, production start | ✅ | Built and run against a fresh Postgres: migrate, health, seed, login and CORS all OK |

## Admin panel

| Requirement | Status | Evidence |
| --- | --- | --- |
| Dashboard, demand sheet (locked state), delivery status, products, customers + wallet adjustment with reason, riders/routes, offers + stats, settings | 🟡 | Every module's API returns 200 for the admin (API). Pages were used manually earlier. No automated UI tests |
| Email/password sign-in form | 🟡 | Built, lint and build clean; the endpoint it calls is verified. The form wasn't clicked through in a browser during this pass |
| Production API URL from `VITE_API_BASE_URL`, no localhost fallback in production | ✅ | A production build with the variable set contains only that URL; the remaining `localhost` strings are React Router/Axios internals |

## Mobile app

| Requirement | Status | Evidence |
| --- | --- | --- |
| Consumer: onboarding, OTP, home, catalogue, subscribe, manage, add-on, wallet, statement, calendar, offers/rewards, profile | ✅ | M (emulator), `flutter test` |
| Cutoff confirmation dialog | ✅ | M ("Will apply to Thursday, 10 December") |
| Razorpay checkout | 🟡 / ⛔ | Built. Cancel and failure now reported to the server separately. Not run (no keys) |
| Rider: route, load, lockout countdown, proof (GPS/photo), Not Delivered reasons, offline queue, sync screen | ✅ | M |
| API URL configurable; release builds never use localhost | ✅ | Release APK built with a placeholder URL; the compiled binary contains only that URL. Without one, the app shows a configuration error |

## Missing, by choice (see README › Features deliberately cut)

❌ Push/SMS notifications · ❌ real SMS OTP · ❌ route optimisation / maps · ❌ inventory, returns, wastage · ❌ refunds/withdrawals · ❌ iOS release · ❌ admin password change UI · ❌ automated UI tests (web and Flutter)

## Deployment and configuration blockers

| Item | Status | What's needed |
| --- | --- | --- |
| Hosted API + DB | ⛔ | Render account (blueprint is ready) — `docs/DEPLOYMENT.md` §1 |
| Hosted admin panel | ⛔ | Vercel account — §2 |
| APK download link | ⛔ | Needs the hosted API URL, then build and upload — §3 |
| Razorpay end-to-end | ⛔ | Test-mode keys in the API environment — §4 |
| CI workflow | 🟡 | `.github/workflows/ci.yml` hasn't run yet (nothing pushed) |
| Screen recording | ⛔ | After hosting |

## README vs implementation: mismatches found and fixed in this pass

- The error response format was documented as `{ error: {…} }`; the real format is `{ success:false, code, message, details }`.
- `RECHARGE100` was documented as needing ₹1,000+; it actually needs ₹2,000+. The `CASHBACK5` cap was documented as ₹50; it's ₹150.
- The `/payments/config` fields were wrong (`enabled`, not `configured`).
- The test count went from 60 to 70. The admin login is now email/password (plus OTP). `seed:demo` now also sets the cutoff.
