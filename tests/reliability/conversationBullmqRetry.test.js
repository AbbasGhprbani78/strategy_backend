const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

/**
 * Documents BullMQ retry semantics: same jobId, incrementing attemptsMade.
 * Full worker integration uses the same contract (no new job on transient HTTP failure).
 */
describe("conversation BullMQ retry semantics", () => {
  it("retries use the same jobId with attemptsMade increment (502 then success)", async () => {
    const maxAttempts = 3;
    const jobId = "283";
    let attemptsMade = 0;
    const attemptsLog = [];

    const processAttempt = async () => {
      attemptsLog.push({ jobId, attemptsMade });
      if (attemptsMade === 0) {
        const err = new Error("502");
        err.statusCode = 502;
        throw err;
      }
      return { ok: true };
    };

    let lastError;
    while (attemptsMade < maxAttempts) {
      try {
        const result = await processAttempt();
        assert.deepEqual(result, { ok: true });
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        attemptsMade += 1;
      }
    }

    assert.equal(lastError, null);
    assert.equal(attemptsLog.length, 2);
    assert.equal(attemptsLog[0].jobId, "283");
    assert.equal(attemptsLog[1].jobId, "283");
    assert.equal(attemptsLog[0].attemptsMade, 0);
    assert.equal(attemptsLog[1].attemptsMade, 1);
  });
});
