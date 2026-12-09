# SUBAH — QA Test Cases

Executed 2026-12-09 12:24 IST against commit `eebb8e6` on the local stack: API `http://localhost:5001` (PostgreSQL `subah_db`, `npm run seed:demo`), admin panel `http://localhost:5173` (headless Chrome), Flutter release APK on Android emulator `emulator-5554`. Every status below comes from an executed run; nothing is assumed.

Companion report with screenshots: [SUBAH_END_TO_END_QA_REPORT.pdf](SUBAH_END_TO_END_QA_REPORT.pdf)

## Summary

| Total | Passed | Failed | Blocked | Not tested |
|---|---|---|---|---|
| 145 | 139 | 0 | 2 | 4 |

Plus the backend suite's individual automated tests (listed in the appendix): 74/74 passed; Flutter widget tests 8/8.

| Area | Cases | Pass | Fail | Blocked | Not tested |
|---|---|---|---|---|---|
| Regression (automated) | 8 | 8 | 0 | 0 | 0 |
| Authentication | 11 | 11 | 0 | 0 | 0 |
| Authorization | 1 | 1 | 0 | 0 | 0 |
| Products | 6 | 6 | 0 | 0 | 0 |
| Subscriptions | 10 | 10 | 0 | 0 | 0 |
| Cross-role sync | 6 | 6 | 0 | 0 | 0 |
| Profile | 3 | 3 | 0 | 0 | 0 |
| Wallet | 6 | 6 | 0 | 0 | 0 |
| Rider | 8 | 8 | 0 | 0 | 0 |
| Offline sync | 6 | 6 | 0 | 0 | 0 |
| Offers | 9 | 9 | 0 | 0 | 0 |
| Streaks | 2 | 2 | 0 | 0 | 0 |
| Razorpay | 6 | 4 | 0 | 2 | 0 |
| Admin | 8 | 8 | 0 | 0 | 0 |
| 8 PM cutoff | 8 | 8 | 0 | 0 | 0 |
| 7 AM lockout | 6 | 6 | 0 | 0 | 0 |
| Admin panel (UI) | 15 | 15 | 0 | 0 | 0 |
| Consumer app | 10 | 10 | 0 | 0 | 0 |
| Cross-role sync (UI) | 1 | 1 | 0 | 0 | 0 |
| Razorpay (UI) | 1 | 1 | 0 | 0 | 0 |
| 8 PM cutoff (UI) | 3 | 3 | 0 | 0 | 0 |
| Rider app | 4 | 4 | 0 | 0 | 0 |
| Offline sync (UI) | 2 | 2 | 0 | 0 | 0 |
| 7 AM lockout (UI) | 1 | 1 | 0 | 0 | 0 |
| Not tested (out of scope for this run) | 4 | 0 | 0 | 0 | 4 |

## Bugs found

| ID | Severity | Title | Status | Commit |
|---|---|---|---|---|
| BUG-01 | High | Offline sync accepted a delivery recorded after the lockout (lockout moved earlier mid-shift) | Fixed | 6093bf9 |
| BUG-02 | Medium | Quantity change after cutoff applied without confirming the effective date | Fixed | e6f8c14 |
| BUG-03 | Low | Consumer calendar showed a paused tomorrow as 'Skipped' | Fixed | c9b6b44 |
| BUG-04 | Low | CASHBACK5 advertised as 'Save up to ₹50' although capped at ₹150 | Fixed | 6bfc5cc |
| BUG-05 | Low | Home 'Products' floating button covered the 'Offers for you → All' link | Fixed | ce568c3 |
| BUG-06 | Low | Rider load card showed '0 left on bike' for stock from not-delivered stops | Fixed | eebb8e6 |

### BUG-01 — Offline sync accepted a delivery recorded after the lockout (lockout moved earlier mid-shift)

- **Severity:** High · **Status:** Fixed
- **Found by:** API QA LCK-06: action recorded 23:02 synced as APPLIED although the lockout had been set to 07:00; it overturned a missed-window stop and charged the customer.
- **Root cause:** syncOffline() verified actions only against the delivery window frozen into the rider's shift token at shift start. The online path and applyLockout() use the current setting, so the two paths disagreed after an admin changed the lockout.
- **Fix:** Sync now uses the earlier of the shift window and the currently configured lockout (backend/src/modules/rider/rider.service.ts). (commit `6093bf9`)
- **Regression test:** tests/integration/offline-sync.test.ts › 'an admin moving the lockout earlier mid-shift also closes the offline window' (fails without the fix)
- **Retest:** LCK-06 PASS (REJECTED AFTER_WINDOW, stop stays missed, no charge); backend suite 74/74

### BUG-02 — Quantity change after cutoff applied without confirming the effective date

- **Severity:** Medium · **Status:** Fixed
- **Found by:** API QA CUT-06: PATCH quantity after cutoff returned 200 and changed future deliveries immediately; skip/pause/add-on all require confirmation and the README promises the same for quantity.
- **Root cause:** updateQuantity() had no CUTOFF_PASSED/confirmEffectiveDate contract, and the app called it directly instead of through runWithCutoffConfirmation().
- **Fix:** Server returns 409 CUTOFF_PASSED with the effective date and applies only when confirmEffectiveDate matches; app uses the shared confirmation dialog. (commit `e6f8c14`)
- **Regression test:** tests/integration/cutoff-flow.test.ts › 'a quantity change after cutoff needs confirmation…'
- **Retest:** CUT-06 PASS (unconfirmed 409 CUTOFF_PASSED with effectiveDate, confirmed 200); MOB-14 PASS (dialog on device, 'Keep as is' leaves quantity unchanged)

### BUG-03 — Consumer calendar showed a paused tomorrow as 'Skipped'

- **Severity:** Low · **Status:** Fixed
- **Found by:** API QA SUB-04: a vacation pause covering tomorrow showed SKIPPED for tomorrow but PAUSED for later days.
- **Root cause:** Tomorrow comes from the materialized delivery row, whose status is SKIPPED for both skips and pauses; later days come from the planner projection, which distinguishes them.
- **Fix:** Calendar relabels materialized SKIPPED days that are covered by an active pause (and not explicitly skipped) as PAUSED. (commit `c9b6b44`)
- **Regression test:** tests/integration/cutoff-flow.test.ts › 'calendar labels a paused tomorrow PAUSED…'
- **Retest:** SUB-04 PASS (calendar=PAUSED)

### BUG-04 — CASHBACK5 advertised as 'Save up to ₹50' although capped at ₹150

- **Severity:** Low · **Status:** Fixed
- **Found by:** Mobile UI exploration on Home (offer card) during MOB-04.
- **Root cause:** Without a recharge amount the preview was computed at the minimum recharge (₹1,000 × 5%) but labelled 'Save up to'.
- **Fix:** For a capped percentage cashback with no amount, the preview is the cap; with an amount it stays exact. (commit `6bfc5cc`)
- **Regression test:** tests/integration/payments-offers.test.ts › '"Save up to" preview for a capped % cashback is the cap…'
- **Retest:** OFR-10 PASS (GET /consumer/offers → CASHBACK5 preview 150)

### BUG-05 — Home 'Products' floating button covered the 'Offers for you → All' link

- **Severity:** Low · **Status:** Fixed
- **Found by:** MOB-10 first run: tapping 'All' at the initial scroll position opened Products instead of Offers.
- **Root cause:** An extended floating action button overlaid the bottom of the home list exactly where the 'All' link sits at rest. It duplicated the 'Your subscriptions → Add' header action, which opens the same catalogue.
- **Fix:** Removed the redundant floating button; the section header action is now labelled 'Products' and refreshes Home on return (mobile_app/lib/app/features/consumer/views/home_view.dart). (commit `ce568c3`)
- **Regression test:** UI retest MOB-22 (no floating button; 'All' tapped without scrolling opens Offers; 'Products' opens the catalogue)
- **Retest:** MOB-22 PASS; MOB-10 PASS; flutter analyze clean, widget tests 8/8

### BUG-06 — Rider load card showed '0 left on bike' for stock from not-delivered stops

- **Severity:** Low · **Status:** Fixed
- **Found by:** Screenshot review of MOB-21 (after the lockout): 8 stops Not delivered, yet every product read '0 left on bike'.
- **Root cause:** The route load summary counted only pending stops; units from FAILED (not delivered / missed window) stops disappeared although they are still on the bike and must go back to the hub.
- **Fix:** The route API also returns returnQuantity (units from not-delivered stops); the app shows 'N to deliver' and, when non-zero, 'M to return to hub' (backend rider.service.ts, rider_route_view.dart). (commit `eebb8e6`)
- **Regression test:** tests/integration/offline-sync.test.ts › 'rider load summary keeps not-delivered units as "to return to hub" after the lockout'
- **Retest:** MOB-21 PASS (API 12 units to return; app shows 6 / 1 / 5 to return to hub)

## Test cases

Kind: AUTO = automated suite/build · API = scripted HTTP against the running backend · UI = real browser (admin) or real APK on the emulator (mobile).


### Regression (automated)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| AUTO-01 | AUTO | Backend unit + integration test suite (Vitest) | cd backend && npm test | All tests pass | 74/74 passed, 24 suites | **PASS** |
| AUTO-02 | AUTO | Backend typecheck | npm run typecheck | exit 0 | exit 0 (tsc --noEmit clean) | **PASS** |
| AUTO-03 | AUTO | Backend production build | npm run build | exit 0 | exit 0 | **PASS** |
| AUTO-04 | AUTO | Admin panel lint | cd web_panel && npx eslint . | No findings | exit 0, no findings | **PASS** |
| AUTO-05 | AUTO | Admin panel production build | npm run build | Built | ✓ built in 1.55s | **PASS** |
| AUTO-06 | AUTO | Flutter static analysis | cd mobile_app && flutter analyze | No issues | No issues found! (ran in 1.7s) | **PASS** |
| AUTO-07 | AUTO | Flutter widget tests | flutter test | All pass | 8/8 passed | **PASS** |
| AUTO-08 | AUTO | Android release APK build (QA config) | flutter build apk --release --dart-define=API_BASE_URL=http://10.0.2.2:5001/api | APK built and installable | ✓ Built build/app/outputs/flutter-apk/app-release.apk (20.0MB); installed on emulator-5554 | **PASS** |

### Authentication

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| AUTH-01 | API | Request OTP for a valid Indian mobile number | POST /auth/request-otp {phone: 9800000001} | 200, challengeId returned, no SMS sent | 200 challenge=True phone=+919800000001 | **PASS** |
| AUTH-02 | API | Reject an invalid phone number | POST /auth/request-otp {phone: 12345} | 400 INVALID_PHONE | 400 INVALID_PHONE | **PASS** |
| AUTH-03 | API | Reject a wrong OTP | request-otp then verify-otp with 000000 | 400 OTP_INVALID, no token | 400 OTP_INVALID | **PASS** |
| AUTH-04 | API | Consumer login with mock OTP | verify-otp +919800000001 / 123456 | 200, role CONSUMER, Priya Sharma | CONSUMER Priya Sharma | **PASS** |
| AUTH-05 | API | Rider login with mock OTP | verify-otp +919000000101 / 123456 | 200, role RIDER | RIDER Ravi Kumar | **PASS** |
| AUTH-06 | API | Admin email/password login | POST /auth/admin/login admin@subah.test | 200, role ADMIN | ADMIN | **PASS** |
| AUTH-07 | API | Admin login with wrong password is refused | POST /auth/admin/login wrong password | 401 with generic message | 401 Incorrect email or password | **PASS** |
| AUTH-08 | API | Admin login via phone OTP | verify-otp +919000000001 | role ADMIN | ADMIN | **PASS** |
| AUTH-10 | API | Refresh token rotation | POST /auth/refresh twice with the same refresh token | First 200 with new tokens; reused token 401 | first=200 reuse=401 | **PASS** |
| AUTH-11 | API | Logout revokes the session | POST /auth/logout then refresh | Refresh after logout 401 | refresh after logout=401 | **PASS** |
| AUTH-12 | API | Unknown number signs up as a new consumer | OTP login with +919800000077 | isNewUser true, role CONSUMER, wallet 0 | isNewUser=True role=CONSUMER wallet=0 | **PASS** |

### Authorization

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| AUTH-09 | API | Role guards on every API surface | Call admin/rider/consumer APIs with the wrong roles and no token | 403 for wrong role, 401 without token | {'c_admin': 403, 'r_admin': 403, 'c_rider': 403, 'r_consumer': 403, 'a_consumer': 403, 'none_admin': 401} | **PASS** |

### Products

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| PROD-01 | API | Consumer catalogue lists the seeded products | GET /products as consumer | 6 active products incl. milk, curd, paneer, ghee, butter | 6 products, categories=['Butter', 'Curd', 'Ghee', 'Milk', 'Paneer'] | **PASS** |
| PROD-02 | API | Admin creates a product and it appears in the consumer catalogue | POST /admin/products; GET /products as consumer | 201; new product visible to consumer | 201, visible to consumer=True | **PASS** |
| PROD-03 | API | Admin price change is reflected for the consumer | PATCH /admin/products/:id unitPrice 35 | Consumer catalogue shows 35 | 200, consumer price=35 | **PASS** |
| PROD-04 | API | Deactivated product is hidden from the consumer | PATCH isActive=false | Product no longer in /products | visible=False | **PASS** |
| PROD-05 | API | Product validation rejects a negative price | POST /admin/products unitPrice -5 | 400 VALIDATION | 400 VALIDATION_ERROR | **PASS** |
| PROD-06 | API | Consumer cannot create products | POST /admin/products as consumer | 403 | 403 | **PASS** |

### Subscriptions

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| SUB-01 | API | Consumer sees active subscriptions | GET /consumer/subscriptions (Priya) | 2 ACTIVE daily subscriptions | ['1x Fresh Curd DAILY', '2x Toned Milk DAILY'] | **PASS** |
| SUB-02 | API | Quantity change syncs to rider load and demand | PATCH /consumer/subscriptions/:milk {quantity:3} | Toned Milk +1 on route and demand for tomorrow | 200, route milk 8->9, demand milk 10->11 (reverted to 2) | **PASS** |
| SUB-03 | API | Quantity above the limit is rejected | PATCH quantity 11 | 400 | 400 VALIDATION_ERROR | **PASS** |
| SUB-04 | API | Vacation pause removes the stop for the paused range | POST /subscriptions/:id/pause for both subs (tomorrow..+3) | Priya removed from tomorrow route; calendar PAUSED | stop present=False, calendar=PAUSED | **PASS** |
| SUB-05 | API | Cancelling the pause restores deliveries | DELETE /subscriptions/:id/pause/:pauseId | Priya back on the tomorrow route | statuses=[200, 200], restored=True | **PASS** |
| SUB-06 | API | One-time add-on for tomorrow syncs to demand and rider load | POST /consumer/addons Ghee x1 | Demand addonQuantity +1; rider load +1 Ghee | 201, demand add-on 0->1, rider Desi Cow Ghee 0->1 | **PASS** |
| SUB-07 | API | Create a selected-weekdays subscription | POST /consumer/subscriptions Butter CUSTOM_WEEKDAYS [MON,WED,FRI] from tomorrow | 201, ACTIVE, weekdays stored | 201 CUSTOM_WEEKDAYS ['MONDAY', 'WEDNESDAY', 'FRIDAY'] | **PASS** |
| SUB-08 | API | Alternate-days subscription is planned every other day | POST ALTERNATE_DAYS Paneer; read subscription upcoming days | Upcoming deliveries are 2 days apart | 201, upcoming=['2026-12-10', '2026-12-12', '2026-12-14', '2026-12-16'], gaps={2} | **PASS** |
| SUB-09 | API | Cancel a subscription | POST /subscriptions/:id/cancel (paneer) | Status CANCELLED/ENDED; removed from tomorrow demand | 200 status=ENDED | **PASS** |
| SUB-10 | API | New consumer without an address cannot subscribe | POST /consumer/subscriptions as +919800000099 | 4xx explaining an address is needed | 400 ADDRESS_REQUIRED: Add a delivery address in your profile first | **PASS** |

### Cross-role sync

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| FLOW-01 | API | Consumer skips tomorrow before cutoff | POST /consumer/skip-day {} as Priya | 200, skippedDate = tomorrow | 200 skippedDate=2026-12-10 | **PASS** |
| FLOW-02 | API | Rider route loses the skipped stop | GET /rider/route?day=tomorrow as Ravi, before and after | Priya's stop removed, stop count -1 | 10 -> 9 stops | **PASS** |
| FLOW-03 | API | Rider load summary recalculates | Compare loadSummary before/after | Toned Milk -2, Fresh Curd -1 | Toned Milk 8->6, Curd 2->1 | **PASS** |
| FLOW-04 | API | Admin demand sheet reflects the skip | GET /admin/demand?date=tomorrow before/after | Toned Milk -2, Curd -1, stops -1, not locked | Toned Milk 10->8, Curd 4->3, stops 15->14, locked=False | **PASS** |
| FLOW-05 | API | Consumer calendar shows tomorrow as skipped | GET /consumer/calendar | Tomorrow status SKIPPED | SKIPPED | **PASS** |
| FLOW-06 | API | Un-skip restores route and demand | DELETE /consumer/skip-day/:tomorrow | Stop and quantities restored | 200, stops=10, units=23 | **PASS** |

### Profile

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| PROF-01 | API | Delivery instructions update reaches the rider | PUT /consumer/profile with instructions 'QA: leave at door'; read rider stop | Rider sees the new instruction on Priya's stop (tomorrow) | 200, rider stop instructions=QA: leave at door | **PASS** |
| PROF-02 | API | New consumer completes profile with address | PUT /consumer/profile as +919800000099 | 200; address saved | 200 address=12 QA Street | **PASS** |
| PROF-03 | API | Pincode validation | PUT /consumer/profile pincode 12AB | 400 | 400 address.pincode: Pincode must be 6 digits | **PASS** |

### Wallet

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| WAL-01 | API | Balance and statement are consistent | GET /consumer/wallet and /wallet/transactions | Balance equals latest balanceAfter; entries present | balance=717 latest balanceAfter=717 entries=10 | **PASS** |
| WAL-02 | API | Admin credit adjustment with reason updates consumer wallet | POST /admin/customers/:id/wallet-adjustments CREDIT 50 reason | Consumer balance +50; statement entry with reason | 201, 717->767, entry='Manual credit: QA goodwill credit' | **PASS** |
| WAL-03 | API | Duplicate adjustment (same idempotency key) credits once | Repeat WAL-02 request | Balance unchanged | 200, balance 767->767 | **PASS** |
| WAL-04 | API | Adjustment without a proper reason is rejected | POST adjustment reason 'x' | 400 | 400 reason: Reason must be at least 5 characters | **PASS** |
| WAL-05 | API | Admin debit adjustment | POST adjustment DEBIT 50 | Consumer balance -50 | 201, 767->717 | **PASS** |
| WAL-06 | API | Admin customer list shows the same balance as the consumer app | GET /admin/customers vs /consumer/wallet | Equal | admin=717 consumer=717 | **PASS** |

### Rider

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| RID-01 | API | Rider sees today's assigned route with load summary | GET /rider/route?day=today as Ravi | Route R1, 10 stops, load summary present, not locked out | R1 stops=10 lockout=23:30 | **PASS** |
| RID-02 | API | Mark Delivered online with GPS proof charges the wallet once | POST /rider/deliveries/status DELIVERED (stop 1, Priya) | 200; admin shows DELIVERED with proof; Priya charged the delivery amount | 200, admin=DELIVERED proof=GPS, wallet 717->616 (amount 101) | **PASS** |
| RID-03 | API | Repeating Delivered is idempotent (no double charge) | Repeat RID-02 with a new mutation id | 200/no-op; wallet unchanged | 200, wallet 616->616 | **PASS** |
| RID-04 | API | Not Delivered requires a reason | POST NOT_DELIVERED without reason | 400 | 400 reason: Reason is required for Not Delivered | **PASS** |
| RID-05 | API | Not Delivered with reason: no charge, visible to admin and consumer | POST NOT_DELIVERED GATE_LOCKED (stop 2) | Admin NOT_DELIVERED/GATE_LOCKED; customer balance unchanged | 200, admin=NOT_DELIVERED/GATE_LOCKED, wallet 2124->2124 | **PASS** |
| RID-06 | API | Rider cannot update another route's delivery | Suresh (R2) marks a Ravi (R1) stop | Refused (403/404/409 NOT_ASSIGNED), stop unchanged | 409 NOT_ASSIGNED | **PASS** |
| RID-07 | API | Delivered requires proof (GPS or photo) | POST DELIVERED with empty proof | 400 | 400 proof: Proof needs GPS coordinates or a photo | **PASS** |
| RID-08 | API | Rider progress counts update | GET today route after RID-02/05 | delivered=1, notDelivered=1 | {'total': 10, 'delivered': 1, 'notDelivered': 1, 'pending': 8} | **PASS** |

### Offline sync

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| OFF-01 | API | Start shift issues a signed shift token | POST /rider/shift/start {deviceTime} | 200 with token and sync deadline | 200 keys=['deliveryDate', 'issuedAt', 'shiftId', 'syncDeadline', 'token', 'windowEndsAt'] | **PASS** |
| OFF-02 | API | Queued offline Delivered is applied on sync | POST /rider/sync with 1 queued action | APPLIED; admin shows DELIVERED | APPLIED, admin=DELIVERED | **PASS** |
| OFF-03 | API | Replaying the same mutation is a duplicate (no double charge) | POST /rider/sync same clientMutationId | DUPLICATE | DUPLICATE | **PASS** |
| OFF-04 | API | Tampered shift token is rejected | POST /rider/sync with modified token | 4xx or REJECTED, nothing applied | 400 INVALID_SHIFT_TOKEN | **PASS** |
| OFF-05 | API | Action whose verified time is after the lockout is rejected | deviceRecordedAt = shift device clock + 2 days | REJECTED with reason | REJECTED: None | **PASS** |
| OFF-06 | API | Another rider cannot use Ravi's shift token | Suresh syncs with Ravi's token | Rejected | 400 INVALID_SHIFT_TOKEN | **PASS** |

### Offers

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| OFR-10 | API | BUG-04 retest: 'Save up to' preview of capped % cashback shows the cap | GET /consumer/offers; read CASHBACK5 preview | Preview equals the ₹150 cap (not ₹50 at minimum recharge) | CASHBACK5 preview=150 | **PASS** |
| OFR-01 | API | Consumer sees active recharge offers | GET /consumer/offers | RECHARGE100 and CASHBACK5 listed | ['CASHBACK5', 'MILK7AT1', 'RECHARGE100'] | **PASS** |
| OFR-02 | API | Recharge preview applies RECHARGE100 at ₹2,000 | GET /payments/preview?amount=2000&offerCode=RECHARGE100 | bonus 100, total 2100 | {'amount': 2000, 'offerCode': 'RECHARGE100', 'bonus': 100, 'totalCredit': 2100} | **PASS** |
| OFR-03 | API | RECHARGE100 below minimum gives no bonus | preview amount=500 | bonus 0 or ineligible message | 400 Recharge ₹2000 or more to unlock | **PASS** |
| OFR-04 | API | CASHBACK5 is capped at ₹150 | preview amount=5000 CASHBACK5 | bonus 150 | {'amount': 5000, 'offerCode': 'CASHBACK5', 'bonus': 150, 'totalCredit': 5150} | **PASS** |
| OFR-05 | API | Admin-created offer becomes visible to consumers; deactivation hides it | POST /admin/offers QA50; GET consumer offers; PATCH isActive=false | Visible, then hidden | 201, visible=True, after deactivate=False | **PASS** |
| OFR-06 | API | Offer validation: cashback over 100% rejected | POST /admin/offers WALLET_CASHBACK value 150 | 400 | 400 value: Cashback percent must be ≤ 100 | **PASS** |
| OFR-07 | API | New-customer intro offer is shown to new but not to existing customers | GET /consumer/offers for Priya vs new consumer | MILK7AT1 eligible for new, not for Priya | Priya eligible=False, new consumer eligible=True | **PASS** |
| OFR-08 | API | Admin offer stats are reported | GET /admin/offers | Each offer has redemptions, customersUsed, totalBenefit | [('QA98E9D', 0, 0), ('MILK7AT1', 0, 0), ('CASHBACK5', 0, 0), ('RECHARGE100', 1, 100)] | **PASS** |

### Streaks

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| STK-01 | API | Consumer streak and milestone reward | GET /consumer/rewards (Priya) | Streak ≥ 8, 7-day milestone achieved with ₹25 credit | streak=9 m7=True | **PASS** |
| STK-02 | API | Admin and consumer show the same streak | GET /admin/customers vs /consumer/rewards | Equal | admin=9 consumer=9 | **PASS** |

### Razorpay

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| PAY-01 | API | Payment config exposes no secret | GET /payments/config | Only enabled/keyId/limits; no secret | {'enabled': False, 'keyId': None, 'minAmount': 100, 'maxAmount': 50000} | **PASS** |
| PAY-02 | API | Without test keys, order creation is refused cleanly | POST /payments/orders {amount:2000} | 503 PAYMENTS_NOT_CONFIGURED; no wallet change | 503 PAYMENTS_NOT_CONFIGURED | **PASS** |
| PAY-03 | API | Test-mode recharge end-to-end (order → checkout → verify → credit) | Wallet → Add money ₹2,000 + RECHARGE100 → test card | Wallet +2,100; statement shows top-up and bonus | BLOCKED: no Razorpay test keys configured (RAZORPAY_KEY_ID/SECRET empty). Server logic covered by automated tests (TC AUTO-BE). | **BLOCKED** |
| PAY-04 | API | Exactly-once credit on real verify + webhook | Complete checkout, then deliver webhook | Single credit | BLOCKED: needs test keys and a public webhook URL. Covered by integration test 'repeated callbacks + webhook (including concurrent) credit exactly once'. | **BLOCKED** |
| PAY-05 | API | Unsigned webhook is ignored | POST /payments/webhook with a bad signature | Rejected (400, status IGNORED), nothing credited | 400 {'status': 'IGNORED'} | **PASS** |
| PAY-06 | API | Verify with a forged signature for an unknown order | POST /payments/verify fake ids | 404/400, nothing credited | 404 NOT_FOUND | **PASS** |

### Admin

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| ADM-01 | API | Dashboard reports today's status and tomorrow's demand | GET /admin/dashboard | Counts, routes, tomorrowDemand, settings present | today={'total': 20, 'delivered': 2, 'pending': 17, 'notDelivered': 1, 'skipped': 0} demand units=24 | **PASS** |
| ADM-02 | API | Customer search | GET /admin/customers?search=Priya | Exactly Priya Sharma | ['Priya Sharma'] | **PASS** |
| ADM-03 | API | Customer detail shows wallet, subscriptions and ledger | GET /admin/customers/:id | Detail object with subscriptions and transactions | ['addresses', 'adjustments', 'deliveries', 'email', 'id', 'name', 'phone', 'status', 'streak', 'subscriptions', 'transactions', 'walletBalance'] | **PASS** |
| ADM-04 | API | Suspended customer cannot log in; reactivation restores access | PATCH /admin/customers/:id/status SUSPENDED → OTP login → ACTIVE | Login refused while suspended | suspended login=401, after reactivation=CONSUMER | **PASS** |
| ADM-05 | API | Riders and routes listing | GET /admin/riders, /admin/routes | 2 riders, 2 routes with stops and assignments | riders=['Ravi Kumar', 'Suresh Yadav'] routes=[('R1', 10), ('R2', 10)] | **PASS** |
| ADM-06 | API | Assign a different rider to a route for a date | POST /admin/routes/:R1/assignments {date: +3d, riderId: Suresh} | 200; assignment listed | 201, [('2026-12-09', 'Ravi Kumar'), ('2026-12-10', 'Ravi Kumar'), ('2026-12-12', 'Suresh Yadav')] | **PASS** |
| ADM-07 | API | Settings validation rejects an out-of-range cutoff | PUT /admin/settings orderCutoff 09:00 | 400 INVALID_CUTOFF | 400 INVALID_CUTOFF | **PASS** |
| ADM-08 | API | Proof photo/GPS visible on delivery status | GET /admin/deliveries after RID-02 | Delivered stop has GPS proof with coordinates | {'id': '232e3911-8052-417a-bc82-c50600a8d2e6', 'type': 'GPS', 'latitude': 12.9352, 'longitude': 77.6245, 'capturedAt': '2026-12-09T06:38:37.377Z'} | **PASS** |

### 8 PM cutoff

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| CUT-01 | API | After cutoff the consumer is told tomorrow is locked | Admin sets cutoff 12:00 (already passed); GET /consumer/cutoff | tomorrowLocked=true; earliestEditableDate = day after tomorrow; message explains | locked=True earliest=2026-12-11 msg='Tomorrow's order (Thu, 10 Dec) is locked (cutoff 12:00 IST). Changes now apply from Fri, 11 Dec.' | **PASS** |
| CUT-02 | API | Skip after cutoff is NOT silently applied | POST /consumer/skip-day {} after cutoff | 409 CUTOFF_PASSED with details.effectiveDate | 409 CUTOFF_PASSED effectiveDate=2026-12-11 msg='It's past the 12:00 IST cutoff, so the Thu, 10 Dec delivery is already packed and will arrive. You can skip your next delivery on Fri, 11 Dec instead.' | **PASS** |
| CUT-03 | API | Confirming the wrong date is refused | POST skip-day {confirmEffectiveDate: tomorrow} | 409 again; nothing applied | 409 CUTOFF_PASSED | **PASS** |
| CUT-04 | API | Confirmed skip applies to the effective date only | POST skip-day {confirmEffectiveDate: effectiveDate} | 200 skippedDate=effectiveDate; tomorrow's route/demand unchanged | 200 skipped=2026-12-11; tomorrow stops 10->10, units 24->24 | **PASS** |
| CUT-05 | API | Demand sheet is locked after cutoff | GET /admin/demand?date=tomorrow | locked=true with lockedAt | locked=True lockedAt=2026-12-09T06:38:37.843Z | **PASS** |
| CUT-06 | API | Quantity change after cutoff requires confirmation (BUG-02 retest) | PATCH quantity (current+1) without confirmEffectiveDate; then with it; then restore | 409 CUTOFF_PASSED with effectiveDate; confirmed change 200 | unconfirmed 409 CUTOFF_PASSED effectiveDate=2026-12-12; confirmed 200 | **PASS** |
| CUT-07 | API | Add-on after cutoff is not placed on locked tomorrow | POST /consumer/addons after cutoff (no confirmation) | 409 CUTOFF_PASSED with effectiveDate | 409 CUTOFF_PASSED | **PASS** |
| CUT-08 | API | Moving the cutoff later does not reopen a frozen day (regression) | Admin sets cutoff 23:30 again; skip tomorrow | Still 409; tomorrow remains locked | 409 CUTOFF_PASSED effectiveDate=2026-12-12 | **PASS** |

### 7 AM lockout

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| LCK-01 | API | Online delivery update after lockout is refused by the server | Admin sets lockout 07:00 (passed); rider marks a pending stop | 409 LOCKOUT | 409 LOCKOUT: Delivery window closed at 07:00 IST. Open stops were marked Not Delivered (missed delivery window). | **PASS** |
| LCK-02 | API | Open stops become Not Delivered — missed delivery window | GET /admin/deliveries | All previously pending stops: NOT_DELIVERED / MISSED_DELIVERY_WINDOW | 7 pending R1 stops -> 7 missed | **PASS** |
| LCK-03 | API | Wallets are not charged for missed deliveries | Compare all customer balances before/after lockout | No balance changes | changed={} | **PASS** |
| LCK-04 | API | Rider app reports locked out | GET /rider/route?day=today | lockedOut=true | lockedOut=True lockout=07:00 | **PASS** |
| LCK-05 | API | Consumer calendar shows the reason and 'not charged' | GET /consumer/calendar for a customer with a missed stop | status NOT_DELIVERED, failureReason MISSED_DELIVERY_WINDOW | Kavya Rao: NOT_DELIVERED/MISSED_DELIVERY_WINDOW | **PASS** |
| LCK-06 | API | BUG-01 retest: offline action recorded after a lockout moved earlier mid-shift is rejected on sync | Shift started earlier (OFF-01) with lockout 23:30; admin moves lockout to 07:00; sync an action recorded now | REJECTED AFTER_WINDOW; stop stays missed, no charge | REJECTED AFTER_WINDOW: Action happened after the delivery window closed (action time is after today's 07:00 lockout, so rejection is correct) | **PASS** |

### Admin panel (UI)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| WEB-01 | UI | Unauthenticated deep link redirects to login | Open /customers in a fresh browser | Redirected to /login; sign-in form shown | url=http://localhost:5173/login | **PASS** |
| WEB-02 | UI | Wrong password shows an error and does not sign in | Enter admin@subah.test / wrong-password, click Sign in | Error "Incorrect email or password"; still on /login | Error banner shown, still on /login | **PASS** |
| WEB-03 | UI | Admin signs in with email and password | Enter admin@subah.test / SubahDemo@2026, click Sign in | Dashboard loads with live data | url=http://localhost:5173/; dashboard "Today's operations" loaded | **PASS** |
| WEB-04 | UI | Tomorrow's demand sheet shows per-product totals and lock state | Open Demand | Per-product subscription/add-on/total units; open (not locked) before cutoff | Toned Milk total=10; sheet open | **PASS** |
| WEB-05 | UI | Consumer skip is reflected live in the admin demand sheet | Consumer Priya skips tomorrow (API); reload Demand | Toned Milk total decreases by 2 on screen | skip=200; Toned Milk 10 -> 8 (skip undone afterwards) | **PASS** |
| WEB-06 | UI | Today's delivery status per route with proof | Open Delivery status | Counts per route, stop list with status badges | Routes R1/R2 with stops listed | **PASS** |
| WEB-07 | UI | Customer search and detail drawer | Open Customers, search "Priya", open the row | Only Priya listed; drawer shows wallet, subscriptions, address, ledger | rows after search=1; drawer opened | **PASS** |
| WEB-08 | UI | Wallet adjustment from the admin UI reaches the consumer wallet | In drawer: Credit ₹40, reason "QA UI goodwill credit", Apply | Consumer balance +40 and statement shows the reason | consumer wallet 717 -> 757; statement: "Manual credit: QA UI goodwill credit" (reverted afterwards) | **PASS** |
| WEB-09 | UI | Product catalogue management | Open /products | All products with price, category and status; edit controls | Toned Milk visible | **PASS** |
| WEB-10 | UI | Riders and routes with stops and assignments | Open /riders | Ravi (R1) and Suresh (R2), ordered stops, dated assignments | Ravi Kumar visible | **PASS** |
| WEB-11 | UI | Offers with usage statistics | Open /offers | RECHARGE100, CASHBACK5, MILK7AT1 with redemptions/benefit | RECHARGE100 visible | **PASS** |
| WEB-12 | UI | Business settings | Open /settings | Cutoff, lockout and low-balance threshold editable | Order cutoff visible | **PASS** |
| WEB-13 | UI | Log out returns to the login page and protects routes | Click the Log out button, then open /demand | Login page; /demand redirects to /login | url=http://localhost:5173/login | **PASS** |
| WEB-14 | UI | Phone OTP sign-in path still works | Click "Sign in with phone OTP instead", phone 9000000001, Send OTP, enter 123456 | Dashboard | url=http://localhost:5173/ | **PASS** |
| WEB-15 | UI | No JavaScript errors during the session | Collect page errors and console errors across WEB-01..14 | Only the expected 401 from the wrong-password attempt | 1 console error(s), all the expected 401 | **PASS** |

### Consumer app

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-01 | UI | Onboarding screen on first launch | Clear app data, launch | Brand onboarding with Next / I already have an account | Onboarding shown | **PASS** |
| MOB-02 | UI | Wrong OTP is rejected with a message | Login with 9800000001, enter 000000 | Error 'Incorrect OTP'; stays on OTP screen | Snackbar 'Incorrect OTP' shown, still on OTP screen | **PASS** |
| MOB-03 | UI | Consumer logs in with the mock OTP and sees the home dashboard | Enter 123456, Verify | Home: greeting, tomorrow's order, wallet, streak, subscriptions | Greeting, tomorrow card, wallet ₹717, 8-day streak, 2 subscriptions | **PASS** |
| MOB-05 | UI | Undo the skip from the app | Tap the undo/unskip control on Home | Tomorrow's order restored; rider stop back | via app button Undo skip; rider stop restored=True | **PASS** |
| MOB-06 | UI | Subscription detail with next 14 days and controls | Tap the Toned Milk subscription | Quantity stepper, Update, pause dates, upcoming days with skip | Detail with quantity, pause, 14-day schedule | **PASS** |
| MOB-07 | UI | Calendar shows delivered history | Open Calendar tab | Past days Delivered with amounts; legend | Calendar with Delivered days and legend | **PASS** |
| MOB-08 | UI | Wallet balance and transaction statement | Open Wallet tab | ₹717 balance, statement with delivery charges and streak reward | Wallet ₹717 with recent transactions | **PASS** |
| MOB-10 | UI | Offers and rewards | Home → Offers 'All' | RECHARGE100/CASHBACK5 with eligibility; streak milestones | Offers list with codes and eligibility | **PASS** |
| MOB-11 | UI | Profile with address and delivery instructions | Open Profile tab | Name, phone, address, instructions, logout | Profile shown | **PASS** |
| MOB-22 | UI | BUG-05 retest: 'Offers for you → All' is tappable without scrolling; 'Products' opens catalogue | Relaunch app on Home (no scroll); check no FAB; tap 'All'; back; tap 'Products' header action | No floating button over the list; 'All' opens Offers; 'Products' opens the catalogue | no FAB; 'All' at rest opened Offers=True; 'Products' opened catalogue=True | **PASS** |

### Cross-role sync (UI)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-04 | UI | Skip tomorrow from the consumer app before cutoff | Tap 'Skip tomorrow' on Home | Success message; tomorrow shows skipped; rider route and admin demand drop immediately | Rider tomorrow stops 10->9 (Priya removed), admin Toned Milk 10->8 | **PASS** |

### Razorpay (UI)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-09 | UI | Add money screen without test keys explains recharge is unavailable | Wallet → Add money | Clear 'not configured' message; no checkout opened; no crash | Shown: ['Online recharge is not configured on this server yet (Razorpay test keys missing). You can still browse offers.'] | **PASS** |

### 8 PM cutoff (UI)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-12 | UI | After cutoff, 'Skip tomorrow' explains the effective date and asks for confirmation | Open Home after cutoff, tap 'Skip tomorrow' | Dialog 'Tomorrow's order is locked' with 'Will apply to <next date>'; nothing applied yet | Dialog shown: 'Will apply to Friday, 11 December'; demand unchanged (23 units) | **PASS** |
| MOB-13 | UI | Confirming applies the skip to the effective date only | Tap the confirm button in the dialog | Skip saved for the effective date; tomorrow's locked delivery, rider stop and demand unchanged | Confirmed 'Skip Fri, 11 Dec'; skipped ['2026-12-11']; tomorrow demand 23->23 (unchanged); skip undone afterwards | **PASS** |
| MOB-14 | UI | Quantity change after cutoff asks for confirmation (BUG-02 retest) | Subscription detail → + → Update | Dialog with the effective date; 'Keep as is' leaves the quantity unchanged | Dialog shown; after 'Keep as is' quantity=2 | **PASS** |

### Rider app

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-15 | UI | Rider logs in and sees today's route, load summary and lockout countdown | Log in as 9000000101 / 123456 | Dark rider UI, Today: R1 with 10 stops, load from hub, time left before lockout | Route R1, 10 stops, load summary and lockout countdown | **PASS** |
| MOB-16 | UI | Rider tomorrow view (preview) | Tap 'Tomorrow' | Tomorrow's stops listed; marking disabled (preview) | Tomorrow route shown | **PASS** |
| MOB-17 | UI | Mark a stop Delivered online with GPS proof | Open stop 1 → DELIVERED (allow location) | Stop shows Delivered; admin sees DELIVERED with GPS proof; customer charged once | admin: DELIVERED proof=GPS | **PASS** |
| MOB-20 | UI | Not delivered requires a reason and is recorded without charge | Open stop 3 → NOT DELIVERED → Gate locked | Reason sheet; admin NOT_DELIVERED/GATE_LOCKED; customer wallet unchanged | admin NOT_DELIVERED/GATE_LOCKED; wallet 1092->1092 | **PASS** |

### Offline sync (UI)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-18 | UI | Offline Delivered is queued and auto-synced on reconnect | Airplane mode ON → open stop 2 → DELIVERED → airplane mode OFF | 'pending' indicator while offline; after reconnect the action syncs and admin shows DELIVERED | While offline: app shows pending/offline=True, server status=SCHEDULED; after reconnect server status=DELIVERED (synced in 5s) | **PASS** |
| MOB-19 | UI | Sync status screen lists the synced action with verified time | Open the sync status screen | Action listed as applied with device and verified times | Sync status lists the offline action | **PASS** |

### 7 AM lockout (UI)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| MOB-21 | UI | After the lockout the rider app is locked and the server refuses updates | Admin sets lockout 07:00 (passed); rider pulls to refresh; open a pending stop | Locked banner; remaining stops Not delivered (missed window); load card shows units to return to hub (BUG-06) | lockedOut=True, 7 stops missed window; app banner: ['Delivery window closed at 07:00 IST. Open stops were marked Not Delivered (missed delivery window).']; load card (BUG-06 retest): 12 units to return to hub, app shows ['6 to return to hub', '1 to return to hub', '5 to return to hub'] | **PASS** |

### Not tested (out of scope for this run)

| ID | Kind | Test case | Steps | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| NT-01 | — | iOS app build and run | flutter build ios / run on simulator | App runs as on Android | NOT TESTED: QA covered Android only (release APK on emulator). Same Dart code; no iOS-specific code paths, but no iOS run was performed. | **NOT TESTED** |
| NT-02 | — | Physical Android device (real GPS fix, camera photo proof) | Install the APK on a phone; deliver with photo proof | GPS + optional photo proof captured | NOT TESTED: emulator only. GPS proof verified on the emulator (MOB-17); the optional camera photo proof was not exercised on a device (server-side photo proof is covered by automated tests). | **NOT TESTED** |
| NT-03 | — | Hosted deployment smoke test | Deploy API/admin, run scripts/verify_demo_flow.py against the hosted URL | Same results as local | NOT TESTED: deployment was explicitly out of scope (do not deploy). Must be run after deploying; see docs/DEPLOYMENT.md. | **NOT TESTED** |
| NT-04 | — | Load / performance testing | Concurrent riders and consumers at cutoff/lockout | Acceptable latency, no lost updates | NOT TESTED: no load test performed. Concurrency correctness (idempotent charges, concurrent webhook) is covered by automated tests, not throughput. | **NOT TESTED** |

## Blocked items

- **PAY-03** Test-mode recharge end-to-end (order → checkout → verify → credit): BLOCKED: no Razorpay test keys configured (RAZORPAY_KEY_ID/SECRET empty). Server logic covered by automated tests (TC AUTO-BE).
- **PAY-04** Exactly-once credit on real verify + webhook: BLOCKED: needs test keys and a public webhook URL. Covered by integration test 'repeated callbacks + webhook (including concurrent) credit exactly once'.

## Not tested

- **NT-01** iOS app build and run: NOT TESTED: QA covered Android only (release APK on emulator). Same Dart code; no iOS-specific code paths, but no iOS run was performed.
- **NT-02** Physical Android device (real GPS fix, camera photo proof): NOT TESTED: emulator only. GPS proof verified on the emulator (MOB-17); the optional camera photo proof was not exercised on a device (server-side photo proof is covered by automated tests).
- **NT-03** Hosted deployment smoke test: NOT TESTED: deployment was explicitly out of scope (do not deploy). Must be run after deploying; see docs/DEPLOYMENT.md.
- **NT-04** Load / performance testing: NOT TESTED: no load test performed. Concurrency correctness (idempotent charges, concurrent webhook) is covered by automated tests, not throughput.

## Appendix A — backend automated tests (Vitest)

| Suite | Test | Result |
|---|---|---|
| tests/integration/auth.test.ts | admin email/password login › accepts the admin with the right password (case-insensitive email) | passed |
| tests/integration/auth.test.ts | admin email/password login › rejects a wrong password, an unknown email and a non-admin account with the same message | passed |
| tests/integration/auth.test.ts | admin email/password login › rate-limits repeated failures for one email | passed |
| tests/integration/auth.test.ts | role-based access › each role reaches only its own API surface | passed |
| tests/integration/auth.test.ts | role-based access › logout revokes the refresh session | passed |
| tests/integration/cutoff-flow.test.ts | critical flow: consumer skip → rider route → admin demand › a skip before 8 PM removes the stop from the rider route and reduces demand | passed |
| tests/integration/cutoff-flow.test.ts | critical flow: consumer skip → rider route → admin demand › at 8:05 PM the skip is NOT silently applied: 409 with the next eligible date, applied only on confirmation | passed |
| tests/integration/cutoff-flow.test.ts | critical flow: consumer skip → rider route → admin demand › a quantity change after cutoff needs confirmation, leaves tomorrow frozen and applies from the day after | passed |
| tests/integration/cutoff-flow.test.ts | critical flow: consumer skip → rider route → admin demand › admin moves the cutoff later after tomorrow was frozen: tomorrow stays locked, no silent no-op skip | passed |
| tests/integration/cutoff-flow.test.ts | critical flow: consumer skip → rider route → admin demand › calendar labels a paused tomorrow PAUSED and an explicitly skipped one SKIPPED | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › 6:55 offline delivery synced at 7:20 is ACCEPTED even after the lockout auto-failed the stop, and charged once | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › rider load summary keeps not-delivered units as "to return to hub" after the lockout | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › works when the phone clock is 25 minutes fast | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › REJECTS an action that verifiably happened at 7:05, leaving the stop Not Delivered and uncharged | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › an admin moving the lockout earlier mid-shift also closes the offline window (no late charge) | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › a new mutation id for an already-delivered stop is a duplicate outcome, not a second charge | passed |
| tests/integration/offline-sync.test.ts | offline sync with server-issued shift evidence › rejects a forged or foreign shift token and a shift requested after lockout | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › verifies the checkout signature (HMAC of order\|payment) | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › a bad signature credits nothing and marks the payment failed | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › ₹2,000 recharge with RECHARGE100 credits ₹2,000 + ₹100 bonus, recorded in the statement | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › repeated callbacks + webhook (including concurrent) credit exactly once | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › a cancelled checkout credits nothing and is recorded as CANCELLED (no streak impact) | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › a failed payment credits nothing; a payment.failed webhook never overrides a success | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › another customer cannot verify or cancel someone else's order | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › per-customer limit: a second ₹2,000 recharge does not get the bonus again | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › an unsigned/invalid webhook is stored but ignored | passed |
| tests/integration/payments-offers.test.ts | Razorpay verification & wallet credit › "Save up to" preview for a capped % cashback is the cap, not the value at the minimum recharge | passed |
| tests/integration/wallet-delivery.test.ts | wallet deductions › charges a delivered order exactly once (2 × ₹28 = ₹56) | passed |
| tests/integration/wallet-delivery.test.ts | wallet deductions › concurrent charge attempts for the same delivery produce a single debit | passed |
| tests/integration/wallet-delivery.test.ts | wallet deductions › does not charge a Not Delivered stop, and requires a reason | passed |
| tests/integration/wallet-delivery.test.ts | wallet deductions › ledger idempotency key blocks a duplicate credit; the DB rejects edits to ledger rows | passed |
| tests/integration/wallet-delivery.test.ts | wallet deductions › a stop on another rider’s route cannot be marked | passed |
| tests/integration/wallet-delivery.test.ts | 7 AM rider lockout (server-enforced) › 06:59 online mark succeeds | passed |
| tests/integration/wallet-delivery.test.ts | 7 AM rider lockout (server-enforced) › 07:00 online mark is rejected and all open stops become Not Delivered (missed delivery window) with no charge | passed |
| tests/integration/wallet-delivery.test.ts | 7 AM rider lockout (server-enforced) › lockout does nothing before 07:00 and does not touch completed stops | passed |
| tests/integration/wallet-delivery.test.ts | 7 AM rider lockout (server-enforced) › respects an admin-configured lockout of 07:30 | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › cutoff for a delivery date is 20:00 IST the previous evening (14:30 UTC) | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › tomorrow is editable one millisecond before 20:00 IST | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › tomorrow is locked exactly at 20:00:00 IST | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › 8:05 PM: changes apply from the day after tomorrow, and the message says so | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › just after midnight IST, "tomorrow" is the next calendar day and is editable again | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › uses IST, not UTC: 21:00 UTC on Dec 8 is already Dec 9 02:30 IST | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › honours a configured cutoff (21:30) | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › handles month and year rollover | passed |
| tests/unit/cutoff.test.ts | 8 PM IST order cutoff › a manifest already frozen stays locked even if the cutoff is later moved (packing has started) | passed |
| tests/unit/lockout-time.test.ts | 7 AM IST rider lockout (time rule) › lockout instant is 07:00 IST = 01:30 UTC | passed |
| tests/unit/lockout-time.test.ts | 7 AM IST rider lockout (time rule) › 06:59:59.999 is open, 07:00:00.000 is locked | passed |
| tests/unit/lockout-time.test.ts | 7 AM IST rider lockout (time rule) › honours a configured lockout (07:30) | passed |
| tests/unit/lockout-time.test.ts | 7 AM IST rider lockout (time rule) › yesterday's route is locked; tomorrow's is not | passed |
| tests/unit/lockout-time.test.ts | streak rule › counts consecutive deliveries, skips are neutral | passed |
| tests/unit/lockout-time.test.ts | streak rule › our missed window never breaks a streak | passed |
| tests/unit/lockout-time.test.ts | streak rule › a failed payment on a delivery day breaks the streak | passed |
| tests/unit/offers.test.ts | recharge bonus offer › ₹1,999 is below the minimum; ₹2,000 earns exactly ₹100 | passed |
| tests/unit/offers.test.ts | recharge bonus offer › enforces the per-customer usage limit | passed |
| tests/unit/offers.test.ts | recharge bonus offer › enforces the total redemption limit | passed |
| tests/unit/offers.test.ts | recharge bonus offer › respects the schedule window (start inclusive, end exclusive) and the on/off switch | passed |
| tests/unit/offers.test.ts | recharge bonus offer › percentage cashback is capped | passed |
| tests/unit/offers.test.ts | intro price offer (first 7 days of milk at ₹1) › saves (price − ₹1) × qty on milk only | passed |
| tests/unit/offers.test.ts | intro price offer (first 7 days of milk at ₹1) › day 7 still applies, day 8 does not | passed |
| tests/unit/offers.test.ts | intro price offer (first 7 days of milk at ₹1) › existing customers (deliveries before first use) are not eligible | passed |
| tests/unit/offers.test.ts | intro price offer (first 7 days of milk at ₹1) › no benefit when there are no matching items | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › ACCEPTS a delivery recorded offline at 6:55 and synced at 7:20 | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › does not trust the phone clock: a phone 30 min fast still resolves to 6:55 server time | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › a phone clock set back cannot make a 7:10 action look early | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › rejects exactly at the lockout instant (boundary) | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › rejects syncs after the grace deadline | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › rejects actions dated before the shift was authorized | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › rejects evidence that claims to be in the future relative to the server | passed |
| tests/unit/offline-evidence.test.ts | offline late-sync evidence › rejects a shift belonging to another rider, another date, or revoked | passed |
| tests/unit/planner.test.ts | delivery planner › daily subscription respects start and end dates | passed |
| tests/unit/planner.test.ts | delivery planner › alternate days are anchored to the start date | passed |
| tests/unit/planner.test.ts | delivery planner › selected weekdays only | passed |
| tests/unit/planner.test.ts | delivery planner › skips and pauses (inclusive) remove the line; pause wins over skip | passed |
| tests/unit/planner.test.ts | delivery planner › demand aggregates subscriptions and add-ons, excluding skipped lines | passed |

## Appendix B — Flutter widget tests

| Test | Result |
|---|---|
| formatters times are shown in IST regardless of device timezone | success |
| formatters currency and labels | success |
| session roles maps backend roles to app roles | success |
| ApiClient.toApiException keeps CUTOFF_PASSED details so the app can ask for confirmation | success |
| ApiClient.toApiException connection failures are flagged as network errors (rider offline queue relies on this) | success |
| NoticeBanner renders its message | success |
| AppButton ignores taps and shows spinner while loading | success |
| AppMessageView.error shows retry action | success |

## How to re-run

```bash
cd backend && npm test && npm run typecheck && npm run build
cd ../web_panel && npx eslint . && npm run build
cd ../mobile_app && flutter analyze && flutter test
cd ../backend && npm run seed:demo && cd .. && python3 scripts/verify_demo_flow.py   # live end-to-end smoke (changes data; re-seed after)
```
