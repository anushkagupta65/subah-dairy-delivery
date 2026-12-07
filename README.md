# Subah

**Freshness, delivered every morning.**

Subah is a dairy delivery subscription platform connecting morning dairy consumers, delivery riders, and operations administrators through a unified platform.

## Project Overview

The Subah monorepo is organized into three independent applications backed by a shared PostgreSQL database:

- **Mobile Application (`mobile_app/`)**: A single Flutter application serving both **Consumer** and **Rider** experiences with role-based navigation, GetX state management, Dio networking, and local SQLite support for offline resilience.
- **Admin Web Panel (`web_panel/`)**: A React + TypeScript operations dashboard built with Vite, Tailwind CSS, React Router, TanStack Query, Axios, Recharts, and Lucide icons.
- **Backend API (`backend/`)**: A modular Node.js + Express + TypeScript REST API powered by Prisma ORM, PostgreSQL, Zod validation, CORS, and dotenv.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Mobile App | Flutter, Dart, GetX, Dio, SQLite (`sqflite`) |
| Admin Web Panel | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Axios, Recharts, Lucide React |
| Backend API | Node.js, Express.js, TypeScript, Prisma ORM, Zod, CORS, dotenv |
| Database & Infra | PostgreSQL 16, Docker Compose |

## Repository Structure

```text
subah-dairy-delivery/
├── mobile_app/               # Flutter app (Consumer & Rider)
│   ├── lib/app/
│   │   ├── core/             # Constants, theme, routes, utils, services, widgets
│   │   ├── data/             # Models, repositories, providers
│   │   └── features/         # authentication, consumer, rider
│   ├── assets/               # images, icons, fonts
│   ├── test/
│   └── pubspec.yaml
├── web_panel/                # React + TypeScript Admin Panel
│   ├── public/
│   ├── src/                  # assets, components, layouts, pages, services, hooks, utils, types, app
│   └── package.json
├── backend/                  # Node.js + Express + Prisma API
│   ├── src/                  # config, modules, middleware, database, jobs, utils, server.ts
│   ├── prisma/               # schema.prisma, migrations, seed.ts
│   ├── tests/
│   └── package.json
├── docs/                     # Architecture, schema, API, and deployment docs
├── scripts/                  # Helper & automation scripts
├── .github/workflows/        # CI/CD workflows
├── DEVELOPMENT_PROGRESS.md
├── docker-compose.yml
└── README.md
```

## Prerequisites

- **Flutter SDK** (Dart ^3.13)
- **Node.js** (v20+ recommended) & **npm**
- **Docker & Docker Compose** (for local PostgreSQL)
- **Git**

## Initial Setup Instructions

1. **Clone the repository**
   ```bash
   git clone https://github.com/anushkagupta65/subah-dairy-delivery.git
   cd subah-dairy-delivery
   ```

2. **Start PostgreSQL via Docker Compose**
   ```bash
   docker compose up -d postgres
   ```

3. **Configure Backend**
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npx prisma generate
   ```

4. **Configure Admin Web Panel**
   ```bash
   cd ../web_panel
   cp .env.example .env
   npm install
   ```

5. **Configure Mobile App**
   ```bash
   cd ../mobile_app
   flutter pub get
   ```

## Running the Applications

- **Backend API** (default `http://localhost:5000`, health check at `GET /api/health`):
  ```bash
  cd backend
  npm run dev
  ```

- **Admin Web Panel** (default `http://localhost:5173`):
  ```bash
  cd web_panel
  npm run dev
  ```

- **Flutter Mobile App**:
  ```bash
  cd mobile_app
  flutter run
  ```

## Documentation

- [Architecture](docs/architecture.md)
- [Database Schema](docs/database_schema.md)
- [API Documentation](docs/api_documentation.md)
- [Deployment](docs/deployment.md)
- [Development Progress](DEVELOPMENT_PROGRESS.md)
