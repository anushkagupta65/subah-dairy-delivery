# API Documentation

Base URL: `http://localhost:5001/api`. All bodies are JSON and all inputs are validated with Zod.

- **Success:** `{ "success": true, "data": … }`
- **Error:** `{ "success": false, "code": "CUTOFF_PASSED", "message": "…", "details": { … } }`, with HTTP 400, 401, 403, 404, 409 or 422.
- **Auth:** `Authorization: Bearer <accessToken>`. Role guards: `/consumer/*` and `/payments/*` require CONSUMER, `/rider/*` requires RIDER and `/admin/*` requires ADMIN.
- **Money and time:** amounts are rupees with two decimals. Business dates are `YYYY-MM-DD` in IST. Instants are ISO-8601 UTC.
- **Trust boundary:** the server never trusts a client-supplied price, balance, discount, status or reward value.

## Public

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Service status and database connectivity. |
| GET | `/config/public` | Cutoff and lockout labels, plus server time. |

## Auth (`/auth`)

| Method | Path | Body / notes |
| --- | --- | --- |
| POST | `/request-otp` | `{ phone }`. No SMS is sent. The OTP is `MOCK_OTP` (`123456`). |
| POST | `/admin/login` | `{ email, password }` → tokens. ADMIN accounts only. Same 401 message for every failure; 10 failures per email in 15 min → 429. |
| POST | `/verify-otp` | `{ phone, otp }` → `{ accessToken, refreshToken, user }`. Unknown phones become new consumers. |
| POST | `/refresh` | `{ refreshToken }` → new pair. Refresh sessions are stored hashed and rotated. |
| POST | `/logout` | `{ refreshToken }`. Revokes the session. |
| GET | `/me` | Current user and role. |

## Catalogue

`GET /products`: active products with prices. Requires any authenticated user.

## Consumer (`/consumer`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/cutoff` | `{ serverTime, today, tomorrow, cutoffLabel, tomorrowCutoffAt, tomorrowLocked, earliestEditableDate, message }` |
| GET | `/home` | Tomorrow's delivery, wallet, low-balance flag, streak, offers and recent deliveries. |
| GET/POST | `/subscriptions` | POST `{ productId, quantity, startDate, frequency: DAILY\|ALTERNATE_DAYS\|CUSTOM_DAYS, weekdays?, confirmEffectiveDate? }` |
| GET/PATCH | `/subscriptions/:id` | PATCH `{ quantity, confirmEffectiveDate? }` |
| POST | `/subscriptions/:id/skip` | `{ date?, confirmEffectiveDate? }` |
| DELETE | `/subscriptions/:id/skip/:date` | Unskip a date. Only allowed before that date's cutoff. |
| POST | `/skip-day` · DELETE `/skip-day/:date` | Skip (or unskip) every subscription for one day. |
| POST | `/subscriptions/:id/pause` | `{ startDate, endDate, reason?, confirmEffectiveDate? }` (vacation). |
| DELETE | `/subscriptions/:id/pause/:pauseId` | Cancel a pause. |
| POST | `/subscriptions/:id/cancel` | Cancel a subscription. |
| POST | `/addons` | `{ items:[{productId,quantity}], idempotencyKey, date?, confirmEffectiveDate? }` (one-time order). |
| GET | `/calendar?from&to` | Per-day planned, delivered, skipped and not-delivered entries, with reasons. |
| GET | `/wallet` · `/wallet/transactions` | Balance and the paged ledger statement. |
| GET | `/offers` · `/rewards` | Eligible offers; streak, milestones and reward history. |
| GET/PUT | `/profile` | Name, address and delivery instructions. |

### Cutoff contract

A date-sensitive change made after cutoff returns **409**:

```json
{ "success": false, "code": "CUTOFF_PASSED", "message": "Orders for 2026-12-09 are locked…",
  "details": { "effectiveDate": "2026-12-10", … } }
```

To apply the change, the client resends the same request with `confirmEffectiveDate: "2026-12-10"`. If that date doesn't match the server's current effective date, the request is rejected again. The server never applies a different date silently.

## Payments (`/payments`, consumer)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/config` | `{ enabled, keyId, minAmount, maxAmount }`. The key id only; the secret is never returned. The server refuses to start with a non-test (`rzp_live_`) key. |
| GET | `/preview?amount&offerCode` | Server-computed bonus or cashback. |
| POST | `/orders` | `{ amount, offerCode? }` → a Razorpay order created by the server. |
| POST | `/verify` | `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`. HMAC verified, then the wallet and offer are credited once. |
| POST | `/failed` | `{ orderId, reason, cancelled? }`. No money moves. `cancelled: true` (customer closed checkout) → `CANCELLED`, no streak effect; otherwise `FAILED`, which breaks that day's streak. A later signed capture still credits once. |
| POST | `/webhook` | Raw body with the `X-Razorpay-Signature` header. No auth. Idempotent. |

## Rider (`/rider`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/route?day=today\|tomorrow` | Stops in sequence, load summary, lockout time and server time. |
| POST | `/shift/start` | `{ deviceTime }` → a signed `shiftToken`, valid until lockout plus the grace window. |
| POST | `/deliveries/status` | Online: `{ deliveryId, action: DELIVERED\|NOT_DELIVERED, reason?, clientMutationId, proof? }`. Rejected after 07:00 IST with `LOCKOUT`. |
| POST | `/sync` | Offline: `{ deviceId, shiftToken, actions:[…same + deviceRecordedAt] }` → a per-action result: `APPLIED`, `DUPLICATE` or `REJECTED` with a reason. |

- **Proof:** `{ clientProofId, capturedAt, latitude?, longitude?, photoBase64?, photoMime? }`. Either GPS coordinates or a photo is required.
- **Not Delivered reasons:** `CUSTOMER_UNAVAILABLE`, `GATE_LOCKED`, `ADDRESS_NOT_FOUND`. The system sets `MISSED_DELIVERY_WINDOW` itself.

## Admin (`/admin`)

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/dashboard` | Today's counts, on-time rate, routes, tomorrow's demand and settings. |
| GET | `/demand?date` | Per-product subscription and add-on units, `locked`/`lockedAt`, skipped stops. |
| GET | `/deliveries?date` | Status per stop, rider and proof. |
| GET | `/proofs/:id/photo` | Proof image. |
| GET/POST/PATCH | `/products`, `/products/:id` | Catalogue management. |
| GET | `/customers?search`, `/customers/:id` | List and detail (wallet, subscriptions, streak, ledger). |
| PATCH | `/customers/:id/status` | Activate or suspend. |
| POST | `/customers/:id/wallet-adjustments` | `{ type: CREDIT\|DEBIT, amount, reason (≥5 chars), idempotencyKey }`. A reason is mandatory. |
| GET/POST | `/riders` | Riders. |
| GET/POST/PATCH | `/routes`, `/routes/:id` | Routes. |
| POST | `/routes/:id/assignments` | `{ riderId, date }`. |
| POST/DELETE | `/routes/:id/stops`, `/routes/:id/stops/:stopId` | `{ addressId, sequence? }`. |
| GET/POST/PATCH | `/offers`, `/offers/:id` | Offer types `RECHARGE_BONUS`, `WALLET_CASHBACK`, `INTRO_PRICE`, with usage statistics. |
| GET/PUT | `/settings` | `{ orderCutoff: "HH:MM", riderLockout: "HH:MM", lowBalanceThreshold? }`. Saving re-syncs open manifests. |
