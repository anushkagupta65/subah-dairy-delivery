# Subah Mobile App

Flutter application for **Subah** (Consumer & Rider experiences with role-based navigation).

## Tech Stack
- Flutter & Dart
- GetX (`get`) for state management, routing, and dependency injection
- Dio (`dio`) for HTTP API communication
- SQLite (`sqflite`) for local offline storage

## Architecture
Feature-first structure under `lib/app/`:
- `core/` — constants, theme, routes, utils, services, shared widgets
- `data/` — models, repositories, API/local providers
- `features/` — `authentication/`, `consumer/`, `rider/`

## Getting Started
```bash
flutter pub get
flutter run
```
