const crypto = require("crypto");
const defaultRedis = require("../configs/redis");

/** @type {typeof defaultRedis | null} */
let redisClientOverride = null;

const getRedisClient = () => redisClientOverride ?? defaultRedis;

const setRedisClientForTests = (client) => {
  redisClientOverride = client;
};

const resetRedisClientForTests = () => {
  redisClientOverride = null;
};

const RELEASE_IF_OWNER_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

const DEFAULT_ENQUEUE_LOCK_MS = 30_000;
const DEFAULT_RUN_LOCK_MS = 300_000;
const DEFAULT_ENQUEUE_LOCK_WAIT_MS = 5_000;
const ENQUEUE_LOCK_SPIN_MS = 25;

const generateLockToken = () => crypto.randomUUID();

/**
 * @returns {Promise<string|null>} lock token or null if not acquired
 */
const tryAcquireLock = async (key, ttlMs, client = getRedisClient()) => {
  const token = generateLockToken();
  let result;
  try {
    result = await client.set(key, token, "PX", ttlMs, "NX");
  } catch (cause) {
    const err = new Error("Redis lock unavailable");
    err.statusCode = 503;
    err.code = "CONVERSATION_REDIS_LOCK_FAILED";
    err.cause = cause;
    throw err;
  }
  return result === "OK" ? token : null;
};

const releaseLock = async (key, token, client = getRedisClient()) => {
  if (!token) {
    return;
  }

  await client.eval(RELEASE_IF_OWNER_LUA, 1, key, token);
};

const enqueueLockKey = (projectId) =>
  `conversation:lock:enqueue:${projectId}`;

const runLockKey = (projectId) => `conversation:lock:run:${projectId}`;

/**
 * Runs fn while holding the per-project enqueue lock. Throws if lock busy or Redis fails.
 */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const acquireLockWithWait = async (key, ttlMs, client, maxWaitMs) => {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const token = await tryAcquireLock(key, ttlMs, client);
    if (token) {
      return token;
    }
    await sleep(ENQUEUE_LOCK_SPIN_MS);
  }
  return null;
};

const withProjectEnqueueLock = async (projectId, fn, options = {}) => {
  const ttlMs = options.ttlMs ?? DEFAULT_ENQUEUE_LOCK_MS;
  const waitMs = options.waitMs ?? DEFAULT_ENQUEUE_LOCK_WAIT_MS;
  const client = options.redisClient ?? getRedisClient();
  const key = enqueueLockKey(projectId);
  const token = await acquireLockWithWait(key, ttlMs, client, waitMs);

  if (!token) {
    const err = new Error("Conversation enqueue lock is busy");
    err.statusCode = 429;
    err.code = "CONVERSATION_ENQUEUE_LOCK_BUSY";
    throw err;
  }

  try {
    return await fn();
  } finally {
    await releaseLock(key, token, client);
  }
};

/**
 * Runs fn while holding the per-project analysis run lock (conversation-step only).
 */
const withProjectRunLock = async (projectId, fn, options = {}) => {
  const ttlMs = options.ttlMs ?? DEFAULT_RUN_LOCK_MS;
  const client = options.redisClient ?? getRedisClient();
  const key = runLockKey(projectId);
  const token = await tryAcquireLock(key, ttlMs, client);

  if (!token) {
    const err = new Error("Project analysis is already running");
    err.statusCode = 409;
    err.code = "CONVERSATION_RUN_LOCK_BUSY";
    throw err;
  }

  try {
    return await fn();
  } finally {
    await releaseLock(key, token, client);
  }
};

module.exports = {
  DEFAULT_ENQUEUE_LOCK_MS,
  DEFAULT_RUN_LOCK_MS,
  enqueueLockKey,
  runLockKey,
  tryAcquireLock,
  releaseLock,
  withProjectEnqueueLock,
  withProjectRunLock,
  generateLockToken,
  setRedisClientForTests,
  resetRedisClientForTests,
};
