const { describe, it, mock, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const prisma = require("../../src/prismaClient");
const {
  processChatMessageService,
  getChatJobStatusService,
} = require("../../src/services/chatService");
const { createTestCompany, QaOwnedResources } = require("../helpers/testFixtures");

describe("chat service (mocked upstream)", { concurrency: false }, () => {
  let qa;

  beforeEach(() => {
    qa = new QaOwnedResources();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it("processChatMessageService returns enriched analyses on success", async () => {
    const company = await createTestCompany("chat-svc", qa);
    await prisma.company.update({
      where: { id: company.id },
      data: { chatMessageLimit: 10 },
    });

    const form = await prisma.analysisForm.create({
      data: { title: "Unique Chat Form Title" },
    });

    mock.method(axios, "post", async () => ({
      data: {
        recommendedAnalyses: [{ title: "Unique Chat Form Title" }],
      },
    }));

    const result = await processChatMessageService({
      companyId: company.id,
      userId: "user-1",
      userGoal: "plan",
      conversationId: company.id,
    });

    assert.ok(Array.isArray(result.recommendedAnalyses));
    assert.equal(result.recommendedAnalyses[0].analysisId, form.id);

    await prisma.analysisForm.delete({ where: { id: form.id } });
    await qa.cleanup();
  });

  it("processChatMessageService maps upstream 400 to rate limit error", async () => {
    const company = await createTestCompany("chat-svc-400", qa);
    await prisma.company.update({
      where: { id: company.id },
      data: { chatMessageLimit: 1 },
    });

    mock.method(axios, "post", async () => {
      const err = new Error("bad request");
      err.response = { status: 400 };
      throw err;
    });

    await assert.rejects(
      () =>
        processChatMessageService({
          companyId: company.id,
          userId: "user-1",
          userGoal: "x",
          conversationId: company.id,
        }),
      (err) => err.statusCode === 400,
    );

    await qa.cleanup();
  });

  it("processChatMessageService propagates upstream 5xx", async () => {
    const company = await createTestCompany("chat-svc-5xx", qa);
    mock.method(axios, "post", async () => {
      const err = new Error("server error");
      err.response = { status: 503 };
      throw err;
    });

    await assert.rejects(
      () =>
        processChatMessageService({
          companyId: company.id,
          userId: "u",
          userGoal: "x",
          conversationId: company.id,
        }),
      (err) => err.response?.status === 503,
    );

    await qa.cleanup();
  });

  it("getChatJobStatusService returns FAILED for failed jobs", async () => {
    const chatQueue = require("../../src/queues/chat.queue");
    const originalGetJob = chatQueue.getJob;
    chatQueue.getJob = async () => ({
      id: "job-fail",
      data: { conversationId: "co-1" },
      getState: async () => "failed",
      failedReason: "timeout",
    });

    try {
      const status = await getChatJobStatusService({
        jobId: "job-fail",
        conversationId: "co-1",
      });
      assert.equal(status.status, "FAILED");
      assert.match(status.error, /timeout|failed/i);
    } finally {
      chatQueue.getJob = originalGetJob;
    }
  });
});
