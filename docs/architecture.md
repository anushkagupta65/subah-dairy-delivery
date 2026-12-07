# Subah — System Architecture

## Overview

Subah is structured as a decoupled three-client-tier / single-API monorepo backed by PostgreSQL:

```text
+-----------------------+       +-----------------------+
|   Flutter Mobile App  |       |   React Admin Panel   |
|  (Consumer & Rider)   |       |     (Operations)      |
|  GetX + Dio + SQLite  |       |  Vite + TanStack +    |
+-----------+-----------+       |        Axios          |
            |                   +-----------+-----------+
            | HTTPS / JSON (REST)           | HTTPS / JSON (REST)
            +---------------+---------------+
                            |
                            v
            +-------------------------------+
            |      Subah Backend API        |
            |  Node.js + Express + TS       |
            |  Zod Validation + Auth + Jobs |
            +---------------+---------------+
                            |
                            | Prisma ORM (TCP / TLS)
                            v
            +-------------------------------+
            |         PostgreSQL 16         |
            |   Relational Source of Truth  |
            +-------------------------------+
```

## Component Communication

### 1. Flutter Mobile App (`mobile_app/`)
- **Clients:** Hosts both **Consumer** and **Rider** experiences in one binary, routed dynamically based on the authenticated user's role.
- **Networking:** Uses **Dio** with centralized interceptors for base URL configuration, JWT/session token attachment, and standardized error handling.
- **State & Routing:** Uses **GetX** for reactive state management, dependency injection, and role-based route guards.
- **Offline Support:** Uses **SQLite (`sqflite`)** to cache daily delivery schedules and queue rider delivery status updates when connectivity is intermittent.

### 2. Admin Web Panel (`web_panel/`)
- **Networking:** Uses **Axios** wrapped with **TanStack Query** for server-state caching, background refetching, and optimistic mutations against `/api/*`.
- **UI & Visualization:** Uses **Tailwind CSS**, **Lucide React**, and **Recharts** for operational dashboards, route monitoring, and subscription analytics.

### 3. Backend API (`backend/`)
- **Entry & Middleware:** Express server (`src/server.ts`) configured with **CORS**, JSON body parsing, **Zod** request validation, and centralized error handling (`src/middleware/errorHandler.ts`).
- **Modular Domains:** Business modules live under `src/modules/`, background/scheduled tasks (e.g., daily morning order generation) under `src/jobs/`, and shared database access under `src/database/prisma.ts`.
- **Health Monitoring:** Exposes `GET /api/health` to verify service availability and PostgreSQL connectivity.

### 4. PostgreSQL Database (`prisma/` & `docker-compose.yml`)
- **ORM:** **Prisma** manages schema definitions (`prisma/schema.prisma`), migrations (`prisma/migrations/`), and type-safe queries.
- **Local Development:** `docker-compose.yml` provisions a local PostgreSQL 16 instance on port `5432`.
