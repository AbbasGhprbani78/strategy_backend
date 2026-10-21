# Local Backend Test Audit

Last updated: 2026-10-12 (Phase 3 — DB perf measurement)

## Executive summary

| Metric | Phase 2 baseline | Phase 3 (env + CI) | Phase 3 (DB perf) |
|--------|------------------|---------------------|-------------------|
| Full local suite | 434 pass | 532 pass / 0 fail / 1 skip | **553 pass / 0 fail / 1 skip** |
| Coverage (statements / branches / functions) | 66.25% / 77.42% / 69.58% | 73.16% / 76.89% / 77.40% | **73.76% / 76.79% / 78.25%** |
| Environment | MySQL local `strategy_proposal2`, Redis `127.0.0.1:6379` | unchanged |

### Phase 3 production changes

| Area | Files |
|------|--------|
| Safe logging helper | `src/utils/safeLog.js` |
| Log cleanup | `IndustryInsightService.js`, `analysisFormService.js`, `strategyPlanService.js`, `projectPlanService.js`, `errorHandler.js`, `conversation.worker.js` |
| Login rate limit | `src/middleware/loginRateLimit.js`, `src/routes/auth.js` |

**New env (optional, defaults shown):**

- `LOGIN_RATE_LIMIT_MAX=8` — failed login attempts per window (per IP + normalized username)
- `LOGIN_RATE_LIMIT_WINDOW_MS=900000` (15 minutes)

Global app limiter (300 / 10 min) unchanged. `app.set("trust proxy", 1)` — ensure reverse proxy sends `X-Forwarded-For` correctly or all clients may share one IP.

### Logs removed or sanitized (summary)

| File | Category | Action |
|------|----------|--------|
| `IndustryInsightService.js` | حساس + بی‌ارزش | حذف STEP/payload/response/headers/config logs؛ فقط متادیتا + `logSafeError` |
| `analysisFormService.js` | حساس | حذف payload/response AI؛ خطا بدون `response.data` |
| `strategyPlanService.js` | حساس | no-op برای payload/response log helpers |
| `projectPlanService.js` | حساس | حذف payload/response؛ duration + `logSafeError` |
| `errorHandler.js` | حساس | لاگ `message/status/code` به‌جای کل `err` |
| `conversation.worker.js` | حساس | خطای update بدون stack کامل |

### Phase 1 baseline (reference)

| Metric | Value |
|--------|--------|
| Initial suite (pre-audit) | 41 test files |
| Phase 1 new test files | **13** |

Framework: Node.js `node:test` + `node:assert/strict` + `supertest`.

## Phase 1 recap (new test files: **13**)

| File | Category |
|------|----------|
| `tests/conversationAnalysisFailure.test.js` | Analysis failure |
| `tests/unit/promptSegmentTemperature.test.js` | Unit |
| `tests/unit/listQueryUtils.test.js` | Unit |
| `tests/unit/normalizeFormData.test.js` | Unit |
| `tests/unit/profileStatus.test.js` | Unit |
| `tests/unit/authUtils.test.js` | Unit |
| `tests/unit/recaptchaVerify.test.js` | Unit |
| `tests/unit/projectDeletionPolicy.test.js` | Unit |
| `tests/unit/errorHandler.test.js` | Unit |
| `tests/unit/rollupScores.test.js` | Unit |
| `tests/validations/strategyPlanQueryValidation.test.js` | Validation |
| `tests/api/healthAnd404.test.js` | API |
| `tests/security/authMiddleware.test.js` | Security |

## Phase 3 high-risk path tests (this batch)

| File | Area |
|------|------|
| `tests/strategy-monitoring/strategyMonitoringCrud.test.js` | Monitoring CRUD, KPI/map validation, IDOR, axios 503 |
| `tests/strategy-monitoring/strategyPlanActiveRoute.test.js` | `GET /api/strategy-plans/active` route → response |
| `tests/error-paths/chatAndUploads.test.js` | Chat AI timeout/5xx, job FAILED, Prisma stub, upload limits |
| `tests/helpers/tier4Scenario.js` | Active BSC plan + map-validation seed helpers |

npm scripts: `test:strategy-monitoring-crud`, `test:error-paths` (included in `test:all`).

## Phase 3 security-extra (this batch)

| File | Area |
|------|------|
| `tests/security/massAssignment.test.js` | Extra fields on project, profile, company user, monitoring, chat |
| `tests/security/idorExtra.test.js` | Monitoring, chat, follow-up, project plan action/access IDOR |
| `tests/security/roleEscalation.test.js` | MEMBER vs COMPANY-only routes |
| `tests/security/jwtSecurity.test.js` | Expired/wrong/alg=none JWT, refresh reuse, logout revoke |
| `tests/security/injectionAndPayload.test.js` | SQL/NoSQL/XSS probes, 30mb limit, deep JSON |
| `tests/security/helpers/securityTestHelpers.js` | Shared mass-assign fields + Helmet assert |

npm script: `test:security-extra` (included in `test:all`).

**Skip / BLOCKED:** «کاربر غیرفعال با توکن معتبر» — مدل `User` فیلد `isActive` ندارد؛ فقط «کاربر حذف‌شده» پوشش داده شد.

## Phase 3 reliability (this batch)

| File | Area |
|------|------|
| `tests/reliability/idempotencyRace.test.js` | Concurrent enqueue/create/delegation/delete |
| `tests/reliability/workerRetryFailure.test.js` | Mock worker retries → FAILED, backoff timers |
| `tests/reliability/gracefulShutdown.test.js` | Server shutdown **skip**; worker hook docs |
| `tests/reliability/transactionRollback.test.js` | Prisma stub mid-flow, partial delegation write |
| `tests/reliability/helpers/reliabilityFixtures.js` | Tier + form + delegation seeds |

npm script: `test:reliability` (included in `test:all`).

**Skip:** `gracefulShutdown.test.js` — HTTP server graceful shutdown (no implementation in `server.js`).

## Phase 3 contracts + OpenAPI (this batch)

| File | Area |
|------|------|
| `tests/contracts/schemas.js` | Yup response envelopes (login, `/me`, projects, inbox, notifications, dashboard, strategy active, chat) + auth/validation errors |
| `tests/contracts/sensitiveFields.js` | Recursive denylist (`password`, `hash`, `token`, …) |
| `tests/contracts/responseContracts.test.js` | HTTP contract assertions (mock chat queue) |
| `tests/contracts/expressRouteCatalog.js` | Express route inventory (mounts mirror `src/app.js`; nested form-collaboration map) |
| `tests/contracts/generateOpenapiYaml.js` | Generator for `docs/openapi.yaml` |
| `tests/contracts/openapiRouteCoverage.test.js` | Parity: every Express API route → OpenAPI path |
| `docs/openapi.yaml` | OpenAPI 3.0 (161 routes); **Swagger UI not wired** |

npm script: `test:contracts` (included in `test:all`).

**Contract coverage:** 9 endpoint groups with dedicated Yup contracts; **154** registered API routes without response-level contract tests (logged by `openapiRouteCoverage.test.js`). OpenAPI documents all **161** collected routes (including `GET /test`).

**Response-shape notes (documented, not “fixed”):**

- Auth middleware errors use `{ status, success, error }`; `errorHandler` uses `{ status, success, message, code?, data? }`; Yup validation often `{ errors: [...] }`; app 404 uses `{ message }` only.
- `GET /api/notification` omits top-level `status` (only `success` + `data`).
- `POST /api/chat` 202 uses flat `{ success, jobId, … }` (not `successResponse` envelope).

Regenerate OpenAPI after route changes: `node tests/contracts/generateOpenapiYaml.js`.

## Phase 3 dead code, env, CI (this batch)

| Deliverable | Path |
|-------------|------|
| Dead code audit (no deletions) | `docs/testing/DEAD_CODE_REPORT.md` (Knip via `npx knip`) |
| Env template | `.env.example` — all `process.env.*` keys under `src/` + `DATABASE_URL`, `PORT`, `NODE_ENV` |
| Env tests | `tests/env/envExampleCoverage.test.js`, `tests/env/productionStartup.test.js` |
| GitHub Actions | `.github/workflows/test.yml` — MySQL 8 + Redis 7, `prisma migrate deploy`, `npm run test:all` |

npm script: `test:env` (included in `test:all`).

**Production env findings (documented in tests, not “fixed”):**

- **Admin:** `ADMIN_COOKIE_SECRET` missing + `NODE_ENV=production` → exit **1** with clear `[admin] FATAL` message (`admin-env.mjs`).
- **Main API:** `server.js` fails DB connect with message; **does not** validate JWT secrets at boot — `require('./src/app')` succeeds without `ACCESS_TOKEN_SECRET_KEY` / `REFRESH_TOKEN_SECRET_KEY`; JWT errors appear at sign/verify time only.

**CI notes:** Node **22** (no `engines` / `.nvmrc` in repo). Workflow uses placeholder CI secrets only. `migrate deploy` runs on disposable `strategy_ci` DB inside the job — not local/shared DB.

## Phase 3 DB performance measurement (this batch)

| Deliverable | Path |
|-------------|------|
| Query count + N+1 guard tests | `tests/perf/queryCount.test.js`, `tests/helpers/queryCountingApp.js`, `tests/helpers/queryPerfFixtures.js` |
| EXPLAIN samples (read-only) | `tests/perf/explainSamples.test.js` |
| Pagination behavior tests | `tests/perf/paginationLimits.test.js` |
| Report | `docs/testing/DB_PERF_FINDINGS.md` |

npm script: `test:query-count` (included in `test:all`).

**Findings (measurement only):** no row-linear SQL N+1 on measured list surfaces; `GET /api/notification` loads full row set in one query; `GET /api/project` accepts `limit=999999`; dashboard ~53 Prisma queries per request (fixed fan-out). Strategy workspace counts via service call when HTTP gate flaked under repeated instrumented app reload (documented in report).

## Phase 3 latency baseline (manual — not in test:all)

| Deliverable | Path |
|-------------|------|
| Large QA seed + scoped cleanup | `tests/perf/seedLarge.js` |
| Serial p50/p95 runner | `tests/perf/runPerfBaseline.js` |
| Report | `docs/testing/PERF_BASELINE.md` |

npm script: `test:perf` (**excluded** from `test:all`). Env: `PERF_SEED_PROJECTS`, `PERF_SEED_NOTIFICATIONS`, `PERF_SEED_CHAT_MESSAGES`, `PERF_WARMUP`, `PERF_SAMPLES`, `PERF_SEED_BATCH_SIZE`.

## Phase 2 additions

### Production / security (allowed changes)

| File | Change |
|------|--------|
| `src/admin-env.mjs` | `resolveAdminCookieSecret()` — no unsafe fallback; **fail-fast** in `NODE_ENV=production` if `ADMIN_COOKIE_SECRET` missing; ephemeral dev secret + warning otherwise |
| `src/admin.mjs` | Import `resolveAdminCookieSecret` from `admin-env.mjs` |
| `src/utils/recaptchaVerify.js` | Already without response logging (Phase 2 adds regression tests) |

**Deploy requirement:** set `ADMIN_COOKIE_SECRET` to a long random string in production/staging AdminJS environments.

### New test files (Phase 2: **12** + helper)

| File | Area |
|------|------|
| `tests/helpers/tier4Scenario.js` | Tier-4 unlocked/locked fixtures |
| `tests/chat/chatQueue.service.test.js` | Enqueue, dedup, 404 |
| `tests/chat/chatService.test.js` | Mocked axios AI, job status FAILED |
| `tests/chat/chatApi.test.js` | HTTP 202, auth, job isolation |
| `tests/strategy-monitoring/strategyMonitoringAccess.test.js` | Tier-4 gate, framework validation, role gates |
| `tests/uploads/profileAndCompanyUpload.test.js` | Multer MIME/role/ filename |
| `tests/security/uploadsPathTraversal.test.js` | `/uploads` traversal → no file leak |
| `tests/comments/commentsCrud.test.js` | Create/delete, IDOR |
| `tests/api/readOnlyRoutes.test.js` | Config, dashboard, featured analysis |
| `tests/insight/insightServices.test.js` | Insight cache + mocked 5xx; industry timeout |
| `tests/security/logLeakage.test.js` | Password / reCAPTCHA not in console |
| `tests/security/rateLimitLogin.test.js` | Documents global limiter (no dedicated login throttle) |
| `tests/admin/adminCookieSecret.test.mjs` | Admin cookie secret resolver |

### npm audit review (`npm audit --omit=dev`) — **OPEN / REVIEW** (not auto-fixed)

Totals: **1 critical, 20 high**, 48 moderate, 4 low (73 total).

| Package | Severity | Dependency path | API-facing? | Fix available? |
|---------|----------|-----------------|-------------|----------------|
| `proxy-addr` | **critical** | `express` → `proxy-addr` | **Yes** (all HTTP) | Review npm advisory / Express bump |
| `axios` | high | Direct + `adminjs` | **Yes** (outbound HTTP) | Yes (semver-major via adminjs chain) |
| `@prisma/config` | high | `prisma` → `@prisma/config` → `deepmerge-ts` | **Yes** (ORM CLI/runtime) | Yes (major prisma pin) |
| `deepmerge-ts` | high | via `@prisma/config` | **Yes** | Yes |
| `@google-cloud/storage` | high | Transitive (Admin upload stack) | Admin-only | Yes |
| `csurf` | high/moderate | Direct dependency | Low (not wired on main API routes) | Review replacement |
| Most `@tiptap/*`, `adminjs`, `@adminjs/*` | moderate/high | AdminJS bundle | Admin-only | Major AdminJS downgrade suggested by audit |

Commands used: `npm audit --omit=dev --json`, `npm ls proxy-addr axios csurf`.

### Migration dry-run

**BLOCKED** — `DATABASE_URL` points to shared local DB `strategy_proposal2` on `localhost`, not a disposable Docker-only database. No `migrate reset` executed.

## Blocked / stage-only (unchanged)

- Live AI E2E (real `strategy.ratorai.com` chat/insight URLs in workers)
- HTTPS / reverse-proxy rate-limit behavior
- Dedicated login brute-force throttle (only global 300 req / 10 min on app)
- AdminJS UI E2E
- Load / chaos / soak

## Known defects surfaced by tests (not fixed in production)

| Severity | Issue |
|----------|--------|
| Info | `chatController.createChat` uses `userId: req.user.companyId` — **intentional** (conversation scoped to company) |
| Medium | `GET /api/comment/` controller reads `req.params.projectId` but route has no `:projectId` |
| Low | Login whitespace username → 404 (documented in `inputValidation.test.js`) |
| Low | `POST /api/companyuser/licenseCertificates` without `attachmentFile` returns **201** (`chatAndUploads.test.js`) |
| **Medium** | Concurrent delegation submit: parallel `upsert` → **P2002 / 500** (`idempotencyRace.test.js`); needs transaction or catch P2002 |
| **Medium** | `server.js` no graceful shutdown (`SIGTERM`, `server.close`, `prisma.$disconnect`) |
| **Medium** | `submitMyCollaborationResponseService`: upsert + delegation update **not in one transaction** — partial state on mid-failure (`transactionRollback.test.js`) |
| Info | Concurrent `DELETE /api/project/:id`: multiple **200** before 404 (idempotent delete race) |
| Info | Strategy monitoring active routes require **COMPANY** role (`STRATEGY_COMPANY_ONLY` for MEMBER) |
| Info | `/uploads/../…` normalizes to app 404 JSON — file content not exposed (verified) |

## Commands

```bash
npm run test:all
npm run test:chat
npm run test:uploads
npm run test:strategy-monitoring
npm run test:strategy-monitoring-crud
npm run test:error-paths
npm run test:security-extra
npm run test:reliability
npm run test:contracts
npm run test:env
npm run test:query-count
npm run test:perf
npm run test:comments
npm run test:insight
npm run test:admin-env
npm run test:coverage
npm audit --omit=dev
```
