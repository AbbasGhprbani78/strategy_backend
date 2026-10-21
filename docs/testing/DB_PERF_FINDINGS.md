# DB / list-endpoint performance findings (measurement only)

Generated: 2026-10-12  
Environment: local Windows, MySQL `strategy_proposal2`, Redis local.  
**No migrations, no indexes added** (Phase 3 rules).

## Methodology

| Item | Detail |
|------|--------|
| Query counting | Dedicated `PrismaClient` with `log: [{ emit: 'event', level: 'query' }]` injected via test module cache (`tests/helpers/queryCountingApp.js`) — **production `src/prismaClient.js` unchanged** |
| Cardinality | QA fixtures with prefix `__qa_test__` / `__qa_test__qperf_*`; sizes **5 / 50 / 200** rows |
| HTTP page size | Fixed `limit=20` (where applicable) so growth in SQL count indicates N+1, not larger `take` |
| External HTTP | `axios` stubbed for dashboard industry/insight and `GET /api/chat` history |
| Tests | `npm run test:query-count` → `tests/perf/*.test.js` |

---

## A) Query counts (Prisma `query` events per request)

| Endpoint / surface | 5 rows | 50 rows | 200 rows | Linear with rows? | Notes |
|--------------------|--------|---------|----------|-------------------|--------|
| `GET /api/project/` (COMPANY) | 9 | 9 | 9 | **No** | `findMany` + `count` + access helper; page size fixed |
| `GET /api/inbox/project-access?direction=received` | 6 | 6 | 6 | **No** | Paginated `ProjectAccess` + `count` |
| `GET /api/notification/` | 2 | 2 | 2 | **No** (SQL) | Single `findMany` — **returns all rows** (pagination gap, see C) |
| `GET /api/dashboard/?framework=BSC` | 53 | 53 | 53 | **No** | High fixed fan-out (`Promise.all` sub-services), not row-linear |
| `GET /api/strategy-plans/workspace` | 6 | 6 | 6 | **No** | Measured via **`getStrategyPlansWorkspaceService`** (see below) |
| `GET /api/chat/` (DB only) | 1 | 1 | 1 | **No** | History from mocked axios; auth ~1 query |

### N+1 conclusion

No **SQL N+1** (query count growing ~linearly with table cardinality at fixed page size) was observed on the surfaces above.

### Guard tests (`tests/perf/queryCount.test.js`)

Ceiling assertions enforce flat counts at 200 rows (dashboard allowed ≤ 60 because of fixed ~53 queries). If a future change introduces row-linear SQL, tests should **fail or `test.skip`** with an explicit N+1 note — do not raise ceilings without investigation.

### Strategy workspace HTTP note (PARTIAL)

After several instrumented-app requests in one suite, `GET /api/strategy-plans/workspace` sometimes returned **403** (Tier-4 monitoring gate) while `isMonitoringUnlocked(companyId)` was still **true** for the same fixture. Counts for strategy plans use the **service layer** with the same instrumented Prisma client to avoid a false-negative on HTTP wiring. Re-run isolated: HTTP **200** with fresh fixture + query-count app.

---

## B) EXPLAIN (read-only samples)

Representative SQL (QA `companyId` / `userId`), MySQL 8:

| Table(s) | Query / endpoint | type | rows (est.) | key used | Suggested index (report only) |
|----------|------------------|------|-------------|----------|--------------------------------|
| `Project` | Company project list (`companyId`, `ORDER BY createdAt`, `LIMIT 20`) | ref | ~100 | `Project_companyId_idx` | Composite `(companyId, createdAt)` could avoid **Using filesort** |
| `ProjectAccess` + `Project` | Inbox received (`userId`, join `project.companyId`) | ref + eq_ref | ~100 / ~11 | `ProjectAccess_userId_idx`, `PRIMARY` | Optional `(userId, createdAt)` for sort; FK join uses PK |
| `Notification` | All notifications for user (`userId`, sort `isRead`, `createdAt`) | ref | ~100 | `Notification_userId_isRead_idx` | **Using filesort** on sort; consider index aligned with `ORDER BY` if list stays unbounded |

Filter columns `companyId`, `projectId`, `userId` are backed by existing Prisma schema indexes (`@@index` / FK). No migration written in this phase.

---

## C) Pagination audit (list endpoints)

Legend: **Clamp** = `parseListQuery` or equivalent caps `limit`; **Reject** = Yup/max validation → 400; **None** = accepts large limit or returns full table.

### Uses `parseListQuery` (default 10–20, **max 50**)

| Endpoint | Default limit | Max limit | limit=999999 | Invalid limit |
|----------|---------------|-----------|--------------|---------------|
| `GET /api/inbox/*` (access, strategy-plan, project-plan, form-delegations) | 20 | 50 | **Reject 400** (Yup) | 400 / validation |
| `GET /api/strategy-plans/workspace` | 10 | 50 | **Reject 400** (Yup) | 400 |
| `GET /api/strategy-plans/shared-with-me` | 20 | 50 | Clamp/Reject via validation | per schema |
| `GET /api/project-plans/shared-with-me` | 20 | 50 | per schema | per schema |
| Strategy monitoring list routes using `parseListQuery` | 20 | 50 | per schema | per schema |

### Custom parsing — **no max cap** (risk)

| Endpoint | Default | limit=999999 | Negative / non-numeric |
|----------|---------|--------------|-------------------------|
| `GET /api/project/` | 10 | **Accepted** (returns pagination.limit=999999) | `abc` → default 10; `-1` → **1** (Math.max) |
| `GET /api/project/myproject` | 10 | **No max** (same pattern) | same |
| `GET /api/project/strategy-flow` | via validation | see strategy flow schema | see tests |
| `GET /api/bookmark/` | 10 | **No max** | parseInt pattern |
| `GET /api/illustrated/` | 10 | **No max** | parseInt pattern |
| `GET /api/follow-up/` | 10 | **No max** | parseInt pattern |
| `GET /api/companyuser/` (list) | varies | review controller | review |

### **No pagination — full collection**

| Endpoint | Behavior |
|----------|----------|
| `GET /api/notification/` | `findMany` all rows for user — **severity: medium** for large inboxes |
| `GET /api/chat/` | External history (not DB list); DB cost flat |
| `GET /api/config`, `GET /api/analysis-categories`, many enum-style reads | Small static sets |
| `GET /api/featuredanalysis/` | List without `parseListQuery` — review size |
| `GET /api/comment/` | Paginated in service but route param bug elsewhere — **out of scope** (Phase 3) |

### Verified in tests (`tests/perf/paginationLimits.test.js`)

- Project list accepts `limit=999999`.
- Inbox / strategy workspace **reject** `limit=999999` with **400** + `errors[]`.
- Inbox accepts `limit=50` at boundary.

---

## Re-run

```bash
npm run test:query-count
```

---

## Follow-ups (not done in this phase)

1. Add **maxLimit** to project/bookmark/illustrated/follow-up list parsers (production change — report only).
2. Paginate `GET /api/notification` (production change).
3. Consider composite indexes for sort columns flagged with **Using filesort** (DBA migration — out of scope).
