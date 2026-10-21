const { describe, it, beforeEach, afterEach, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const prisma = require("../../src/prismaClient");
const redis = require("../../src/configs/redis");
const conversationQueue = require("../../src/queues/conversation.queue");
const {
  enqueueConversationStep,
  enqueueFinalOutputExtractor,
} = require("../../src/services/conversation.queue.service");
const { ANALYSIS_RETRY_PHASE } = require("../../src/utils/analysisRetryContext");
const {
  setRedisClientForTests,
  resetRedisClientForTests,
} = require("../../src/utils/conversationProjectLock");
const { createMockRedisForTests } = require("./helpers/conversationLockTestRedis");

describe("conversation job coordination", { concurrency: false }, () => {
  /** @type {Array<object>} */
  let addedJobs = [];
  let originalAdd;
  let originalGetJobs;
  let originalFindFirst;
  let originalFindUnique;
  let originalUpdate;
  let mockRedis;

  const testUser = {
    id: "user-coord-1",
    role: "MEMBER",
    companyId: "company-coord-1",
  };

  const projectAccessStub = (projectId, userId = testUser.id, overrides = {}) => ({
    id: projectId,
    creatorId: userId,
    companyId: testUser.companyId,
    status: "ANALYSIS_PENDING",
    title: "Coordination Test",
    accesses: [],
    ...overrides,
  });

  beforeEach(() => {
    addedJobs = [];
    mockRedis = createMockRedisForTests();
    setRedisClientForTests(mockRedis);

    originalAdd = conversationQueue.add;
    originalGetJobs = conversationQueue.getJobs;
    originalFindFirst = prisma.project.findFirst;
    originalFindUnique = prisma.project.findUnique;
    originalUpdate = prisma.project.update;

    prisma.project.update = mock.fn(async ({ data }) => ({
      id: "project-coord",
      ...data,
    }));

    conversationQueue.getJobs = mock.fn(async (states, start, end) => {
      assert.ok(Array.isArray(states));
      assert.equal(start, 0);
      assert.equal(end, -1);
      return addedJobs;
    });

    conversationQueue.add = mock.fn(async (name, data, opts) => {
      const job = {
        id: String(addedJobs.length + 1),
        name,
        data,
        opts,
        attemptsMade: 0,
      };
      addedJobs.push(job);
      return job;
    });
  });

  afterEach(() => {
    resetRedisClientForTests();
    conversationQueue.add = originalAdd;
    conversationQueue.getJobs = originalGetJobs;
    prisma.project.findFirst = originalFindFirst;
    prisma.project.findUnique = originalFindUnique;
    prisma.project.update = originalUpdate;
    mock.restoreAll();
  });

  after(async () => {
    await conversationQueue.close().catch(() => {});
    if (typeof redis.disconnect === "function") {
      redis.disconnect();
    }
    await prisma.$disconnect().catch(() => {});
  });

  const enqueueWithLockRedis = (params, projectRow) => {
    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id),
    );
    prisma.project.findFirst = mock.fn(async () => projectRow);

    return enqueueConversationStep(params);
  };

  it("concurrent analysis starts create only one queue job", async () => {
    const projectId = "project-concurrent-start";
    const projectRow = {
      status: "ANALYSIS_PENDING",
      directFinalAnalysis: false,
      initialAnalysis: null,
    };

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        enqueueWithLockRedis(
          {
            projectId,
            user: testUser,
            userInput: "",
            understood: false,
            source: `test.concurrent.${i}`,
          },
          projectRow,
        ),
      ),
    );

    assert.equal(addedJobs.length, 1);
    assert.equal(conversationQueue.add.mock.callCount(), 1);
    for (const r of results) {
      assert.equal(r.jobId, "1");
    }
    assert.ok(results.filter((r) => r.deduplicated).length >= 5);
  });

  it("deduplicates when a delayed job already exists for the project", async () => {
    const projectId = "project-delayed-dedupe";
    addedJobs.push({
      id: "delayed-1",
      name: "conversation-step",
      data: { projectId, analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL },
      opts: { attempts: 3 },
      attemptsMade: 1,
    });

    const result = await enqueueWithLockRedis(
      {
        projectId,
        user: testUser,
        userInput: "",
        understood: false,
        source: "test.delayed",
      },
      {
        status: "AI_PROCESSING",
        directFinalAnalysis: false,
        initialAnalysis: null,
      },
    );

    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "delayed-1");
    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("FINAL_APPROVED enqueue only when initialAnalysis exists (phase metadata)", async () => {
    const projectId = "project-final-phase";
    const result = await enqueueWithLockRedis(
      {
        projectId,
        user: testUser,
        userInput: "",
        understood: false,
        source: "test.final.approve",
      },
      {
        status: "REVIEWING",
        directFinalAnalysis: false,
        initialAnalysis: "initial payload",
      },
    );

    assert.equal(result.deduplicated, false);
    assert.equal(addedJobs[0].data.analysisPhase, ANALYSIS_RETRY_PHASE.FINAL_APPROVED);
  });

  it("does not add a job when queue lookup fails", async () => {
    const projectId = "project-lookup-fail";
    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id),
    );
    prisma.project.findFirst = mock.fn(async () => ({
      status: "ANALYSIS_PENDING",
      directFinalAnalysis: false,
      initialAnalysis: null,
    }));

    conversationQueue.getJobs = mock.fn(async () => {
      throw new Error("redis down");
    });

    await assert.rejects(
      () =>
        enqueueConversationStep({
          projectId,
          user: testUser,
          userInput: "",
          understood: false,
          source: "test.lookup.fail",
        }),
      (err) => err.code === "CONVERSATION_QUEUE_LOOKUP_FAILED",
    );

    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("does not enqueue when Redis lock acquisition fails", async () => {
    const projectId = "project-redis-lock-fail";
    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id),
    );
    prisma.project.findFirst = mock.fn(async () => ({
      status: "ANALYSIS_PENDING",
      directFinalAnalysis: false,
      initialAnalysis: null,
    }));

    setRedisClientForTests({
      set: async () => {
        throw new Error("ECONNREFUSED");
      },
      eval: async () => 0,
    });

    await assert.rejects(
      () =>
        enqueueConversationStep({
          projectId,
          user: testUser,
          userInput: "",
          understood: false,
          source: "test.redis.fail",
        }),
      (err) => err.code === "CONVERSATION_REDIS_LOCK_FAILED",
    );

    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("concurrent enqueue from two API sources still yields one job", async () => {
    const projectId = "project-two-sources";
    const projectRow = {
      status: "ANALYSIS_PENDING",
      directFinalAnalysis: false,
      initialAnalysis: null,
    };

    const [fromSubmit, fromConversation] = await Promise.all([
      enqueueWithLockRedis(
        {
          projectId,
          user: testUser,
          userInput: "",
          understood: false,
          source: "analysisFormService.submitFormAnswersService",
        },
        projectRow,
      ),
      enqueueWithLockRedis(
        {
          projectId,
          user: testUser,
          userInput: "",
          understood: false,
          source: "analysisProcessor.processConversationStepService:POST /analysis-form/:id",
        },
        projectRow,
      ),
    ]);

    assert.equal(addedJobs.length, 1);
    assert.equal(fromSubmit.jobId, fromConversation.jobId);
  });

  const enqueueExtractorWithLockRedis = (params) => {
    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id, testUser.id, { status: "FINAL_ANALYSIS" }),
    );
    prisma.project.findFirst = mock.fn(async () => ({
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: false,
      finalAnalysis: "final",
      summaryAnalysis: "summary",
    }));

    return enqueueFinalOutputExtractor(params);
  };

  it("concurrent extractor enqueues create only one queue job", async () => {
    const projectId = "project-concurrent-extractor";

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        enqueueExtractorWithLockRedis({
          projectId,
          user: testUser,
          source: `test.concurrent.extractor.${i}`,
        }),
      ),
    );

    assert.equal(addedJobs.length, 1);
    assert.equal(conversationQueue.add.mock.callCount(), 1);
    assert.equal(addedJobs[0].name, "final-output-extractor");
    for (const r of results) {
      assert.equal(r.jobId, addedJobs[0].id);
    }
    assert.ok(results.filter((r) => r.deduplicated).length >= 5);
  });

  it("concurrent extractor and conversation enqueue yield one job for same project", async () => {
    const projectId = "project-extractor-vs-conversation";
    const projectRow = {
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: false,
      initialAnalysis: "initial",
      finalAnalysis: "final",
      summaryAnalysis: "summary",
    };

    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id, testUser.id, { status: "FINAL_ANALYSIS" }),
    );
    prisma.project.findFirst = mock.fn(async () => projectRow);

    const [extractorResult, conversationResult] = await Promise.all([
      enqueueFinalOutputExtractor({
        projectId,
        user: testUser,
        source: "test.race.extractor",
      }),
      enqueueConversationStep({
        projectId,
        user: testUser,
        userInput: "",
        understood: false,
        source: "test.race.conversation",
      }),
    ]);

    assert.equal(addedJobs.length, 1);
    assert.equal(conversationQueue.add.mock.callCount(), 1);
    assert.equal(extractorResult.jobId, conversationResult.jobId);
    assert.ok(
      extractorResult.deduplicated === true ||
        conversationResult.deduplicated === true,
    );
  });

  it("two projects can enqueue extractor jobs independently", async () => {
    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id, testUser.id, { status: "FINAL_ANALYSIS" }),
    );
    prisma.project.findFirst = mock.fn(async () => ({
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: false,
      finalAnalysis: "final",
      summaryAnalysis: "summary",
    }));

    const [a, b] = await Promise.all([
      enqueueFinalOutputExtractor({
        projectId: "project-extractor-a",
        user: testUser,
        source: "test.two.a",
      }),
      enqueueFinalOutputExtractor({
        projectId: "project-extractor-b",
        user: testUser,
        source: "test.two.b",
      }),
    ]);

    assert.equal(addedJobs.length, 2);
    assert.equal(conversationQueue.add.mock.callCount(), 2);
    assert.notEqual(a.jobId, b.jobId);
  });

  it("extractor does not enqueue when Redis lock acquisition fails", async () => {
    const projectId = "project-extractor-redis-lock-fail";
    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id, testUser.id, { status: "FINAL_ANALYSIS" }),
    );
    prisma.project.findFirst = mock.fn(async () => ({
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: false,
      finalAnalysis: "final",
      summaryAnalysis: "summary",
    }));

    setRedisClientForTests({
      set: async () => {
        throw new Error("ECONNREFUSED");
      },
      eval: async () => 0,
    });

    await assert.rejects(
      () =>
        enqueueFinalOutputExtractor({
          projectId,
          user: testUser,
          source: "test.extractor.redis.fail",
        }),
      (err) => err.code === "CONVERSATION_REDIS_LOCK_FAILED",
    );

    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("extractor enqueue deduplicates against active conversation job without changing extractor job name", async () => {
    const projectId = "project-extractor-dedupe";
    addedJobs.push({
      id: "conv-active",
      name: "conversation-step",
      data: { projectId },
      opts: {},
      attemptsMade: 0,
    });

    prisma.project.findUnique = mock.fn(async ({ where }) =>
      projectAccessStub(where.id, testUser.id, { status: "FINAL_ANALYSIS" }),
    );
    prisma.project.findFirst = mock.fn(async () => ({
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: false,
      finalAnalysis: "final",
      summaryAnalysis: "summary",
    }));

    const result = await enqueueFinalOutputExtractor({
      projectId,
      user: testUser,
      source: "test.extractor",
    });

    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "conv-active");
    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("INITIAL delayed retry blocks separate FINAL_APPROVED enqueue (one active job)", async () => {
    const projectId = "project-initial-final-race";
    addedJobs.push({
      id: "281",
      name: "conversation-step",
      data: {
        projectId,
        analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL,
      },
      opts: { attempts: 3 },
      attemptsMade: 1,
    });

    const result = await enqueueWithLockRedis(
      {
        projectId,
        user: testUser,
        userInput: "",
        understood: false,
        source: "test.final.after.initial.retry",
      },
      {
        status: "REVIEWING",
        directFinalAnalysis: false,
        initialAnalysis: "already saved",
      },
    );

    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "281");
    assert.equal(conversationQueue.add.mock.callCount(), 0);
    assert.equal(addedJobs.length, 1);
  });

  it("FAILED retry path still enqueues a new job when no active jobs exist", async () => {
    const projectId = "project-failed-retry";
    const result = await enqueueWithLockRedis(
      {
        projectId,
        user: testUser,
        userInput: "",
        understood: false,
        source: "projectService.retryProjectAnalysisService:INITIAL",
      },
      {
        status: "ANALYSIS_PENDING",
        directFinalAnalysis: false,
        initialAnalysis: null,
      },
    );

    assert.equal(result.deduplicated, false);
    assert.equal(addedJobs.length, 1);
    assert.equal(addedJobs[0].data.analysisPhase, ANALYSIS_RETRY_PHASE.INITIAL);
  });
});
