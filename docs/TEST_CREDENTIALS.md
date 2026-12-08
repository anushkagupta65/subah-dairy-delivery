# Test credentials

All accounts and data are **fictional** and are created by the seed script (`backend/prisma/seed.ts`). No SMS is ever sent; every phone login uses the **mock OTP `123456`** (`MOCK_OTP`). Phone numbers can be typed with or without `+91`.

The seed truncates and recreates all data with the same phone numbers, email and password, so **these credentials stay the same every time you re-seed**.

## Admin (admin panel)

| | |
| --- | --- |
| URL (local) | http://localhost:5173 |
| Email | `admin@subah.test` |
| Password | `SubahDemo@2026` |
| Alternative | Phone `+919000000001` with OTP `123456` (the "Sign in with phone OTP" link) |
| Role | `ADMIN` |

The password is the documented demo default. To use a different one, set `SEED_ADMIN_PASSWORD` when seeding (`SEED_ADMIN_PASSWORD='…' npm run seed:demo`). **Do this for any internet-reachable deployment** and share the password out of band. Email/password login works only for ADMIN accounts: a consumer or rider who had a password would still get "Incorrect email or password".

## Consumer (mobile app)

| Account | Login | OTP | What it shows |
| --- | --- | --- | --- |
| Priya Sharma (demo account) | `+919800000001` | `123456` | 2 active daily subscriptions (Toned Milk ×2, Fresh Curd ×1), positive wallet balance (₹717 right after seeding), an 8-day streak with the 7-day milestone reward earned, 8 days of delivered history, and a ledger statement of about 10 entries |
| New consumer | `+919800000099` | `123456` | Fresh account: no address, no subscription, zero balance (onboarding flow) |
| Other customers | `+919800000002` … `+919800000020` | `123456` | Seeded customers on routes R1/R2 |

## Rider (mobile app)

| Account | Login | OTP | What it shows |
| --- | --- | --- | --- |
| Ravi Kumar (demo account) | `+919000000101` | `123456` | Route **R1**, 10 stops today and tomorrow, with a load summary |
| Suresh | `+919000000102` | `123456` | Route **R2** |

With `npm run prisma:seed` the rider lockout is the real 07:00 IST, so today's stops are already closed outside 05:00–07:00. For a daytime demo use `npm run seed:demo`, which sets the cutoff and lockout to 23:30.

## How these were verified (2026-12-08, local API on :5001, after `npm run seed:demo`)

| Check | Result |
| --- | --- |
| Admin email/password login (`POST /api/auth/admin/login`) | 200, role ADMIN |
| Admin phone + OTP login | 200, role ADMIN |
| Admin modules: dashboard, demand, deliveries, products, customers, riders, routes, offers, settings | all 200 |
| Consumer `+919800000001` login | 200, CONSUMER "Priya Sharma". Home: wallet 717, streak 8, 5 recent deliveries, 2 active subscriptions, 10 ledger entries |
| Rider `+919000000101` login | 200, RIDER "Ravi Kumar". Today: route R1, 10 stops |
| Role guards | consumer → admin 403, rider → consumer 403, consumer → rider 403, no token → admin 401 |
| Same checks in the production Docker image against a fresh Postgres | admin password login 200 |

Automated coverage: `backend/tests/integration/auth.test.ts` (admin login success/failure/rate limit, role guards, logout revocation).

The admin panel's sign-in form itself wasn't exercised in a browser during this pass; the API it calls was verified as shown above.
