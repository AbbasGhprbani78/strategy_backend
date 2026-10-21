const {
  withProjectEnqueueLock: realWithProjectEnqueueLock,
  withProjectRunLock: realWithProjectRunLock,
  tryAcquireLock,
  releaseLock,
} = require("../../../src/utils/conversationProjectLock");

const createMockRedisForTests = () => {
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

module.exports = {
  createMockRedisForTests,
  withProjectEnqueueLock: realWithProjectEnqueueLock,
  withProjectRunLock: realWithProjectRunLock,
  tryAcquireLock,
  releaseLock,
};
