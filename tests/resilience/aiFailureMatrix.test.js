const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");

describe("AI failure matrix (mocked)", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("marks project FAILED on final analysis failure", async () => {
    const { markProjectAnalysisFailed, buildAnalysisStatusPayload } = require("../../src/utils/analysisFailure");

    const payload = buildAnalysisStatusPayload({
      status: "FAILED",
      errorMessage: "AI service unavailable",
    });

    assert.equal(payload.status, "FAILED");
    assert.ok(payload.error);
  });

  it("conversation enqueue deduplicates active jobs", async () => {
    const conversationQueue = require("../../src/queues/conversation.queue");
    const prisma = require("../../src/prismaClient");
    const { enqueueConversationStep } = require("../../src/services/conversation.queue.service");

    const jobs = [];
    const originalAdd = conversationQueue.add;
    const originalGetJobs = conversationQueue.getJobs;
    const originalFindFirst = prisma.project.findFirst;
    const originalFindUnique = prisma.project.findUnique;
    const originalUpdate = prisma.project.update;

    conversationQueue.getJobs = async () => jobs;
    conversationQueue.add = async (name, data, opts) => {
      const job = { id: "1", name, data, opts, attemptsMade: 0 };
      jobs.push(job);
      return job;
    };
    prisma.project.findUnique = async () => ({
      id: "p1",
      creatorId: "u1",
      companyId: "c1",
      status: "ANALYSIS_PENDING",
      title: "T",
      accesses: [],
    });
    prisma.project.findFirst = async () => ({ status: "ANALYSIS_PENDING" });
    prisma.project.update = async ({ data }) => ({ id: "p1", ...data });

    const user = { id: "u1", role: "MEMBER", companyId: "c1" };

    const first = await enqueueConversationStep({
      projectId: "p1",
      user,
      userInput: "hello",
    });
    const second = await enqueueConversationStep({
      projectId: "p1",
      user,
      userInput: "hello again",
    });

    conversationQueue.add = originalAdd;
    conversationQueue.getJobs = originalGetJobs;
    prisma.project.findFirst = originalFindFirst;
    prisma.project.findUnique = originalFindUnique;
    prisma.project.update = originalUpdate;

    assert.equal(first.deduplicated, false);
    assert.equal(second.deduplicated, true);
    assert.equal(jobs.length, 1);
  });

  it("strategy AI mock path respects STRATEGY_AI_MOCK env", () => {
    const mockPath = require.resolve("../../src/mocks/strategyAiMock");
    const original = process.env.STRATEGY_AI_MOCK;

    try {
      process.env.STRATEGY_AI_MOCK = "true";
      delete require.cache[mockPath];
      const { isStrategyAiMockEnabled } = require("../../src/mocks/strategyAiMock");
      assert.equal(isStrategyAiMockEnabled(), true);

      process.env.STRATEGY_AI_MOCK = "0";
      delete require.cache[mockPath];
      const { isStrategyAiMockEnabled: disabled } = require("../../src/mocks/strategyAiMock");
      assert.equal(disabled(), false);
    } finally {
      if (original === undefined) {
        delete process.env.STRATEGY_AI_MOCK;
      } else {
        process.env.STRATEGY_AI_MOCK = original;
      }
      delete require.cache[mockPath];
    }
  });
});
