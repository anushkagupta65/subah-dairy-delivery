# Subah

**Freshness, delivered every morning.**

Subah is a dairy-subscription platform. Consumers subscribe to milk, curd, paneer, ghee and butter and pay from a prepaid wallet. Riders deliver between 5:00 and 7:00 AM IST. Operations staff run the day from an admin panel. All three roles share **one backend and one PostgreSQL database**: when a consumer skips tomorrow, the change shows up on the rider's route and the admin demand sheet immediately.

| App | Path | Stack |
| --- | --- | --- |
| Consumer + Rider app | `mobile_app/` | Flutter, GetX, Dio, sqflite (offline queue), Razorpay Flutter SDK |
| Admin panel | `web_panel/` | React 19, TypeScript, Vite, Tailwind v4, TanStack Query, Axios, Recharts |
| API | `backend/` | Node 20, Express, TypeScript, Prisma 6, Zod, JWT, Vitest |
| Database | — | PostgreSQL 16 (timestamps in UTC, business dates in `Asia/Kolkata`) |

> **Hosting status:** the backend and admin panel are **not deployed yet**. No hosted URLs or APK download link are listed here because none have been verified. See [Deployment](#deployment) and [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md).

| Link | Status |
| --- | --- |
| Hosted API | _pending deployment_ |
| Hosted admin panel | _pending deployment_ (local: http://localhost:5173) |
| Android APK | _pending (built after the API is hosted)_ |
| Test accounts | [docs/TEST_CREDENTIALS.md](docs/TEST_CREDENTIALS.md) |

---

## Architecture overview

```
 Flutter (consumer/rider) ─┐
                           ├──► Express API (/api) ──► Prisma ──► PostgreSQL
 React admin panel ────────┘          │
                                      └── 1-min scheduler: freeze manifest at cutoff, apply 7 AM lockout
```

- **Modules** (`backend/src/modules/*`): auth, catalog, subscriptions, deliveries, wallet, payments, offers, streaks, rider, consumer, admin and settings. Each module separates routes (Zod-validated) from service code. Every multi-record change runs inside a Prisma transaction.
- **Response format:** successful responses are `{ success: true, data }`. Errors are `{ success: false, code, message, details? }`.
- **Delivery manifest:** the `Delivery` rows for a date are created from active subscriptions, skips, pauses and add-ons by the pure function `planner.ts`. Until cutoff, every consumer change re-syncs that date. At cutoff, `DeliveryManifest.frozenAt` locks the date. The rider route, the admin demand sheet and the consumer calendar all read the same rows.
- **Wallet:** an append-only ledger (database triggers reject UPDATE/DELETE). Each entry locks the wallet row (`SELECT … FOR UPDATE`) and carries a unique idempotency key, e.g. `delivery:<id>`, `payment:<id>` or `offer-bonus:<paymentId>`. Balances are only ever computed on the server.
- **Time:** every business rule takes `now` as a parameter and works in IST (`utils/time.ts`), so the tests are deterministic.

More detail: [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE_SCHEMA.md) · [API](docs/API_DOCUMENTATION.md) · [Design system](docs/DESIGN_SYSTEM.md).

---

## Local development setup

Prerequisites: Node 20+, PostgreSQL 16 (local or `docker compose up -d postgres`), and Flutter stable (Dart ^3.13).

```bash
# 1. Backend  → http://localhost:5001
cd backend
cp .env.example .env          # edit DATABASE_URL / secrets if needed
npm install
npx prisma migrate dev        # applies all migrations, generates the client
npm run seed:demo             # demo data (see below)
npm run dev                   # or: npm run build && npm start

# 2. Admin panel  → http://localhost:5173
cd ../web_panel
cp .env.example .env          # VITE_API_BASE_URL=http://localhost:5001/api
npm install && npm run dev

# 3. Mobile app
cd ../mobile_app
flutter pub get
flutter run                                   # debug: Android emulator → 10.0.2.2:5001 by default
flutter run --dart-define=API_BASE_URL=https://<your-api>/api   # any other backend
# Release builds have NO default URL: API_BASE_URL is required (see Deployment).
```

### Environment configuration (`backend/.env`)

| Variable | Purpose |
| --- | --- |
| `PORT` | API port. Default `5001`. |
| `DATABASE_URL` | PostgreSQL connection string (`subah_db`). |
| `CORS_ORIGIN` | Comma-separated list of allowed admin origins. |
| `APP_TIMEZONE` | Must be `Asia/Kolkata`. |
| `JWT_SECRET`, `SHIFT_TOKEN_SECRET` | Sign access tokens and rider shift tokens. Use long random values outside local dev. |
| `ACCESS_TOKEN_TTL_MINUTES`, `REFRESH_TOKEN_TTL_DAYS` | Session lifetimes. |
| `MOCK_OTP` | Fixed OTP. Default `123456`. No SMS is ever sent. |
| `OFFLINE_SYNC_GRACE_MINUTES` | How long after lockout queued rider actions are still accepted. Default `180`. |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Razorpay **test-mode** keys. If empty, recharge is disabled and reports "not configured". |
| `ENABLE_JOBS` | Runs the 1-minute cutoff/lockout scheduler. |
| `SEED_ADMIN_PASSWORD`, `SEED_CUTOFF`, `SEED_LOCKOUT` | Seed only: admin panel password (default is the documented demo password), and demo cutoff/lockout times. |

Admin panel (`web_panel/.env`): `VITE_API_BASE_URL` (required for production builds; only the dev server falls back to `http://localhost:5001/api`).

Business settings (cutoff 20:00, lockout 07:00, low-balance threshold) are stored in the database and edited from **Admin → Settings**, not from environment variables.

### Database migrations

```bash
npx prisma migrate dev       # development
npx prisma migrate deploy    # CI / production (the Docker image runs this on start)
```

The migrations include hand-written CHECK constraints, partial unique indexes and append-only triggers on the ledgers. Don't use `prisma db push`, because it skips them.

### Seed data

`npm run prisma:seed` uses the real business times (cutoff 20:00, lockout 07:00). `npm run seed:demo` sets the cutoff **and** the rider lockout to 23:30, so the whole flow can be demonstrated during the day or evening. Reset them in Admin → Settings. Run the demo seed *before* the cutoff it sets: once tomorrow's orders are frozen, they stay frozen even if the cutoff is moved later. Both seeds **truncate all tables**; the credentials are fixed, so re-seeding never changes them. They create:

- 6 products, 20 customers on 2 routes, 2 riders with today's and tomorrow's assignments, and 1 admin.
- 8 days of delivered history charged through the real ledger code, which produces streaks and a 7-day milestone reward.
- Offers `RECHARGE100` (₹100 bonus on a ₹2,000+ recharge, once per customer), `CASHBACK5` (5% on ₹1,000+, capped at ₹150, 3 uses) and `MILK7AT1` (₹1 milk for the first 7 deliveries, new customers only).

### Tests

```bash
cd backend && npm test      # Vitest, uses a separate `subah_test` database (created automatically from DATABASE_URL)
```

There are 70 tests across 10 files:
- Unit tests: cutoff (including frozen manifests), planner, offers, offline evidence, and lockout/streak.
- Integration tests: wallet deductions and duplicate prevention, offline sync including the 6:55 → 7:20 case, Razorpay signature/duplicate/offer credit/failed/cancelled/webhook, the cutoff confirmation flow, and auth (admin password login, role guards, logout).

The web panel is checked with `npm run lint && npm run build`. The mobile app is checked with `flutter analyze && flutter test`.

`scripts/verify_demo_flow.py` runs the main assessment flow against a running API: skip → rider route → demand, post-cutoff confirmation, offline sync, lockout, no charge for missed stops, and the Razorpay configuration. It changes data, so re-seed afterwards.

---

## Mock OTP and demo credentials

**Mock OTP for every phone login: `123456`.** No SMS is sent. Unknown numbers are signed up as new consumers. All data is fictional.

| Role | Account state | Login | Password / OTP |
| --- | --- | --- | --- |
| Consumer | Priya Sharma: 2 active subscriptions, wallet balance, 8-day streak, 7+ days of history | `+919800000001` (or `9800000001`) | OTP `123456` |
| Consumer | New account, no subscription or address | `+919800000099` | OTP `123456` |
| Rider | Ravi Kumar: route R1, 10 stops today and tomorrow | `+919000000101` | OTP `123456` |
| Admin | Full access, admin panel | `admin@subah.test` | Password `SubahDemo@2026` (or phone `+919000000001` + OTP `123456`) |

More detail, including what each account shows, how they were verified, and the second rider: [docs/TEST_CREDENTIALS.md](docs/TEST_CREDENTIALS.md). These accounts exist after seeding. A hosted database needs the same seed command, and should be given its own `SEED_ADMIN_PASSWORD`.

---

## Razorpay test-mode setup

**Status:** the integration is complete and covered by tests, but it hasn't been run against Razorpay, because no test keys are configured. With no keys, `GET /api/health` reports `"payments":"not-configured"` and the app's Add money screen explains that recharge is unavailable.

1. Sign up at https://dashboard.razorpay.com. Test mode needs no KYC. Switch the toggle at the top to **Test Mode**, then go to *Account & Settings → API Keys → Generate Test Key*. The key id starts with `rzp_test_`. Never use `rzp_live_` keys.
2. Put `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `backend/.env` (git-ignored), or in the host's secret store. **Never commit them, or paste them into chats or issues.** Restart the API. The app only ever receives the key id, from `GET /api/payments/config`.
3. Optional: add a webhook for `payment.captured` / `payment.failed` pointing at `https://<api>/api/payments/webhook`, and set `RAZORPAY_WEBHOOK_SECRET`.
4. In the app, go to Wallet → Add money and enter ≥ ₹1,000 to trigger `RECHARGE100`. Pay with test card `4111 1111 1111 1111` (any future expiry and CVV) or UPI `success@razorpay`.

The payment flow works like this:
- The server creates the order and fixes the amount.
- The client returns `razorpay_order_id|payment_id|signature`.
- The server verifies the HMAC-SHA256 with a constant-time compare, then credits the wallet and the offer bonus in one transaction under the idempotency keys `payment:<id>` and `offer-bonus:<id>`.
- The verify call and the webhook can both arrive, in either order, any number of times. The wallet is credited exactly once.
- If the customer closes checkout, the payment is recorded as `CANCELLED` (no streak effect). A real failure is recorded as `FAILED` (it breaks that day's streak). Neither credits anything, and a later signed capture of the same order still credits exactly once.

---

## Deployment

The repository includes:
- `backend/Dockerfile`: builds the API and runs `prisma migrate deploy` on start.
- `render.yaml`: a Render Blueprint with the API and a managed Postgres. JWT and shift secrets are generated by Render; the Razorpay keys and CORS origin are entered in the dashboard.
- `web_panel/vercel.json` and `public/_redirects`: SPA rewrites for Vercel or Netlify.
- `.github/workflows/ci.yml`: backend tests, web lint/build, and Flutter analyze/test.

Verified locally: the Docker image builds. Against a fresh Postgres it applied all migrations, started in production mode, passed the health check, seeded, accepted the admin login, and enforced CORS.

Steps:
1. **Database + API:** on Render, create a *New → Blueprint* from this repository. When the service is live, open its shell and run `SEED_ADMIN_PASSWORD='<choose one>' npx tsx prisma/seed.ts`. Check `GET https://<api>/api/health`. It should report `"database":"connected"`.
2. **Admin panel:** import the repo into Vercel with root `web_panel/` and set `VITE_API_BASE_URL=https://<api>/api`. Then add the Vercel URL to the API's `CORS_ORIGIN`.
3. **APK:** `cd mobile_app && flutter build apk --release --dart-define=API_BASE_URL=https://<api>/api`. Upload `build/app/outputs/flutter-apk/app-release.apk` to a GitHub Release. Release builds without `API_BASE_URL` show a configuration error instead of calling localhost.

Full checklist: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Business questions

**1. "Skip tomorrow" at 8:05 PM.**
The server decides; the phone's clock is never used. At 8:05 PM tomorrow's manifest is already frozen and packing has started. The API returns `409 CUTOFF_PASSED` with `effectiveDate` set to the day after tomorrow. The app then asks: "Orders for tomorrow are locked. Skip *Thursday, 10 December* instead?" The skip is applied only if the customer confirms; the client resends the request with `confirmEffectiveDate`. If the dates don't match, the server rejects the request rather than silently applying it to the wrong day. Tomorrow's milk is still delivered and charged. This is honest, because the dairy has already bought and packed for that order, and the customer is never surprised by which day was skipped. The same contract covers quantity changes, pauses and add-ons.

**2. Rider marks Not delivered.**
The rider must pick a reason: customer unavailable, gate locked or address not found. A Not Delivered stop is **never charged**, because charges are posted only when a stop is marked Delivered, under the key `delivery:<id>`. The status history records who marked it, when and why. Stops left open at 7 AM become `MISSED_DELIVERY_WINDOW`; those are our fault, are not charged, and don't break the customer's streak. Customer-side failures do break the streak.
Not yet built: returning unsold milk to stock. In practice the rider brings it back, and a return count per route would let ops resell it to the next route or a café partner. Push or SMS notifications ("we couldn't reach you, tap to reschedule") are also not built. Today the consumer sees the reason in the app's calendar.

**3. Offline Delivered at 6:55, synced at 7:20.**
1. When the rider starts a shift online, the server issues a signed shift token recording the server time and the device's clock at that moment.
2. Each offline action stores the device time plus a client mutation id.
3. On sync, the server estimates the real time as `issuedAt + (deviceRecordedAt − deviceClockAtIssue)`. Shifting the device clock cannot move that estimate, because the offset is measured relative to the server.
4. The server accepts the action if that time is before 7:00, the token is valid for the rider and route, and the sync arrives within the 180-minute grace window. A verified action can overturn an automatic missed-window failure.
5. Duplicate mutation ids are no-ops; rejections show the rider a reason.

Assumption: changing the clock *between* shift start and the action isn't detected; the grace window, GPS proof and audit trail limit this.

**4. Better demand estimate.**
The subscription sum, after skips and pauses, is the baseline. On top of that I would add:
- New sign-ups between now and cutoff, projected from the last two weeks' sign-up rate for that weekday.
- Customers whose wallets will fail their next charge: forecast them out, or require a top-up.
- Historical failure rates per route, and add-on uptake per weekday.
- A festival calendar maintained by admins. Diwali raises paneer and ghee demand; Navratri lowers some items.
- Weather and holidays. Vacation pauses are already explicit, so they're exact.
- A small safety stock per product, sized from forecast error.

The demand sheet already separates subscription units from add-on units, so these adjustments can be shown and audited separately.

**5. Biggest wastage reducer.**
The **hard 8 PM cutoff with a frozen manifest**. Procurement uses exactly what will be delivered: the frozen demand sheet, after skips, pauses and add-ons. The sheet can't drift after packing starts. Skip-tomorrow being one tap is the other half: customers report absences *before* milk is bought, rather than leaving it at a locked door. Not Delivered reasons add a feedback loop: repeated "gate locked" stops point to customers who should be paused.

**6. Top admin metric.**
**Tomorrow's locked units vs. packed units**, shown next to today's **on-time delivery rate**. The dashboard shows both today. If I had to pick one: the on-time delivery rate (delivered ÷ scheduled before 7 AM). It captures rider performance, route design, address quality and customer trust in a single number, and it's the promise in the tagline. A falling rate is the earliest signal of churn and of wastage. Revenue and active subscriptions lag behind it.

**7. Retention mechanic and abuse.**
**Delivery streaks with one-time milestone wallet credits**: ₹25 at 7 days, ₹100 at 30 and ₹300 at 90. The rewards are wallet credit, so they can only be spent on more deliveries. Skips and vacation pauses are neutral, so loyal customers aren't punished for travelling. Failures that are our fault (missed window) are also neutral.
Abuse controls:
- Each milestone is awarded once per customer, ever, enforced by a unique idempotency key.
- Only charged deliveries count, so the customer has to pay to earn.
- A failed payment that day breaks the streak.
- Reward credits are ledger entries the admin can audit.
- `MILK7AT1` is limited to new customers. Recharge offers have per-customer limits and minimum amounts and are applied on the server.
- Phone OTP plus one account per phone limits multi-accounting. A production system would add device fingerprinting.

**8. What I cut and the next week.**
See [Features deliberately cut](#features-deliberately-cut) and [Roadmap](#next-one-week-roadmap). In short, I cut push/SMS notifications, real SMS OTP, map-based route optimisation, inventory/returns, refunds and iOS release work. I chose correct money and time rules over breadth.

---

## Features deliberately cut

| Cut | Why / trade-off |
| --- | --- |
| Real SMS OTP | Excluded by the assignment. The mock OTP lives behind one function, so a provider can be dropped in. |
| Push and SMS notifications | Needs FCM setup and templates. The consumer sees statuses and reasons in the app instead. |
| Route optimisation and maps | Stops use a fixed sequence that admins can reorder. Navigation opens Google Maps through a deep link. |
| Inventory, returns and wastage tracking | Out of scope. The demand sheet covers procurement. |
| Refunds and withdrawals to bank | The wallet supports admin adjustments with a reason, which covers goodwill credits. |
| Negative-balance collections | The wallet may go negative for a delivery that was already packed (the dairy has paid for it). New orders are not blocked automatically. Low-balance alerts appear on Home. |
| iOS build and store release | Android APK only. |
| Multi-city, multi-tenant, admin RBAC tiers | There is a single admin role. |

## Known limitations

- **Not hosted yet.** Deployment is blocked on hosting-account access. The Docker image is built and verified locally; the Render and Vercel configs are untested until deployed.
- **Razorpay is untested end-to-end** with real test keys, because none were available. Signature verification, idempotency, offer crediting and failed/cancelled handling are covered by integration tests that use a test secret.
- The admin password-login rate limit is held in memory (per instance), and there is no password-change UI. The admin password is set at seed time.
- Proof photos are stored in Postgres (`bytea`), which is fine for a demo. In production they belong in object storage.
- The offline shift token assumes the device clock isn't changed mid-shift (see Q3).
- The scheduler runs inside the API process. With more than one instance it should move to a single worker or a DB-locked job.
- No end-to-end UI test automation. Flows were verified manually on an Android emulator.

## Next one-week roadmap

1. Deploy (Render + Vercel), publish the APK and record the demo video. Run the Razorpay flow with real test keys.
2. FCM push for low balance, Not Delivered with a reason, and cutoff reminders at 7:30 PM.
3. Rider returns count and an admin wastage report per route and product.
4. Demand forecast adjustments: festival calendar, sign-up trend and safety stock (Q4).
5. Move proof photos to S3/R2 and move the scheduler to a dedicated worker.
6. Playwright tests for the admin panel and Flutter integration tests for the skip → rider → demand loop.
7. Admin audit log UI and per-admin roles.

---

## AI tool usage disclosure

This project was built with substantial help from **Claude Code (Anthropic, Claude Opus)**, used as a pair programmer for the schema, backend services, tests, the Flutter and React screens, and documentation. All business rules (cutoff, lockout, offline verification, ledger idempotency, streak semantics) were specified and reviewed by hand, and are covered by automated tests that were actually run. Manual flows were exercised on an Android emulator against the local backend. Commits that were AI-assisted carry a `Co-Authored-By` trailer.

## Further documentation

- [Development setup](docs/DEVELOPMENT_SETUP.md) · [Architecture](docs/ARCHITECTURE.md) · [Database schema](docs/DATABASE_SCHEMA.md)
- [API](docs/API_DOCUMENTATION.md) · [Deployment](docs/DEPLOYMENT.md) · [Development progress](DEVELOPMENT_PROGRESS.md)
- [Test credentials](docs/TEST_CREDENTIALS.md) · [Final completion checklist](docs/FINAL_COMPLETION_CHECKLIST.md) · [Submission checklist](docs/SUBMISSION_CHECKLIST.md)
