# Stage Tests Backlog

Tests that cannot be safely or meaningfully completed in the local dev environment. Run against **staging** with isolated test tenants and non-production secrets.

## Post-deployment smoke

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| API liveness | Stage URL, health route | `GET /test` → 200 OK |
| Auth cookie on HTTPS | Stage TLS + frontend origin | Login from stage UI; verify `Secure` + `SameSite=None` cookies |
| Redis + workers alive | SSH/monitoring | Confirm `worker:chat` and `worker:conversation` processes; queue depth near zero after idle |
| Admin panel | `ADMIN_PORT`, `ADMIN_ROOT_PATH` | Login, list resource, no 500 on dashboard |

## Network and platform

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| Reverse proxy headers | nginx/Apache in front of Node | Verify `trust proxy` rate-limit behavior behind LB |
| TLS/HSTS/cipher suite | Stage domain | SSL Labs or internal scan — not local |
| CORS from production frontend origin | Stage API + prod/stage SPA URL | Preflight `OPTIONS` from allowed vs blocked origins |
| Request body limit 30MB | Proxy + Express | Upload boundary file through full stack |

## External integrations (real)

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| Strategy AI pipeline E2E | `STRATEGY_AI_URL`, Tier-4 unlocked company | Create project → analysis → `FINAL_ANALYSIS` |
| Project plan AI | `PROJECT_PLAN_AI_URL` | Generate plan actions end-to-end |
| Chat worker AI | Chat queue + worker on stage | Submit chat goal; verify persisted response (local API/queue covered with mocks in `tests/chat/*`) |
| Google reCAPTCHA login | `RECAPTCHA_SECRET_KEY`, frontend site key | Enable middleware on `/api/auth/login`; valid/invalid token |
| Industry insight / insight APIs | Upstream model availability | Timeout and 5xx handling |

## Data and migrations

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| Migration on copy of stage data | Disposable DB clone | Never on production; restore clone after test |
| Backup/restore drill | DBA runbook | Restore MySQL snapshot; verify app boot |
| Seed on empty stage DB | Migration baseline | Run seeds; smoke login |

## Security (deployed)

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| DAST | Stage URL, auth test accounts | OWASP ZAP baseline scan with scoped URLs |
| IDOR on real multi-tenant data | Two stage companies | Manual or scripted — read-only test data |
| Rate limit under load | Stage API | Light load only; watch 429 on `/api/auth/login` |
| File download path traversal | Stage `/uploads`, admin download | Local static `/uploads` traversal covered in `tests/security/uploadsPathTraversal.test.js`; repeat behind CDN/proxy on stage |
| Pen test | Third-party engagement | Out of scope for local automation |

## Performance and reliability

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| Load test inbox/project list | k6/Locust, stage | Start ≤50 VUs; monitor MySQL connections |
| Soak test workers | 24h stage | Job failure rate, Redis memory |
| Chaos: Redis restart | Stage maintenance window | In-flight jobs retry or fail gracefully |
| Chaos: AI timeout | Fault injection on stage mock | Projects → `FAILED`; retry endpoint works |
| HTTP graceful shutdown (SIGTERM) | Linux stage/process manager | `server.js` has no `SIGTERM`/`server.close()`/`prisma.$disconnect()` — child-process drain test skipped locally; Windows SIGTERM differs from Linux |
| Worker graceful shutdown under load | Stage workers + Redis | Local tests only assert `worker.close()` hooks in source; full in-flight job drain on stage |

## Observability

| Scenario | Prerequisites | Guidance |
|----------|---------------|----------|
| Log aggregation | Winston → collector | No JWT/password in log lines |
| Alerts on queue depth | Monitoring | Alert if failed jobs > threshold |
| Deployment rollback | CI/CD | Roll back release; rerun smoke suite |

## Release gate (recommended minimum)

1. Stage smoke (API, login, one analysis or strategy read-only path)
2. CORS + HTTPS cookie check from stage frontend
3. Worker heartbeat + zero stuck jobs
4. Review npm audit deltas for API-facing packages
5. Manual spot-check Tier-4 / monitoring-gated routes for regressions
