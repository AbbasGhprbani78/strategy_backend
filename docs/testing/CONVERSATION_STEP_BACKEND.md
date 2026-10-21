# Conversation-step — backend coordination (AI-independent)

The analysis AI is a **stateless HTTP service**. Backend owns correctness for enqueue, execution order, retries, timeouts, and DB transitions. **Nothing in this flow assumes AI idempotency, deduplication, or internal request state.**

## What the backend guarantees

| Concern | Implementation |
|--------|----------------|
| No duplicate enqueue (race) | Redis `withProjectEnqueueLock` + active job dedupe |
| One incompatible `conversation-step` at a time | Redis `withProjectRunLock` per `projectId` |
| Workflow order | `handleConversationStepService` + stale guard vs live DB |
| HTTP timeout | `300000 ms` **per attempt** (`analysisAiConfig.js`) |
| Retries | BullMQ `attempts: 3`, exponential backoff from `5000 ms` |
| Stale jobs | Skip before AI; optional status reconcile |
| DB writes | Conditional updates where applicable |

## AI contract (unchanged)

- Endpoints: `analyze`, `full_analyze`, `extractor` — same payloads as today.
- **No** Idempotency-Key, AI-side dedupe, or status polling required from AI.

## `X-Analysis-Request-Id` (observability only)

Optional header: `{projectId}:{jobId}:{attemptsMade}:{endpoint}`.

- Used for **logs/tracing** only.
- **Does not** affect backend correctness.
- Backend **does not** expect AI to read or dedupe on this header.
- Retries remain valid if AI ignores the header.

## HTTP 502 / 503 / 504

Treated as **transient** for BullMQ: rethrow → same job, `attemptsMade` increments.

- **Do not** infer whether AI started or finished work from 504.
- Backend only follows: request failed → attempt failed → retry same job.

See also: [ANALYSIS_AI_IDEMPOTENCY.md](./ANALYSIS_AI_IDEMPOTENCY.md) (HTTP/retry notes).

## Same job retry vs new enqueue

| Pattern | Meaning |
|---------|---------|
| Same `jobId`, higher `attemptsMade` | BullMQ retry |
| New `jobId` | New `conversationQueue.add` |

Logs should include both fields to distinguish them.

## Extractor

`final-output-extractor` is intentionally **outside** the conversation **run** lock. It may run while a conversation job is queued; enqueue dedupe still applies when an active conversation job exists.

## Tests

- `tests/reliability/conversationJobCoordination.test.js`
- `tests/reliability/conversationWorkerGuard.test.js`
- `tests/reliability/conversationBullmqRetry.test.js`
- `tests/reliability/idempotencyRace.test.js`

### Suggested manual integration (not in CI by default)

Two worker processes + real Redis: run `npm run worker:conversation` twice and verify run lock prevents overlapping `conversation-step` execution on one project.
