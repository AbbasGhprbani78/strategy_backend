const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const chatQueue = require("../../src/queues/chat.queue");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");

describe("chat API", { concurrency: false }, () => {
  let qa;

  let memberToken;
  let companyId;
  let originalAdd;
  let originalGetJobs;
  let originalGetJob;

  before(async () => {
    qa = new QaOwnedResources();
    const company = await createTestCompany("chat-api", qa);
    companyId = company.id;
    const member = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "chat_api_member",
    
      qa,
    });
    memberToken = member.accessToken;
  });

  after(async () => {
    await qa.cleanup();
  });

  beforeEach(() => {
    originalAdd = chatQueue.add;
    originalGetJobs = chatQueue.getJobs;
    originalGetJob = chatQueue.getJob;
  });

  afterEach(() => {
    chatQueue.add = originalAdd;
    chatQueue.getJobs = originalGetJobs;
    chatQueue.getJob = originalGetJob;
  });

  it("POST /api/chat requires authentication", async () => {
    const res = await agent().post("/api/chat").send({ userGoal: "hi" });
    assert.equal(res.status, 401);
  });

  it("POST /api/chat enqueues job and returns 202", async () => {
    const jobs = [];
    chatQueue.getJobs = async () => jobs;
    chatQueue.add = async (name, data, opts) => {
      const job = { id: "api-chat-1", name, data, opts };
      jobs.push(job);
      return job;
    };

    const res = await withAuthCookie(
      agent().post("/api/chat").send({ userGoal: "hello" }),
      memberToken,
    );

    assert.equal(res.status, 202);
    assert.equal(res.body.success, true);
    assert.equal(res.body.jobId, "api-chat-1");
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].data.conversationId, companyId);
  });

  it("GET /api/chat/jobs/:jobId hides jobs for other conversation", async () => {
    chatQueue.getJob = async () => ({
      id: "hidden",
      data: { conversationId: "other-company" },
      getState: async () => "completed",
      returnvalue: {},
    });

    const res = await withAuthCookie(
      agent().get("/api/chat/jobs/hidden"),
      memberToken,
    );

    assert.ok([403, 404].includes(res.status));
  });
});
