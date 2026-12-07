# Subah — Development Setup

## Prerequisites

| Tool | Version | Check |
|---|---|---|
| Flutter SDK | stable, Dart ≥ 3.13 (tested with Flutter 3.47.8) | `flutter --version` |
| Node.js | ≥ 20 (tested with 25.9) | `node -v` |
| npm | bundled with Node | `npm -v` |
| PostgreSQL | 16, via Docker **or** a local install | `pg_isready` |
| Git | any recent version | `git --version` |

## 1. Clone

```bash
git clone https://github.com/anushkagupta65/subah-dairy-delivery.git
cd subah-dairy-delivery
```

## 2. Database

**Option A: Docker**

```bash
docker compose up -d postgres
```

This creates role `subah` / password `subah_dev_password` and database `subah_db` on port 5432.

**Option B: local PostgreSQL** (e.g. Homebrew)

```bash
psql -d postgres -c "CREATE ROLE subah LOGIN PASSWORD 'subah_dev_password' CREATEDB;"
psql -d postgres -c "CREATE DATABASE subah_db OWNER subah;"
```

`CREATEDB` is needed because `prisma migrate dev` creates a temporary shadow database.

## 3. Backend

```bash
cd backend
cp .env.example .env
npm install
npx prisma migrate dev      # applies migrations and generates the client
npm run dev                 # http://localhost:5000, GET /api/health
```

### Environment variables (`backend/.env`)

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `PORT` | `5000` | HTTP port |
| `CORS_ORIGIN` | `http://localhost:5173` | Comma-separated allowed origins |
| `DATABASE_URL` | `postgresql://subah:subah_dev_password@localhost:5432/subah_db?schema=public` | PostgreSQL connection string |
| `APP_TIMEZONE` | `Asia/Kolkata` | Business timezone. The env schema only accepts `Asia/Kolkata`. |

### Database commands

| Command | Purpose |
|---|---|
| `npm run prisma:validate` | Validate `schema.prisma` |
| `npm run prisma:generate` | Regenerate the Prisma client |
| `npm run prisma:migrate` | `prisma migrate dev`: create/apply migrations locally |
| `npm run prisma:deploy` | `prisma migrate deploy`: apply committed migrations (CI/production) |
| `npx prisma migrate status` | Show applied and pending migrations |
| `npx prisma migrate reset` | Drop and recreate the local DB (**destroys local data**) |
| `npm run prisma:studio` | Browse data |
| `npx prisma db seed` | Run `prisma/seed.ts` (currently a placeholder) |

**Adding constraints Prisma can't express** (CHECKs, partial indexes, triggers): run `npx prisma migrate dev --create-only --name <name>`, append the SQL to the generated `migration.sql`, then run `npx prisma migrate dev`.

## 4. Admin web panel

```bash
cd web_panel
cp .env.example .env        # VITE_API_BASE_URL=http://localhost:5000/api
npm install
npm run dev                 # http://localhost:5173
```

## 5. Mobile app

```bash
cd mobile_app
flutter pub get
flutter run
```

On an Android emulator the host machine is `10.0.2.2`, not `localhost`, when the API base URL is wired up.

Identifiers: Android `applicationId` / iOS bundle id `com.subah.app`.

## Validation commands

```bash
# Mobile
cd mobile_app && flutter analyze && flutter test
# Web
cd web_panel && npm run lint && npm run build
# Backend
cd backend && npm run typecheck && npx prisma validate && npx prisma migrate status
```
