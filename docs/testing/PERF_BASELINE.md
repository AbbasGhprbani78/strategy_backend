# Local API latency baseline (relative comparison only)

> **Not capacity planning.** Serial, in-process supertest, light load. Use the same machine + seed env to compare before/after code changes.

## Environment

| Field | Value |
|-------|-------|
| capturedAt | 2026-10-12T09:59:22.635Z |
| hostname | LAPTOP-1GK2M4KH |
| platform | win32 10.0.22631 (x64) |
| cpus | 12 |
| memoryGb | 15.2 |
| node | v22.22.1 |
| mysqlVersion | 8.4.3 |
| redisVersion | 5.0.14.1 |
| databaseUrlHost | mysql://***@localhost:3306/strategy_proposal2 |

## Seed volume (`tests/perf/seedLarge.js`)

| Variable | Value |
|----------|-------|
| PERF_SEED_PROJECTS | 3000 |
| PERF_SEED_NOTIFICATIONS | 3000 |
| PERF_SEED_CHAT_MESSAGES | 2000 |
| PERF_WARMUP | 5 |
| PERF_SAMPLES | 30 |
| Row prefix | `__qa_test__large_` |
| Seed run id | bfca2a09 |

## Latency (ms, serial)

| Endpoint | n | p50 | p95 | mean | min | max |
|----------|---|-----|-----|------|-----|-----|
| GET /api/project/?limit=20 | 30 | 35.6 | 38.4 | 36.2 | 34.6 | 42.6 |
| GET /api/inbox/project-access (received) | 30 | 6.6 | 8.2 | 6.8 | 6.0 | 8.9 |
| GET /api/notification/ | 30 | 68.3 | 73.0 | 68.5 | 64.2 | 74.3 |
| GET /api/dashboard/?framework=BSC | 30 | 33.0 | 37.8 | 33.6 | 29.9 | 38.3 |
| GET /api/strategy-plans/workspace | 30 | 11.4 | 16.7 | 12.3 | 10.0 | 17.4 |
| GET /api/chat/ | 30 | 4.2 | 4.8 | 4.2 | 3.6 | 5.8 |

## Cleanup

```json
{
  "ok": true,
  "remaining": {
    "projects": 0,
    "notifications": 0,
    "chatMessages": 0,
    "users": 0
  }
}
```

## Re-run

```bash
npm run test:perf
# optional: PERF_SEED_PROJECTS=5000 PERF_SEED_NOTIFICATIONS=5000 npm run test:perf
```
