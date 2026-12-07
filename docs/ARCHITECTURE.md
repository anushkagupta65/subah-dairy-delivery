# Subah — System Architecture

## Overview

Subah is a monorepo with two client applications and one API, all backed by a single PostgreSQL database.

```text
+-----------------------------+      +-----------------------------+
|     Flutter Mobile App      |      |     React Admin Panel       |
|   Consumer + Rider roles    |      |      Operations / Admin     |
|  GetX · Dio · sqflite       |      |  Vite · TanStack Query ·    |
|  (offline delivery queue)   |      |  Axios · Tailwind           |
+--------------+--------------+      +--------------+--------------+
               |  HTTPS / JSON (REST, JWT)          |
               +-----------------+------------------+
                                 v
               +-----------------------------------+      +------------------+
               |        Subah Backend API          |<-----| Payment gateway  |
               |  Node.js · Express · TypeScript   |      | (webhooks)       |
               |  Zod validation · scheduled jobs  |      +------------------+
               +-----------------+-----------------+
                                 | Prisma ORM
                                 v
               +-----------------------------------+
               |          PostgreSQL 16            |
               |  constraints, ledgers, triggers   |
               +-----------------------------------+
```

The backend is the only component that talks to the database or the payment gateway. Clients never compute money, cutoffs or eligibility on their own; they display what the API returns.

## Responsibilities

### Mobile app (`mobile_app/`)
- One Flutter binary for **Consumers** and **Riders**; the role in the authenticated session decides which feature module and route set loads.
- **Consumer:** manage subscriptions (quantity, schedule, pause, skip), one-time add-ons, wallet top-ups and history, offers, streaks, complaints.
- **Rider:** today's route manifest in stop order, mark delivered/failed, capture proof. Rider actions are written to a local **sqflite** queue first and replayed to the API when online.
- Structure (feature-first, GetX):
  ```text
  lib/app/
    core/       theme/ (design tokens), widgets/ (shared UI), routes/, services/, constants/, utils/
    data/       models/, providers/ (Dio API clients), repositories/
    features/   authentication/, consumer/, rider/   — each with bindings, controllers, views
  ```
- GetX is used for routing, dependency injection (`Bindings`) and reactive controllers. No BLoC/Cubit.

### Admin web panel (`web_panel/`)
- Operations dashboard: customers, subscriptions, products, routes & rider assignments, daily manifests, wallet adjustments, offers, complaints, delivery configuration.
- **TanStack Query** owns server state (caching, refetching, mutations) on top of an **Axios** client pointed at `VITE_API_BASE_URL`.
- UI is built only from the shared kit in `src/components/ui/` and `src/layouts/` (see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)).

### Backend API (`backend/`)
- Express app (`src/server.ts`) with CORS, JSON parsing, Zod-validated env (`src/config/env.ts`) and centralised error handling.
- Business modules go in `src/modules/<domain>/` (routes → controller → service → Prisma). Scheduled work (daily manifest generation, 7 AM lock, streak evaluation) goes in `src/jobs/`.
- Owns every business rule: IST date resolution, 8 PM cutoff, 7 AM lockout, wallet debits/credits, idempotency.

## Communication

| From → To | Transport | Notes |
|---|---|---|
| Mobile / Web → API | HTTPS REST, JSON, `Authorization: Bearer <JWT>` | Mutating requests that may be retried carry an `Idempotency-Key` header (stored in `idempotency_records`). |
| Rider app (offline) → API | Batched sync endpoint | Each queued mutation has a device-generated `clientMutationId`; the server records it in `delivery_sync_records` with a unique `(riderId, clientMutationId)` so replays are no-ops. |
| Payment gateway → API | Signed webhook | Stored in `payment_webhook_events` with unique `(provider, providerEventId)`; the wallet credit uses `idempotencyKey = payment:<id>` and `paymentId` unique, so a payment can credit at most once whether confirmed by webhook, client callback or both. |
| API → PostgreSQL | Prisma | Money movements happen inside a single DB transaction that inserts the ledger row and updates `wallets.balance`. |

## Time handling

- All business decisions use **Asia/Kolkata** (`APP_TIMEZONE`). The server converts "now" to an IST calendar date and minute-of-day before applying rules.
- Instants are stored as `timestamptz` (UTC). Business days (delivery date, skip date, pause range) are stored as `DATE`.
- **8 PM cutoff:** a subscription change made before `subscriptionCutoffMinutes` (default 20:00 IST) takes effect from tomorrow; after it, from the day after tomorrow.
- **7 AM lockout:** at `deliveryLockMinutes` (default 07:00 IST) the day's deliveries get `lockedAt` and are no longer editable by customers or admins; only rider status updates continue.
- Both times live in the versioned `delivery_configurations` table so admins can change them without a deploy.

## Local infrastructure

- PostgreSQL 16 via `docker-compose.yml`, or any local Postgres with the same credentials. See [DEVELOPMENT_SETUP.md](DEVELOPMENT_SETUP.md).
