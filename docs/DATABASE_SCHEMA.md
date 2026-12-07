# Subah — Database Schema

Source of truth: [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) plus the hand-written constraints at the end of [`backend/prisma/migrations/20261207190851_init_domain_schema/migration.sql`](../backend/prisma/migrations/20261207190851_init_domain_schema/migration.sql).

## Conventions

| Concern | Rule |
|---|---|
| Primary keys | UUID (`@db.Uuid`) |
| Instants | `timestamptz(3)`, UTC |
| Business dates | `DATE`, already resolved in Asia/Kolkata (e.g. `deliveryDate`, `skipDate`) |
| Money | `DECIMAL(12,2)`, INR. No floats anywhere. |
| Table names | snake_case plural via `@@map` |
| Deletes | `Restrict` on anything with history; `Cascade` only for pure children (weekdays, skips, items, proofs, events) |
| History | Ledgers and logs are append-only; items snapshot product name, unit and price |
| Retries | Client- or event-derived idempotency keys with unique constraints |

## Entities by domain

### Identity & authentication
| Model | Purpose |
|---|---|
| `User` | Anyone who can sign in. `phone` (E.164) unique; `role` ∈ `CONSUMER`, `RIDER`, `ADMIN`; `status`. |
| `OtpChallenge` | OTP login attempt. Stores `codeHash`, attempt counter, expiry, consumption time. |
| `AuthSession` | Refresh-token session per device; only the token hash is stored. |
| `CustomerProfile` | 1:1 with a consumer `User`; owns addresses, wallet, subscriptions, etc. |
| `RiderProfile` | 1:1 with a rider `User`; owns assignments, deliveries, proofs, sync records. |
| `Address` | Customer address with optional coordinates. Archived (soft-deleted), never hard-deleted. |

Role is an enum rather than a table: the three roles are fixed and drive code paths, so a lookup table would add joins without flexibility. Permissions can be added later as a separate table if needed.

### Catalogue
| Model | Purpose |
|---|---|
| `Product` | SKU, name, unit label, current `unitPrice`, flags for subscribable / add-on availability, soft archive. |

### Subscriptions
| Model | Purpose |
|---|---|
| `Subscription` | One product × quantity × address on a schedule (`DAILY`, `ALTERNATE_DAYS`, `CUSTOM_WEEKDAYS`), with `startDate`/`endDate`, status, and an optimistic `version`. A customer may have many. |
| `SubscriptionWeekday` | Selected weekdays for custom schedules. PK `(subscriptionId, weekday)`. |
| `SubscriptionPause` | Inclusive date range; `endDate` null = until resumed. Withdrawn pauses keep the row with `cancelledAt`. |
| `SubscriptionSkip` | One skipped date. Unique `(subscriptionId, skipDate)`. |
| `SubscriptionChangeLog` | Append-only audit of every change with `previousValue`, `newValue`, actor and the `effectiveDate` derived from the cutoff. |

### One-time add-ons
| Model | Purpose |
|---|---|
| `AddonOrder` | One-off order for a delivery date. `idempotencyKey` unique. |
| `AddonOrderItem` | Product line with snapshotted name/unit/price. |

### Wallet & payments
| Model | Purpose |
|---|---|
| `Wallet` | One per customer. `balance` is a cached projection of the ledger with an optimistic `version`. |
| `WalletTransaction` | Immutable ledger row: `type` (CREDIT/DEBIT), `category`, positive `amount`, `balanceBefore`, `balanceAfter`, unique `idempotencyKey`, optional unique `paymentId` and `reversalOfId`. |
| `Payment` | Gateway order for a top-up. Unique `(provider, providerOrderId)` and `(provider, providerPaymentId)`. |
| `PaymentWebhookEvent` | Raw callback with signature result and processing status. Unique `(provider, providerEventId)`. |
| `IdempotencyRecord` | Generic store for `Idempotency-Key` API requests: unique `(userId, key)`, request hash and cached response. |

### Routes & deliveries
| Model | Purpose |
|---|---|
| `Route` | Named delivery route. |
| `RouteStop` | Standing position of an address in a route. `addressId` unique, so an address is on one route at most. |
| `RiderAssignment` | Rider ↔ route for a business date. Unique `(routeId, deliveryDate)`; a rider may run several routes. |
| `Delivery` | One drop per address per date (unique `(addressId, deliveryDate)`), with snapshotted address, route, rider and stop order; status, `lockedAt`, failure reason, and unique `chargeTransactionId`. |
| `DeliveryItem` | Line sourced from exactly one subscription or add-on item (CHECK), with snapshotted product data. Unique per source per delivery. |
| `DeliveryProof` | Photo/signature/OTP evidence with location and device capture time; `clientProofId` unique. |
| `DeliveryEvent` | Append-only status transition history with source (`SYSTEM`, `RIDER_APP`, `OFFLINE_SYNC`, `ADMIN`). |
| `DeliverySyncRecord` | Every offline mutation a rider device sent and how it was resolved (`APPLIED`, `DUPLICATE`, `REJECTED`, `CONFLICT`). Unique `(riderId, clientMutationId)`. |

### Offers & retention
| Model | Purpose |
|---|---|
| `Offer` | Promo code: percent / flat / cashback, validity window, total and per-customer limits. |
| `OfferRedemption` | Use of an offer; unique `paymentId` and `walletTransactionId`. |
| `CustomerStreak` | Cached current/longest streak, last qualifying date and points balance. |
| `Reward` | Definition, e.g. streak milestone → points. |
| `RewardTransaction` | Append-only signed points ledger with unique `idempotencyKey`. |

### Administration
| Model | Purpose |
|---|---|
| `DeliveryConfiguration` | Versioned settings: timezone (locked to Asia/Kolkata), cutoff minutes (default 1200 = 20:00), lock minutes (default 420 = 07:00), low-balance threshold. The latest row with `effectiveFrom <= now()` applies. |
| `WalletAdjustment` | Admin credit/debit with mandatory reason, linked 1:1 to its ledger row. |
| `Complaint` | Customer complaint, optionally about a delivery; assignee, resolution and optional refund transaction. |
| `AuditLog` | Generic before/after audit for admin actions without a dedicated log. |

## Relationships (summary)

```text
User 1─1 CustomerProfile 1─* Address 1─0..1 RouteStop *─1 Route
                        1─1 Wallet 1─* WalletTransaction
                        1─* Subscription *─1 Product
                              1─* SubscriptionWeekday | SubscriptionPause | SubscriptionSkip | SubscriptionChangeLog
                        1─* AddonOrder 1─* AddonOrderItem *─1 Product
                        1─* Delivery 1─* DeliveryItem ─> Subscription | AddonOrderItem
                                     1─* DeliveryProof | DeliveryEvent | DeliverySyncRecord
                                     0..1─1 WalletTransaction (charge)
                        1─* Payment 1─0..1 WalletTransaction (top-up credit)
                                    1─* PaymentWebhookEvent
User 1─1 RiderProfile 1─* RiderAssignment *─1 Route
                      1─* Delivery (assigned stops)
```

## Constraints added in the migration SQL

| Constraint | Why |
|---|---|
| `quantity > 0`, `amount > 0`, prices ≥ 0 | No zero/negative orders or ledger rows |
| `lineTotal = unitPrice * quantity` | Item maths cannot drift |
| `delivery_items_single_source` | Every delivery line comes from exactly one subscription or add-on item |
| `wallet_transactions_balance_math` | `balanceAfter` must equal `balanceBefore ± amount` |
| Date-range checks on subscriptions and pauses | `endDate ≥ startDate` |
| Offer checks | Percent ≤ 100, `validUntil > validFrom` |
| Config checks | Minutes within a day; timezone must be Asia/Kolkata |
| `addresses_one_default_per_customer` (partial unique) | One active default address |
| `subscription_pauses_one_open_per_subscription` (partial unique) | No overlapping open-ended pauses |
| `prevent_ledger_mutation` triggers | `wallet_transactions` and `reward_transactions` reject UPDATE/DELETE |

## Critical data flows

### Wallet top-up (exactly-once credit)
1. API creates `Payment(CREATED)` with the gateway order id.
2. A webhook arrives: insert `PaymentWebhookEvent`. A duplicate event fails the `(provider, providerEventId)` unique constraint and is acknowledged without processing.
3. In one DB transaction: mark the payment `SUCCEEDED`, insert `WalletTransaction(CREDIT, TOP_UP, paymentId, idempotencyKey='payment:<id>')`, update `Wallet.balance` with a `version` check. If the client-side verify call races the webhook, the second insert hits the unique `paymentId` / `idempotencyKey` and is treated as already applied.

### Subscription change and the 8 PM cutoff
1. Resolve now in IST. If minute-of-day < `subscriptionCutoffMinutes` → `effectiveDate = today + 1`, else `today + 2`.
2. Update the subscription (bumping `version`) and append a `SubscriptionChangeLog` with `effectiveDate`.
3. Already generated deliveries before `effectiveDate` are not touched.

### Daily manifest and the 7 AM lockout
1. After the cutoff, a job generates tomorrow's `Delivery` rows: for each due subscription (schedule, weekdays, not paused or skipped) and each add-on for that date, upsert by `(addressId, deliveryDate)` and add `DeliveryItem`s with price snapshots. Route, stop order and assigned rider are copied from `RouteStop` / `RiderAssignment`.
2. At `deliveryLockMinutes` IST, set `lockedAt` on the day's deliveries; later edits are refused by the API.
3. When a delivery reaches `DELIVERED`, debit the wallet once with `idempotencyKey = 'delivery:<id>'` and store the id in `Delivery.chargeTransactionId` (unique).

### Offline rider sync
1. The device stores each action with a UUID `clientMutationId`.
2. On reconnect it posts the batch; each item is inserted into `DeliverySyncRecord`. A unique violation means it was already processed, so the stored result is returned.
3. Valid transitions write `DeliveryEvent(source=OFFLINE_SYNC)` with the device's `clientRecordedAt`; invalid or stale ones are recorded as `REJECTED` / `CONFLICT` for admin review.

### Corrections
Ledger rows are never edited. A mistaken charge is undone with a new `REVERSAL` transaction whose unique `reversalOfId` points at the original, so each transaction can be reversed only once.
