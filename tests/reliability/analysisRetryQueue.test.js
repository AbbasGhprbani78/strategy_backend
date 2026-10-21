const { describe, it, beforeEach, afterEach, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const prisma = require("../../src/prismaClient");
const redis = require("../../src/configs/redis");
const conversationQueue = require("../../src/queues/conversation.queue");
const { retryProjectAnalysisService } = require("../../src/services/projectService");
const { ANALYSIS_RETRY_PHASE } = require("../../src/utils/analysisRetryContext");
const {
  setRedisClientForTests,
  resetRedisClientForTests,
} = require("../../src/utils/conversationProjectLock");
const { createMockRedisForTests } = require("./helpers/conversationLockTestRedis");

describe("POST analysis-retry vs existing BullMQ jobs", { concurrency: false }, () => {
  /** @type {Array<object>} */
  let addedJobs = [];
  let originalAdd;
  let originalGetJobs;
  let originalFindUnique;
  let originalFindFirst;
  let originalUpdate;
  let mockRedis;

  const projectId = "project-analysis-retry";
  const owner = {
    id: "owner-retry-1",
    role: "MEMBER",
    companyId: "company-retry-1",
  };

  let currentProjectStatus = "FAILED";

  const failedProjectRow = (overrides = {}) => ({
    id: projectId,
    status: currentProjectStatus,
    initialAnalysis: null,
    finalAnalysis: null,
    summaryAnalysis: null,
    directFinalAnalysis: false,
    analysisRetryContext: null,
    ...overrides,
  });

  beforeEach(() => {
    addedJobs = [];
    currentProjectStatus = "FAILED";
    mockRedis = createMockRedisForTests();
    setRedisClientForTests(mockRedis);

    originalAdd = conversationQueue.add;
    originalGetJobs = conversationQueue.getJobs;
    originalFindUnique = prisma.project.findUnique;
    originalUpdate = prisma.project.update;
    originalFindFirst = prisma.project.findFirst;

    prisma.project.update = mock.fn(async ({ where, data }) => {
      if (data?.status) {
        currentProjectStatus = data.status;
      }
      return {
        id: where.id,
        ...data,
      };
    });

    prisma.project.findFirst = mock.fn(async () => ({
      status: currentProjectStatus,
      directFinalAnalysis: false,
      initialAnalysis: null,
    }));

    conversationQueue.getJobs = mock.fn(async (states, start, end) => {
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

    prisma.project.findUnique = mock.fn(async ({ where, select }) => {
      if (
        select &&
        Object.prototype.hasOwnProperty.call(select, "analysisRetryContext")
      ) {
        return failedProjectRow();
      }

      return {
        id: where.id,
        creatorId: owner.id,
        companyId: owner.companyId,
        status: currentProjectStatus,
        title: "Retry Test",
        accesses: [],
      };
    });
  });

  afterEach(() => {
    resetRedisClientForTests();
    conversationQueue.add = originalAdd;
    conversationQueue.getJobs = originalGetJobs;
    prisma.project.findUnique = originalFindUnique;
    prisma.project.update = originalUpdate;
    prisma.project.findFirst = originalFindFirst;
    mock.restoreAll();
  });

  after(async () => {
    await conversationQueue.close().catch(() => {});
    if (typeof redis.disconnect === "function") {
      redis.disconnect();
    }
    await prisma.$disconnect().catch(() => {});
  });

  it("Test 1 — FAILED + no queue job → new job, deduplicated false", async () => {
    const result = await retryProjectAnalysisService(projectId, owner);

    assert.equal(result.deduplicated, false);
    assert.equal(addedJobs.length, 1);
    assert.equal(conversationQueue.add.mock.callCount(), 1);
    assert.ok(result.jobId);
    assert.equal(result.status, "AI_PROCESSING");
    assert.equal(result.previousStatus, "FAILED");
    assert.equal(result.retryPhase, ANALYSIS_RETRY_PHASE.INITIAL);
  });

  it("Test 2 — FAILED + active job 283 → no job 284, deduplicated true", async () => {
    addedJobs.push({
      id: "283",
      name: "conversation-step",
      data: { projectId, analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL },
      opts: { attempts: 3 },
      attemptsMade: 0,
    });

    const result = await retryProjectAnalysisService(projectId, owner);

    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "283");
    assert.equal(conversationQueue.add.mock.callCount(), 0);
    assert.equal(addedJobs.length, 1);
  });

  it("Test 3 — FAILED + delayed job → deduplicated, same jobId", async () => {
    addedJobs.push({
      id: "283",
      name: "conversation-step",
      data: { projectId },
      opts: { attempts: 3 },
      attemptsMade: 1,
    });

    const result = await retryProjectAnalysisService(projectId, owner);
    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "283");
    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("Test 4 — FAILED + waiting job → deduplicated, same jobId", async () => {
    addedJobs.push({
      id: "283",
      name: "conversation-step",
      data: { projectId },
      opts: { attempts: 3 },
      attemptsMade: 0,
    });

    const result = await retryProjectAnalysisService(projectId, owner);
    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "283");
    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("Test 5 — FAILED + terminal queue (no active jobs) → new job", async () => {
    assert.equal(addedJobs.length, 0);

    const result = await retryProjectAnalysisService(projectId, owner);

    assert.equal(result.deduplicated, false);
    assert.equal(addedJobs.length, 1);
    assert.equal(result.jobId, "1");
  });

  it("Test 6 — concurrent manual retry → at most one new job", async () => {
    const results = await Promise.all([
      retryProjectAnalysisService(projectId, owner),
      retryProjectAnalysisService(projectId, owner),
    ]);

    assert.equal(addedJobs.length, 1);
    assert.equal(conversationQueue.add.mock.callCount(), 1);
    for (const r of results) {
      assert.equal(r.jobId, "1");
      assert.ok(r.deduplicated === true || r.deduplicated === false);
    }
    assert.ok(results.filter((r) => r.deduplicated).length >= 1);
  });

  it("Test 7 — FAILED + delayed job (BullMQ retry window) + manual retry → single jobId", async () => {
    addedJobs.push({
      id: "283",
      name: "conversation-step",
      data: { projectId, analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL },
      opts: { attempts: 3 },
      attemptsMade: 0,
    });

    const [manualRetry] = await Promise.all([
      retryProjectAnalysisService(projectId, owner),
    ]);

    assert.equal(manualRetry.jobId, "283");
    assert.equal(manualRetry.deduplicated, true);
    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });

  it("rejects manual retry when project is not FAILED", async () => {
    prisma.project.findUnique = mock.fn(async ({ where, select }) => {
      if (
        select &&
        Object.prototype.hasOwnProperty.call(select, "analysisRetryContext")
      ) {
        return failedProjectRow({ status: "AI_PROCESSING" });
      }
      return {
        id: where.id,
        creatorId: owner.id,
        companyId: owner.companyId,
        status: "AI_PROCESSING",
        title: "Retry Test",
        accesses: [],
      };
    });

    await assert.rejects(
      () => retryProjectAnalysisService(projectId, owner),
      (err) => err.statusCode === 400,
    );
    assert.equal(conversationQueue.add.mock.callCount(), 0);
  });
});
