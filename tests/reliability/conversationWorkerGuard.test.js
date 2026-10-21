const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  isStaleConversationJob,
} = require("../../src/utils/conversationJobGuard");
const { ANALYSIS_RETRY_PHASE } = require("../../src/utils/analysisRetryContext");
const {
  withProjectRunLock,
} = require("../../src/utils/conversationProjectLock");
const { createMockRedisForTests } = require("./helpers/conversationLockTestRedis");

describe("conversation worker guard scenarios", () => {
  it("INITIAL retry is stale beside FINAL_APPROVED enqueue when initialAnalysis exists", () => {
    const staleInitialJob = {
      data: {
        analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL,
        userInput: "",
      },
    };
    const project = {
      status: "AI_PROCESSING",
      directFinalAnalysis: false,
      initialAnalysis: "from successful initial run",
    };

    assert.equal(isStaleConversationJob(staleInitialJob, project), true);

    const freshFinalJob = {
      data: {
        analysisPhase: ANALYSIS_RETRY_PHASE.FINAL_APPROVED,
        userInput: "",
      },
    };
    assert.equal(isStaleConversationJob(freshFinalJob, project), false);
  });

  it("extractor and conversation paths share the same project run lock", async () => {
    const redisClient = createMockRedisForTests();
    const projectId = "project-extractor-run-lock";
    let conversationRunning = false;
    let overlap = false;

    const conversationPath = withProjectRunLock(
      projectId,
      async () => {
        conversationRunning = true;
        await new Promise((r) => setTimeout(r, 40));
        conversationRunning = false;
      },
      { redisClient },
    );

    const extractorPath = (async () => {
      await new Promise((r) => setTimeout(r, 5));
      try {
        await withProjectRunLock(
          projectId,
          async () => {
            if (conversationRunning) {
              overlap = true;
            }
          },
          { redisClient },
        );
      } catch (err) {
        assert.equal(err.code, "CONVERSATION_RUN_LOCK_BUSY");
      }
    })();

    await Promise.all([conversationPath, extractorPath]);
    assert.equal(overlap, false);
  });

  it("two workers cannot hold the same project run lock", async () => {
    const redisClient = createMockRedisForTests();
    const projectId = "project-dual-worker";

    let innerRunning = false;
    let overlap = false;

    const workerA = withProjectRunLock(
      projectId,
      async () => {
        innerRunning = true;
        await new Promise((r) => setTimeout(r, 40));
        innerRunning = false;
      },
      { redisClient },
    );

    const workerB = (async () => {
      await new Promise((r) => setTimeout(r, 5));
      try {
        await withProjectRunLock(
          projectId,
          async () => {
            if (innerRunning) {
              overlap = true;
            }
          },
          { redisClient },
        );
      } catch (err) {
        assert.equal(err.code, "CONVERSATION_RUN_LOCK_BUSY");
      }
    })();

    await Promise.all([workerA, workerB]);
    assert.equal(overlap, false);
  });
});
