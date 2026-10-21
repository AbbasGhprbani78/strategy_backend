# Test Coverage Matrix

## Status legend

| Status | Meaning |
|--------|---------|
| **PASS** | Executed locally and passing |
| **PARTIAL** | Some scenarios covered (e.g. mocked queue, not live worker soak) |
| **BLOCKED** | Cannot run safely locally |
| **NOT IMPLEMENTED** | No automated test |
| **REVIEW** | Manual review / audit only (e.g. npm audit) |
| **Stage** | Requires deployed infrastructure |
| **Local+Stage** | Meaningful in both |

Environment: **Local** unless noted.

| Module/Feature | Test Category | Scenario | Test File | Environment | Status | Priority |
|----------------|---------------|----------|-----------|-------------|--------|----------|
| Chat | Queue | Enqueue + dedup | `tests/chat/chatQueue.service.test.js` | Local | PASS | P0 |
| Chat | Service | AI success/400/5xx (mock axios) | `tests/chat/chatService.test.js` | Local | PASS | P0 |
| Chat | API | POST 202, auth, job isolation | `tests/chat/chatApi.test.js` | Local | PASS | P0 |
| Chat | Worker | Live BullMQ worker soak | — | Stage | BLOCKED | P1 |
| Strategy monitoring | API | Tier-4 lock 403 | `tests/strategy-monitoring/strategyMonitoringAccess.test.js` | Local | PASS | P0 |
| Strategy monitoring | API | Invalid framework 400 (unlocked) | `tests/strategy-monitoring/strategyMonitoringAccess.test.js` | Local | PASS | P0 |
| Strategy monitoring | API | MEMBER STRATEGY_COMPANY_ONLY | `tests/strategy-monitoring/strategyMonitoringAccess.test.js` | Local | PASS | P1 |
| Strategy monitoring | API | COMPANY passes role gate | `tests/strategy-monitoring/strategyMonitoringAccess.test.js` | Local | PASS | P1 |
| Strategy monitoring | API | Full monitoring CRUD workflow (active BSC) | `tests/strategy-monitoring/strategyMonitoringCrud.test.js` | Local | PASS | P0 |
| Strategy monitoring | API | IDOR / 404 / validation / map AI 503 | `tests/strategy-monitoring/strategyMonitoringCrud.test.js` | Local | PASS | P0 |
| Strategy plans | API | `GET /active` route + framework query validation | `tests/strategy-monitoring/strategyPlanActiveRoute.test.js` | Local | PASS | P1 |
| Strategy plans | API | Invalid framework on `/active` | `tests/strategy-monitoring/strategyMonitoringAccess.test.js` | Local | PASS | P1 |
| Chat | API/Service | Timeout, 5xx, empty body, job FAILED/COMPLETED | `tests/error-paths/chatAndUploads.test.js` | Local | PASS | P1 |
| Uploads | Integration | Missing file, oversize, fake MIME | `tests/error-paths/chatAndUploads.test.js` | Local | PARTIAL | P1 |
| Uploads | Integration | PDF ok, bad MIME, role 403 | `tests/uploads/profileAndCompanyUpload.test.js` | Local | PASS | P1 |
| Uploads | Security | Path traversal `/uploads` | `tests/security/uploadsPathTraversal.test.js` | Local | PASS | P0 |
| Comments | API | Create, validation, IDOR, delete ACL | `tests/comments/commentsCrud.test.js` | Local | PARTIAL | P1 |
| Comments | API | List GET (route param bug) | — | Local | NOT IMPLEMENTED | P2 |
| API contracts | Contract | Login, `/me`, projects, inbox, notifications, dashboard, strategy active, chat + sensitive fields | `tests/contracts/responseContracts.test.js` | Local | PARTIAL | P1 |
| API docs | Contract | Express routes ⊆ `docs/openapi.yaml` | `tests/contracts/openapiRouteCoverage.test.js` | Local | PASS | P1 |
| Config | Env | `.env.example` covers all `src/` `process.env` keys | `tests/env/envExampleCoverage.test.js` | Local | PASS | P1 |
| Config | Env | Production missing-secret behavior (child process) | `tests/env/productionStartup.test.js` | Local | PASS | P1 |
| CI | Integration | MySQL + Redis + migrate deploy + `test:all` | `.github/workflows/test.yml` | GitHub | NOT RUN LOCALLY | P1 |
| Maintenance | Audit | Dead code / unused deps (Knip) | `docs/testing/DEAD_CODE_REPORT.md` | Local | REVIEW | P2 |
| Performance | DB | List endpoint Prisma query counts (5/50/200 QA rows) | `tests/perf/queryCount.test.js` | Local | PASS | P1 |
| Performance | DB | EXPLAIN samples (read-only) | `tests/perf/explainSamples.test.js` | Local | PASS | P2 |
| Performance | API | Pagination limits / abuse cases | `tests/perf/paginationLimits.test.js` | Local | PARTIAL | P2 |
| Performance | Docs | Query / EXPLAIN / pagination report | `docs/testing/DB_PERF_FINDINGS.md` | Local | REVIEW | P2 |
| Performance | Manual | Large seed + p50/p95 baseline (serial) | `npm run test:perf`, `docs/testing/PERF_BASELINE.md` | Local | REVIEW | P2 |
| Dashboard | API | Auth, framework validation, shape | `tests/api/readOnlyRoutes.test.js`, `tests/contracts/responseContracts.test.js` | Local | PASS | P2 |
| Config | API | Enums + revenue-centers | `tests/api/readOnlyRoutes.test.js` | Local | PASS | P2 |
| Featured analysis | API | List without 500 | `tests/api/readOnlyRoutes.test.js` | Local | PASS | P3 |
| Insight | Service | Cache hit, 5xx sync (mock) | `tests/insight/insightServices.test.js` | Local | PASS | P2 |
| Industry insight | Service | Timeout → null (mock) | `tests/insight/insightServices.test.js` | Local | PASS | P2 |
| Auth | Security | Log password/JWT/refresh/AI/recaptcha | `tests/security/logLeakage.test.js` | Local | PASS | P1 |
| Auth | Security | Login limiter 429 / skip success / isolation | `tests/security/rateLimitLogin.test.js` | Local | PASS | P1 |
| Auth | Security | JWT expired/wrong/alg=none, refresh reuse/logout | `tests/security/jwtSecurity.test.js` | Local | PASS | P0 |
| API | Security | Mass assignment ignored on create/update | `tests/security/massAssignment.test.js` | Local | PASS | P0 |
| API | Security | IDOR monitoring/chat/follow-up/plan access | `tests/security/idorExtra.test.js` | Local | PASS | P0 |
| API | Security | MEMBER role escalation blocked | `tests/security/roleEscalation.test.js` | Local | PASS | P0 |
| API | Security | Injection/XSS + payload >30mb / deep JSON | `tests/security/injectionAndPayload.test.js` | Local | PASS | P1 |
| Reliability | Concurrency | Enqueue dedup, parallel create/delete | `tests/reliability/idempotencyRace.test.js` | Local | PASS | P0 |
| Reliability | Concurrency | Delegation submit race (P2002 documented) | `tests/reliability/idempotencyRace.test.js` | Local | PARTIAL | P1 |
| Reliability | Worker | Retry ×3 → FAILED (mock, no live Redis worker) | `tests/reliability/workerRetryFailure.test.js` | Local | PASS | P1 |
| Reliability | Ops | Graceful HTTP shutdown | `tests/reliability/gracefulShutdown.test.js` | Stage/Linux | BLOCKED | P1 |
| Reliability | Data | Transaction / partial-write detection | `tests/reliability/transactionRollback.test.js` | Local | PASS | P1 |
| Admin | Security | Cookie secret resolver | `tests/admin/adminCookieSecret.test.mjs` | Local | PASS | P1 |
| reCAPTCHA | Unit | No Google body in console | `tests/unit/recaptchaVerify.test.js` | Local | PASS | P1 |
| Dependencies | Security | npm audit prod deps | Manual / audit doc | Local | REVIEW | P1 |
| Database | Migration | Fresh reset on disposable DB | — | Local | BLOCKED | P1 |
| Analysis / conversation | Queue | Duplicate enqueue | `tests/conversationEnqueueDuplicate.test.js` | Local | PASS | P0 |
| Redis / BullMQ | Integration | Chat/conversation mocked enqueue | `tests/chat/*`, conversation tests | Local | PARTIAL | P1 |
| Strategy plans | E2E | Full AI map/KPI workflow | — | Stage | BLOCKED | P0 |
| AdminJS | UI/E2E | Admin panel flows | — | Stage | NOT IMPLEMENTED | P2 |
| Performance | Load | Inbox/project list | — | Stage | BLOCKED | P2 |

*(Earlier Phase 1 rows for auth, inbox, project access, security IDOR, etc. remain **PASS** — see git history or Phase 1 audit.)*

## Untested critical gaps (after Phase 2)

1. **Live chat worker** with real Redis job completion on shared queue (stage / isolated Redis DB)
2. ~~**Full strategy monitoring CRUD**~~ — covered in `strategyMonitoringCrud.test.js` (OKR table approve E2E still stage)
3. **Comment list GET** until route/controller contract fixed
4. **Dedicated auth brute-force rate limit** (product decision)
5. **npm audit remediation** for `proxy-addr` / `axios` / `prisma` chain (no auto-fix applied)
