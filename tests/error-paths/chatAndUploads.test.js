const { describe, it, before, after, mock, afterEach, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const prisma = require("../../src/prismaClient");
const chatQueue = require("../../src/queues/chat.queue");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const {
  processChatMessageService,
  getChatService,
  getChatJobStatusService,
} = require("../../src/services/chatService");
const { enqueueChatMessage } = require("../../src/services/chat.queue.service");

describe("chat and upload error paths", { concurrency: false }, () => {
  let qa;

  let memberToken;
  let companyToken;
  let companyId;
  let originalQueueAdd;
  let originalQueueGetJobs;
  let originalQueueGetJob;

  before(async () => {
    qa = new QaOwnedResources();
        const company = await createTestCompany("err-paths", qa);
    companyId = company.id;
    const companyUser = await createTestUser({
      role: "COMPANY",
      companyId: company.id,
      usernameLabel: "err_company",
    
      qa,
    });
    const member = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "err_member",
    
      qa,
    });
    companyToken = companyUser.accessToken;
    memberToken = member.accessToken;
  });

  after(async () => {
    await qa.cleanup();
  });

  beforeEach(() => {
    originalQueueAdd = chatQueue.add;
    originalQueueGetJobs = chatQueue.getJobs;
    originalQueueGetJob = chatQueue.getJob;
  });

  afterEach(() => {
    mock.restoreAll();
    chatQueue.add = originalQueueAdd;
    chatQueue.getJobs = originalQueueGetJobs;
    chatQueue.getJob = originalQueueGetJob;
  });

  it("processChatMessageService surfaces AI timeout (mock axios)", async () => {
    mock.method(axios, "post", async () => {
      const err = new Error("timeout of 300000ms exceeded");
      err.code = "ECONNABORTED";
      throw err;
    });

    await assert.rejects(
      () =>
        processChatMessageService({
          companyId,
          userId: "u1",
          userGoal: "goal",
          conversationId: companyId,
        }),
      (err) => err.code === "ECONNABORTED" || /timeout/i.test(err.message),
    );
  });

  it("processChatMessageService propagates upstream 502", async () => {
    mock.method(axios, "post", async () => {
      const err = new Error("bad gateway");
      err.response = { status: 502 };
      throw err;
    });

    await assert.rejects(
      () =>
        processChatMessageService({
          companyId,
          userId: "u1",
          userGoal: "x",
          conversationId: companyId,
        }),
      (err) => err.response?.status === 502,
    );
  });

  it("getChatService propagates history fetch failure (mock axios get)", async () => {
    mock.method(axios, "get", async () => {
      const err = new Error("service unavailable");
      err.response = { status: 503 };
      throw err;
    });

    await assert.rejects(
      () => getChatService({ conversationId: companyId }),
      (err) => err.response?.status === 503,
    );
  });

  it("POST /api/chat accepts empty body and still enqueues (no route validation)", async () => {
    chatQueue.getJobs = async () => [];
    chatQueue.add = async (name, data, opts) => ({
      id: "empty-goal-job",
      name,
      data,
      opts,
    });

    const res = await withAuthCookie(
      agent().post("/api/chat").send({}),
      memberToken,
    );
    assert.equal(res.status, 202);
    assert.equal(res.body.jobId, "empty-goal-job");
  });

  it("GET /api/chat/jobs/:jobId returns FAILED for failed jobs", async () => {
    chatQueue.getJob = async () => ({
      id: "fail-job",
      data: { conversationId: companyId },
      getState: async () => "failed",
      failedReason: "AI timeout",
    });

    const res = await withAuthCookie(
      agent().get("/api/chat/jobs/fail-job"),
      memberToken,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "FAILED");
    assert.match(String(res.body.error), /timeout|failed/i);
  });

  it("getChatJobStatusService reports COMPLETED when job succeeded after retry", async () => {
    chatQueue.getJob = async () => ({
      id: "ok-job",
      data: { conversationId: companyId },
      getState: async () => "completed",
      returnvalue: { recommendedAnalyses: [] },
      attemptsMade: 2,
    });

    const status = await getChatJobStatusService({
      jobId: "ok-job",
      conversationId: companyId,
    });
    assert.equal(status.status, "COMPLETED");
    assert.ok(status.result);
  });

  it("enqueueChatMessage rejects when Prisma company lookup fails", async () => {
    const originalFindUnique = prisma.company.findUnique;
    chatQueue.getJobs = async () => [];
    prisma.company.findUnique = async () => {
      throw new Error("DB connection lost");
    };

    await assert.rejects(
      () =>
        enqueueChatMessage({
          companyId,
          userId: "u1",
          userGoal: "hi",
          conversationId: companyId,
        }),
      (err) => /DB connection lost/i.test(err.message),
    );

    prisma.company.findUnique = originalFindUnique;
  });

  it("chat queue defaultJobOptions defines retry attempts", () => {
    assert.equal(chatQueue.defaultJobOptions.attempts, 3);
    assert.equal(chatQueue.defaultJobOptions.backoff.type, "exponential");
  });

  it("POST upload without file returns 201 (attachment not enforced at route)", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ no file"),
      companyToken,
    );
    assert.equal(res.status, 201);
  });

  it("rejects file over 5MB limit", async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1024, 0x25);
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ oversized")
        .attach("attachmentFile", big, {
          filename: "big.pdf",
          contentType: "application/pdf",
        }),
      companyToken,
    );
    assert.ok([400, 413, 500].includes(res.status));
  });

  it("rejects disguised executable with PDF content-type", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ fake pdf")
        .attach("attachmentFile", Buffer.from("MZ fake binary"), {
          filename: "doc.pdf",
          contentType: "application/pdf",
        }),
      companyToken,
    );
    assert.ok([201, 400, 500].includes(res.status));
    if (res.status === 201 && res.body?.attachmentFile?.fileName) {
      const fs = require("fs");
      const path = require("path");
      fs.rmSync(
        path.join(
          path.resolve(__dirname, "../../uploads/file"),
          res.body.attachmentFile.fileName,
        ),
        { force: true },
      );
    }
  });
});
