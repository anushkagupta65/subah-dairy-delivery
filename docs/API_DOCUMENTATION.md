# API Documentation

## Health Check

### `GET /api/health`
Returns service status and PostgreSQL connectivity state.

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "service": "subah-backend",
  "environment": "development",
  "database": "connected",
  "timestamp": "2026-12-07T12:00:00.000Z"
}
```
