const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const chatQueue = require("../../src/queues/chat.queue");
const { enqueueChatMessage } = require("../../src/services/chat.queue.service");
const { createTestCompany, QaOwnedResources } = require("../helpers/testFixtures");

describe("chat queue service", { concurrency: false }, () => {
  let qa;

  let company;
  let originalAdd;
  let originalGetJobs;
  let originalFindUnique;

  beforeEach(async () => {
    qa = new QaOwnedResources();
    company = await createTestCompany("chat-queue", qa);
    originalAdd = chatQueue.add;
    originalGetJobs = chatQueue.getJobs;
    originalFindUnique = prisma.company.findUnique;
  });

  afterEach(async () => {
    chatQueue.add = originalAdd;
    chatQueue.getJobs = originalGetJobs;
    prisma.company.findUnique = originalFindUnique;
    await qa.cleanup();
  });

  it("enqueues a new chat job", async () => {
    const jobs = [];
    chatQueue.getJobs = async () => jobs;
    chatQueue.add = async (name, data, opts) => {
      const job = { id: "chat-job-1", name, data, opts };
      jobs.push(job);
      return job;
    };

    const result = await enqueueChatMessage({
      companyId: company.id,
      userId: "user-1",
      userGoal: "hello",
      conversationId: company.id,
      source: "test",
    });

    assert.equal(result.deduplicated, false);
    assert.equal(result.jobId, "chat-job-1");
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].opts.attempts, 3);
  });

  it("deduplicates active jobs for same conversation", async () => {
    const existing = {
      id: "existing-job",
      data: { conversationId: company.id },
    };
    chatQueue.getJobs = async () => [existing];
    chatQueue.add = async () => {
      throw new Error("should not add duplicate job");
    };

    const result = await enqueueChatMessage({
      companyId: company.id,
      userId: "user-1",
      userGoal: "again",
      conversationId: company.id,
    });

    assert.equal(result.deduplicated, true);
    assert.equal(result.jobId, "existing-job");
  });

  it("returns 404 when company missing", async () => {
    chatQueue.getJobs = async () => [];
    prisma.company.findUnique = async () => null;

    await assert.rejects(
      () =>
        enqueueChatMessage({
          companyId: "00000000-0000-4000-8000-000000000099",
          userId: "user-1",
          userGoal: "x",
          conversationId: "conv",
        }),
      (err) => err.statusCode === 404,
    );
  });
});
