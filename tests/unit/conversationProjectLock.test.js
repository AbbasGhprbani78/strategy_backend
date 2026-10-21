const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  withProjectEnqueueLock,
  withProjectRunLock,
  tryAcquireLock,
  releaseLock,
  DEFAULT_RUN_LOCK_MS,
} = require("../../src/utils/conversationProjectLock");
const { ANALYSIS_AXIOS_TIMEOUT_MS } = require("../../src/config/analysisAiConfig");

const createMockRedis = () => {
  const store = new Map();

  return {
    store,
    set: async (key, value, pxFlag, ttlMs, nxFlag) => {
      if (pxFlag !== "PX" || nxFlag !== "NX") {
        throw new Error("unexpected SET signature");
      }
      if (store.has(key)) {
        return null;
      }
      store.set(key, { value, expiresAt: Date.now() + ttlMs });
      return "OK";
    },
    eval: async (_script, _numKeys, key, token) => {
      const entry = store.get(key);
      if (entry && entry.value === token) {
        store.delete(key);
        return 1;
      }
      return 0;
    },
  };
};

describe("conversationProjectLock", () => {
  it("releases lock only for the owner token", async () => {
    const redisClient = createMockRedis();
    const key = "conversation:lock:test";

    const tokenA = await tryAcquireLock(key, 5000, redisClient);
    assert.ok(tokenA);

    const tokenB = await tryAcquireLock(key, 5000, redisClient);
    assert.equal(tokenB, null);

    await releaseLock(key, "wrong-token", redisClient);
    assert.ok(redisClient.store.has(key));

    await releaseLock(key, tokenA, redisClient);
    assert.equal(redisClient.store.has(key), false);

    const tokenC = await tryAcquireLock(key, 5000, redisClient);
    assert.ok(tokenC);
  });

  it("withProjectEnqueueLock serializes concurrent callers", async () => {
    const redisClient = createMockRedis();
    const projectId = "project-lock-serialize";
    let concurrent = 0;
    let maxConcurrent = 0;

    const work = () =>
      withProjectEnqueueLock(
        projectId,
        async () => {
          concurrent += 1;
          maxConcurrent = Math.max(maxConcurrent, concurrent);
          await new Promise((r) => setTimeout(r, 20));
          concurrent -= 1;
        },
        { redisClient },
      );

    await Promise.all([work(), work(), work()]);
    assert.equal(maxConcurrent, 1);
  });

  it("run lock TTL exceeds single AI HTTP attempt timeout (overlap guard)", () => {
    assert.ok(
      DEFAULT_RUN_LOCK_MS > ANALYSIS_AXIOS_TIMEOUT_MS,
      "run lock should outlive one axios attempt unless lease renewal is added",
    );
  });

  it("withProjectRunLock throws when lock is busy", async () => {
    const redisClient = createMockRedis();
    const projectId = "project-run-busy";

    await withProjectRunLock(
      projectId,
      async () => {
        await assert.rejects(
          () =>
            withProjectRunLock(projectId, async () => "never", {
              redisClient,
            }),
          (err) => err.code === "CONVERSATION_RUN_LOCK_BUSY",
        );
      },
      { redisClient },
    );
  });
});
