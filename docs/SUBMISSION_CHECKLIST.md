# Submission checklist

Every item the assignment asks for, with its current state. Update the **Link / proof** column only after you've verified the item yourself.

| # | Required item | State | Link / proof | How to finish |
| --- | --- | --- | --- | --- |
| 1 | Public GitHub repository | ⏳ Local commits not pushed | `https://github.com/anushkagupta65/subah-dairy-delivery` (remote configured; visibility unverified) | `git push origin main` (no force), then confirm the repo is **public** |
| 2 | Hosted backend reachable online | ⛔ Not deployed | — | `docs/DEPLOYMENT.md` §1; verify `/api/health` |
| 3 | Hosted admin panel URL | ⛔ Not deployed | — | §2; verify login with `admin@subah.test` |
| 4 | Working consumer application | ✅ Locally (emulator) | — | Works against the hosted API once 2 is done |
| 5 | Android APK download link | ⛔ Needs the hosted API URL | — | §3; build with `API_BASE_URL`, upload to GitHub Releases, test on a phone |
| 6 | Demo credentials for all roles | ✅ | [TEST_CREDENTIALS.md](TEST_CREDENTIALS.md) | If you seed the host with your own `SEED_ADMIN_PASSWORD`, give that password to reviewers |
| 7 | README with the required sections | ✅ | [README.md](../README.md) | Add hosted URLs and the APK link after verifying them |
| 8 | 8 business answers, ≤150 words each | ✅ | README › Business questions | — |
| 9 | Deliberately cut features, roadmap, AI disclosure | ✅ | README | — |
| 10 | Mock OTP documented | ✅ | `123456` | — |
| 11 | Razorpay test-mode recharge demo | ⛔ No test keys | Logic covered by integration tests | `docs/DEPLOYMENT.md` §4 |
| 12 | Automated tests | ✅ | Backend 70/70, Flutter 8/8, web lint+build | — |
| 13 | Meaningful incremental commits, no secrets | ✅ | `git log`; secret scan clean | — |
| 14 | `DEVELOPMENT_PROGRESS.md` up to date | ✅ | [DEVELOPMENT_PROGRESS.md](../DEVELOPMENT_PROGRESS.md) | — |
| 15 | 3–5 minute screen recording | ⛔ After hosting | — | Script below |
| 16 | Links working ≥ 14 days after submission | ⏳ | — | Check the hosting plans' limits (free Render Postgres expires); ping the API before reviews |

## Demo recording script (3–5 min)

1. **Admin (30 s):** sign in to the admin panel. Show the dashboard, then *Tomorrow's demand*, and note the units for Toned Milk.
2. **Consumer (60 s):** log in as `+919800000001` / `123456`. Show the active subscription, wallet and streak. Tap **Skip tomorrow** (before the cutoff).
3. **Rider (45 s):** log in as `+919000000101` / `123456` → *Tomorrow*. Priya's stop is gone and the load summary has dropped.
4. **Admin (20 s):** refresh the demand sheet. The quantity is reduced.
5. **Cutoff (30 s):** in Settings, explain the cutoff. After it, a skip shows "Will apply to …" and asks for confirmation.
6. **Rider offline (45 s):** turn on airplane mode, mark a stop Delivered (it's queued), turn airplane mode off, and show it synced.
7. **Recharge (45 s, once keys exist):** Wallet → Add money ₹2,000 with `RECHARGE100` → test card → statement shows +₹2,000 and +₹100.

Seed with `npm run seed:demo` (cutoff and lockout 23:30) **before** recording, and before 23:30 IST, so tomorrow is still editable and today's route is open.
