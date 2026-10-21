# Analysis AI — HTTP retries (backend-owned)

> **Architecture:** Backend coordination is described in [CONVERSATION_STEP_BACKEND.md](./CONVERSATION_STEP_BACKEND.md). Correctness does **not** depend on AI features.

## HTTP timeout

Each axios call uses `ANALYSIS_AXIOS_TIMEOUT_MS` (**300000 ms**) — **per BullMQ attempt**, not per job lifetime.

## Transient errors (502 / 503 / 504)

- Worker rethrows → BullMQ retries the **same job** (`attemptsMade` increases).
- Settings: `attempts: 3`, exponential backoff from `5000 ms` (`conversation.queue.js`).
- **504 does not mean** “AI definitely did not process” or “AI definitely did process”. Backend only reacts to HTTP failure.

## Duplicate POST on retry

Each retry may send another POST with the same business body. Mitigation is **backend-side** (locks, dedupe, stale guard), not AI dedupe.

## `X-Analysis-Request-Id`

Optional header for **observability / tracing** only (`analysisAiHttpContext.js`).

- Format: `{projectId}:{jobId}:{attemptsMade}:{endpoint}`
- **Not** used for correctness; AI is not required to interpret it.
